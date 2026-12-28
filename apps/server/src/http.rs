use std::path::Path;
use std::sync::Arc;

use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::body::Body as Incoming;
use hyper::header::{ACCEPT, ACCESS_CONTROL_ALLOW_ORIGIN, CACHE_CONTROL, CONTENT_TYPE, HOST, HeaderMap, HeaderValue, LINK, ORIGIN, VARY};
use hyper::{Method, Request, Response, StatusCode};
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::agents::{Agents, asked_for, wants_markdown};
use crate::orders::{Registry, is_order_reference, now_ms};
use crate::prices::Prices;
use crate::settings::{ChainEnv, Settings};
use crate::tunnel::{Trouble, Tunnel};
use crate::updates;

pub type Body = Full<Bytes>;

const MAX_BODY: usize = 64 * 1024;

pub struct App {
    pub settings: Settings,
    pub client: reqwest::Client,
    pub prices: Prices,
    pub orders: Mutex<Registry>,
    pub tunnel: Tunnel,
    /// Only on the public site.
    pub agents: Option<Agents>,
}

pub const CONSOLE_HEADER: &str = "x-critorino-console";

fn console_allowed(secret: Option<&str>, sent: Option<&str>) -> bool {
    let Some(secret) = secret else { return true };
    let sent = sent.unwrap_or_default().as_bytes();
    let secret = secret.as_bytes();
    sent.len() == secret.len() && sent.iter().zip(secret).fold(0, |difference, (a, b)| difference | (a ^ b)) == 0
}

/// Any website can make a browser post a form to a server on the same computer, but not JSON without asking first, and this
/// server never says yes. Programs that are not browsers send neither of the two headers.
fn from_another_site(headers: &HeaderMap) -> bool {
    let browser = headers.contains_key(ORIGIN) || headers.contains_key("sec-fetch-site");
    let json = headers.get(CONTENT_TYPE).and_then(|value| value.to_str().ok()).is_some_and(|kind| kind.trim_start().to_ascii_lowercase().starts_with("application/json"));
    browser && !json
}

/// A website can point its own name at this computer, and the browser then takes the console for a part of that website. Such a
/// name comes with our port. A proxy in front has a port of its own, so its visitors are not affected.
fn borrowed_name(bind: &str, port: u16, public_url: Option<&str>, headers: &HeaderMap) -> bool {
    let only_this_computer = matches!(bind, "127.0.0.1" | "::1" | "localhost");
    let Some((name, asked)) = headers.get(HOST).and_then(|host| host.to_str().ok()).and_then(|host| host.rsplit_once(':')) else { return false };
    if !only_this_computer || asked != port.to_string() {
        return false;
    }
    let name = name.trim_end_matches('.').to_ascii_lowercase();
    let ours = !name.contains('.')
        || name.ends_with(".localhost")
        || name.parse::<std::net::Ipv4Addr>().is_ok()
        || public_url.is_some_and(|url| url.split('/').nth(2).is_some_and(|host| host.split(':').next() == Some(name.as_str())));
    !ours
}

fn base(status: StatusCode, content_type: &str, cache: &str, body: Bytes) -> Response<Body> {
    let mut response = Response::new(Full::new(body));
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(CONTENT_TYPE, HeaderValue::from_str(content_type).unwrap_or(HeaderValue::from_static("application/octet-stream")));
    headers.insert(CACHE_CONTROL, HeaderValue::from_str(cache).unwrap_or(HeaderValue::from_static("no-store")));
    headers.insert("strict-transport-security", HeaderValue::from_static("max-age=31536000"));
    headers.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    response
}

fn json_response(status: StatusCode, body: &Value) -> Response<Body> {
    base(status, "application/json; charset=utf-8", "no-store", Bytes::from(body.to_string()))
}

fn error(status: StatusCode, message: &str) -> Response<Body> {
    json_response(status, &json!({ "error": message }))
}

fn text(status: StatusCode, message: &'static str) -> Response<Body> {
    base(status, "text/plain; charset=utf-8", "no-store", Bytes::from_static(message.as_bytes()))
}

pub fn iso_time(epoch_ms: u64) -> String {
    let seconds = epoch_ms / 1000;
    let days = (seconds / 86_400) as i64;
    let rest = seconds % 86_400;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", rest / 3600, rest % 3600 / 60, rest % 60, epoch_ms % 1000)
}

const SITE_PAGES: [&str; 23] = ["/", "/blocked.json", "/downloads.json", "/api", "/item", "/shop", "/license", "/download", "/unlock.js", "/developers", "/integrations", "/open-source", "/terms", "/acceptable-use", "/privacy", "/data-processing", "/docs", "/support", "/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest"];

const LANGUAGES: [&str; 1] = ["es"];

/// `/es/buy` is the Spanish copy of `/buy`.
fn localized(path: &str) -> Option<(&'static str, &str)> {
    LANGUAGES.iter().find_map(|code| {
        let rest = path.strip_prefix('/')?.strip_prefix(code)?;
        match rest {
            "" => Some((*code, "/")),
            _ if rest.starts_with('/') => Some((*code, rest)),
            _ => None,
        }
    })
}

pub fn is_checkout_path(path: &str, method: &Method, site: bool) -> bool {
    if matches!(path, "/api/config" | "/api/prices" | "/api/health") {
        return true;
    }
    if let Some((_, page)) = localized(path) {
        return matches!(page, "/request" | "/buy" | "/swap") || (site && method == Method::GET && static_file(path).is_some() && page != "/pay");
    }
    if site && method == Method::GET && (SITE_PAGES.contains(&path) || doc_name(path).is_some() || guide_name(path).is_some() || agent_file(path).is_some() || path == SEARCH) {
        return true;
    }
    if let Some(order) = path.strip_prefix("/api/orders/") {
        return !order.contains('/') && method == Method::GET;
    }
    matches!(path, "/pay" | "/request" | "/buy" | "/swap" | "/favicon.svg" | "/favicon.ico")
        || path.strip_prefix("/pay/").is_some_and(|rest| !rest.is_empty() && !rest.contains('/'))
        || asset_name(path).is_some()
        || icon_name(path).is_some()
}

const SEARCH: &str = "/.well-known/search";

/// Files that agents and search engines look for at fixed addresses.
fn agent_file(path: &str) -> Option<&str> {
    if path.strip_prefix('/').and_then(|name| name.strip_suffix(".txt")).is_some_and(|key| key.len() == 32 && key.bytes().all(|b| b.is_ascii_hexdigit())) {
        return Some(&path[1..]);
    }
    let name = path.strip_prefix("/.well-known/")?;
    let known = matches!(name, "api-catalog" | "ai-catalog.json" | "security.txt" | "mcp-registry-auth" | "agent-skills/index.json")
        || name.strip_prefix("agent-skills/").and_then(|rest| rest.strip_suffix("/SKILL.md")).is_some_and(is_slug);
    known.then_some(&path[1..])
}

fn doc_name(path: &str) -> Option<String> {
    let name = path.strip_prefix("/docs/")?;
    let valid = !name.is_empty() && !name.starts_with('.') && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '.');
    if !valid || name.contains("..") {
        return None;
    }
    Some(if name.ends_with(".md") || name.ends_with(".json") { name.to_owned() } else { format!("{name}.html") })
}

fn is_slug(name: &str) -> bool {
    !name.is_empty() && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn guide_name(path: &str) -> Option<&str> {
    path.strip_prefix("/guides/").filter(|name| is_slug(name))
}

fn icon_name(path: &str) -> Option<&str> {
    let name = path.strip_prefix("/icons/")?.strip_suffix(".png")?;
    is_slug(name).then_some(&path["/icons/".len()..])
}

fn asset_name(path: &str) -> Option<&str> {
    let name = path.strip_prefix("/assets/")?;
    let valid = !name.is_empty()
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
        && [".js", ".css", ".svg", ".woff2"].iter().any(|extension| name.ends_with(extension));
    valid.then_some(name)
}

fn static_file(path: &str) -> Option<String> {
    if let Some((code, page)) = localized(path) {
        return static_file(page).filter(|name| name.ends_with(".html") && localized(page).is_none()).map(|name| format!("{code}/{name}"));
    }
    let relative = match path {
        "/" | "/index.html" => "index.html",
        "/pay" => "pay.html",
        "/request" => "request.html",
        "/buy" => "buy.html",
        "/swap" => "swap.html",
        "/api" => "api.html",
        "/developers" => "developers.html",
        "/integrations" => "integrations.html",
        "/open-source" => "open-source.html",
        "/terms" => "terms.html",
        "/acceptable-use" => "acceptable-use.html",
        "/privacy" => "privacy.html",
        "/data-processing" => "data-processing.html",
        "/docs" => "docs.html",
        "/support" => "support.html",
        "/item" => "item.html",
        "/shop" => "shop.html",
        "/license" => "license.html",
        "/download" => "download.html",
        "/unlock.js" => "unlock.js",
        "/blocked.json" => "blocked.json",
        "/downloads.json" => "downloads.json",
        "/llms.txt" => "llms.txt",
        "/llms-full.txt" => "llms-full.txt",
        "/robots.txt" => "robots.txt",
        "/sitemap.xml" => "sitemap.xml",
        "/favicon.svg" => "favicon.svg",
        "/favicon.ico" => "favicon.ico",
        "/manifest.webmanifest" => "manifest.webmanifest",
        _ if agent_file(path).is_some() => return agent_file(path).map(str::to_owned),
        _ if icon_name(path).is_some() => return icon_name(path).map(|name| format!("icons/{name}")),
        _ if guide_name(path).is_some() => return guide_name(path).map(|name| format!("guides/{name}.html")),
        _ if doc_name(path).is_some() => return doc_name(path).map(|name| format!("docs/{name}")),
        _ if path.strip_prefix("/pay/").is_some_and(|rest| !rest.is_empty() && !rest.contains('/')) => "pay.html",
        _ => return asset_name(path).map(|name| format!("assets/{name}")),
    };
    Some(relative.to_owned())
}

fn content_type(path: &Path) -> &'static str {
    match path.file_name().and_then(|name| name.to_str()) {
        Some("api-catalog") => return "application/linkset+json",
        Some("ai-catalog.json") => return "application/ai-catalog+json",
        Some("mcp-registry-auth") => return "text/plain; charset=utf-8",
        _ => {}
    }
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("webmanifest") => "application/manifest+json",
        Some("txt") => "text/plain; charset=utf-8",
        Some("md") => "text/markdown; charset=utf-8",
        Some("json") => "application/json",
        Some("xml") => "application/xml; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn is_hashed(path: &Path) -> bool {
    let Some(stem) = path.file_stem().and_then(|stem| stem.to_str()) else { return false };
    let is_code = matches!(path.extension().and_then(|extension| extension.to_str()), Some("js" | "css" | "woff2"));
    let Some(split) = stem.len().checked_sub(9) else { return false };
    is_code
        && stem.is_char_boundary(split)
        && stem[split..].starts_with('-')
        && stem[split + 1..].chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// The public site's own page for addresses that do not exist, in the visitor's language. The console has none.
fn missing_page(app: &App, path: &str) -> Option<Response<Body>> {
    let translated = localized(path).and_then(|(language, _)| app.settings.pages.read(&format!("{language}/404.html")));
    let bytes = translated.or_else(|| app.settings.pages.read("404.html"))?;
    Some(base(StatusCode::NOT_FOUND, "text/html; charset=utf-8", "no-store", bytes))
}

fn serve_static(app: &App, path: &str) -> Response<Body> {
    let Some(name) = static_file(path) else {
        return missing_page(app, path).unwrap_or_else(|| text(StatusCode::NOT_FOUND, "Not found"));
    };
    let file = Path::new(&name);
    match app.settings.pages.read(&name) {
        Some(bytes) => {
            let kind = content_type(file);
            let body = if kind.starts_with("text/html") && !app.settings.base_path.is_empty() {
                let prefix = &app.settings.base_path;
                Bytes::from(String::from_utf8_lossy(&bytes).replace("href=\"/", &format!("href=\"{prefix}/")).replace("src=\"/", &format!("src=\"{prefix}/")))
            } else {
                bytes
            };
            let cache = if is_hashed(file) { "public, max-age=31536000, immutable" } else if name == "unlock.js" { "public, max-age=3600" } else { "no-store" };
            let mut response = base(StatusCode::OK, kind, cache, body);
            if matches!(name.rsplit('/').next(), Some("pay.html" | "buy.html" | "swap.html" | "item.html")) && !name.starts_with("docs/") && !name.contains("/docs/") {
                response.headers_mut().remove("x-frame-options");
            }
            if name.starts_with(".well-known/") || name == "downloads.json" {
                response.headers_mut().insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
            }
            response
        }
        None if !app.settings.pages.has_pages() => text(StatusCode::SERVICE_UNAVAILABLE, "The pages have not been built. Run npm run build:web."),
        None => missing_page(app, path).unwrap_or_else(|| text(StatusCode::NOT_FOUND, "Not found")),
    }
}

/// The public site's answers for agents. The page itself when they are not asked for.
fn serve_page(app: &App, path: &str, query: Option<&str>, accept: Option<&str>) -> Response<Body> {
    let Some(agents) = &app.agents else { return serve_static(app, path) };
    if path == SEARCH {
        let (status, answer) = match asked_for(query) {
            Some(query) => (StatusCode::OK, agents.search(&query)),
            None => (StatusCode::BAD_REQUEST, "Say what to look for: /.well-known/search?q=fees\n".to_owned()),
        };
        let mut response = base(status, "text/markdown; charset=utf-8", "public, max-age=300", Bytes::from(answer));
        response.headers_mut().insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
        return response;
    }
    let Some(file) = agents.markdown(path) else { return serve_static(app, path) };
    let text = if wants_markdown(accept) { app.settings.pages.read(file) } else { None };
    let mut response = match text {
        Some(text) => base(StatusCode::OK, "text/markdown; charset=utf-8", "no-store", text),
        None => serve_static(app, path),
    };
    response.headers_mut().insert(VARY, HeaderValue::from_static("Accept"));
    if matches!(path, "/" | "/es/") {
        if let Ok(link) = HeaderValue::from_str(agents.link()) {
            response.headers_mut().insert(LINK, link);
        }
    }
    response
}

async fn read_json<B: Incoming>(request: Request<B>) -> Result<Value, &'static str>
where
    B::Error: Into<Box<dyn std::error::Error + Send + Sync>>,
{
    let collected = Limited::new(request.into_body(), MAX_BODY).collect().await.map_err(|_| "Payload too large.")?;
    serde_json::from_slice(&collected.to_bytes()).map_err(|_| "The body must be JSON.")
}

fn config(settings: &Settings, tunnel_url: Option<&str>, console: bool) -> Value {
    json!({
        "chainEnv": settings.chain_env,
        "isMainnet": settings.chain_env == ChainEnv::Mainnet,
        "basePath": settings.base_path,
        "publicUrl": tunnel_url.or(settings.public_url.as_deref()),
        "tunnel": tunnel_url.is_some(),
        "canTunnel": console && settings.public_url.is_none(),
        "console": console,
        "cardApi": settings.card_api,
        "swapApi": settings.swap_api,
        "rampApi": settings.ramp_api,
        "networks": settings.overrides,
        "updates": settings.updates.as_ref().filter(|_| console).map(|site| json!({ "version": env!("CARGO_PKG_VERSION"), "site": site })),
    })
}

/// Answers one request, whether it came over the network or from the app's own window.
pub async fn handle<B: Incoming>(app: Arc<App>, request: Request<B>, checkout_only: bool) -> Response<Body>
where
    B::Error: Into<Box<dyn std::error::Error + Send + Sync>>,
{
    if borrowed_name(&app.settings.bind, app.settings.port, app.settings.public_url.as_deref(), request.headers()) {
        return text(StatusCode::MISDIRECTED_REQUEST, "Open Critorino as http://localhost, with the same port.");
    }
    let base_path = app.settings.base_path.clone();
    let raw = request.uri().path().to_string();
    let path = if base_path.is_empty() {
        raw
    } else if raw == base_path {
        "/".to_string()
    } else if let Some(rest) = raw.strip_prefix(&format!("{base_path}/")) {
        format!("/{rest}")
    } else {
        return text(StatusCode::NOT_FOUND, "Not found");
    };
    // A HEAD request asks what a GET would answer. The body is left out on the way back.
    let method = if request.method() == Method::HEAD { Method::GET } else { request.method().clone() };

    let sent = request.headers().get(CONSOLE_HEADER).and_then(|value| value.to_str().ok());
    let checkout_only = checkout_only || !console_allowed(app.settings.console_secret.as_deref(), sent);
    if checkout_only && !is_checkout_path(&path, &method, app.settings.site_enabled) {
        let page = if method == Method::GET && !path.starts_with("/api/") { missing_page(&app, &path) } else { None };
        return page.unwrap_or_else(|| text(StatusCode::NOT_FOUND, "Not found"));
    }

    match (method.clone(), path.as_str()) {
        (Method::GET, "/api/health") => json_response(StatusCode::OK, &json!({ "ok": true, "chainEnv": app.settings.chain_env, "role": "treasury-console" })),
        (Method::GET, "/api/config") => json_response(StatusCode::OK, &config(&app.settings, app.tunnel.url().await.as_deref(), !checkout_only)),
        (Method::GET, "/api/prices") => {
            let snapshot = app.prices.snapshot().await;
            json_response(StatusCode::OK, &json!({
                "rates": snapshot.rates,
                "source": snapshot.source,
                "updatedAt": iso_time(snapshot.updated_at),
                "error": snapshot.error,
            }))
        }
        (Method::POST, "/api/orders") if from_another_site(request.headers()) => error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "Send it as application/json."),
        (Method::POST, "/api/orders") => {
            let body = match read_json(request).await {
                Ok(body) => body,
                Err(message) => return error(StatusCode::BAD_REQUEST, message),
            };
            let Some(encoded) = body.get("encoded").and_then(Value::as_str) else {
                return error(StatusCode::BAD_REQUEST, "An encoded payload is required.");
            };
            let mut orders = app.orders.lock().await;
            let stored = orders.remember(encoded, now_ms());
            if stored.is_ok() {
                if let Err(error) = orders.save() {
                    eprintln!("  short links could not be saved, so they will end when the server stops: {error}");
                }
            }
            match stored {
                Ok(stored) => json_response(StatusCode::OK, &json!({
                    "order": stored.order,
                    "expiresAt": stored.expires_at,
                    "path": format!("{base_path}/pay/{}", stored.order),
                })),
                Err(message) => error(StatusCode::BAD_REQUEST, message),
            }
        }
        (Method::GET, _) if path.starts_with("/api/orders/") => {
            let order = &path["/api/orders/".len()..];
            let encoded = if is_order_reference(order) { app.orders.lock().await.recall(order, now_ms()) } else { None };
            match encoded {
                Some(encoded) => json_response(StatusCode::OK, &json!({ "encoded": encoded })),
                None => error(
                    StatusCode::NOT_FOUND,
                    "This payment link is no longer available. It may have expired, or been replaced on the seller's server.",
                ),
            }
        }
        (Method::POST, "/api/tunnel") if from_another_site(request.headers()) => error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "Send it as application/json."),
        (Method::POST, "/api/tunnel") if app.settings.public_url.is_none() => {
            let open = read_json(request).await.ok().and_then(|body| body.get("open").and_then(Value::as_bool));
            match open {
                Some(true) => match Tunnel::open(&app).await {
                    Ok(url) => json_response(StatusCode::OK, &json!({ "url": url })),
                    Err(Trouble::Missing) => json_response(StatusCode::OK, &json!({ "url": null, "missing": true })),
                    Err(Trouble::Failed(message)) => error(StatusCode::BAD_GATEWAY, &message),
                },
                Some(false) => {
                    app.tunnel.close().await;
                    json_response(StatusCode::OK, &json!({ "url": null }))
                }
                None => error(StatusCode::BAD_REQUEST, "Say whether to open it: {\"open\": true}."),
            }
        }
        (Method::GET, "/api/latest") if app.settings.updates.is_some() => {
            match updates::latest(&app.client, app.settings.updates.as_deref().unwrap_or_default()).await {
                Some(latest) => json_response(StatusCode::OK, &json!(latest)),
                None => error(StatusCode::BAD_GATEWAY, "The site did not say which version is the newest."),
            }
        }
        (_, _) if path.starts_with("/api/") => error(StatusCode::NOT_FOUND, "This server answers /api/config, /api/prices, /api/health and /api/orders."),
        (Method::GET, _) => serve_page(&app, &path, request.uri().query(), request.headers().get(ACCEPT).and_then(|value| value.to_str().ok())),
        _ => text(StatusCode::METHOD_NOT_ALLOWED, "Method not allowed"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_time_matches_known_instants() {
        assert_eq!(iso_time(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_time(1_765_238_400_123), "2025-12-09T00:00:00.123Z");
        assert_eq!(iso_time(951_782_400_000), "2000-02-29T00:00:00.000Z");
    }

    #[test]
    fn a_console_secret_must_match_exactly_and_is_optional() {
        let secret = Some("a-long-secret-for-the-test-1");
        assert!(console_allowed(None, None));
        assert!(console_allowed(secret, secret));
        for sent in [None, Some(""), Some("a-long-secret-for-the-test-2"), Some("a-long-secret-for-the-test-11")] {
            assert!(!console_allowed(secret, sent), "{sent:?}");
        }
    }

    #[test]
    fn another_site_cannot_store_links_through_the_visitors_browser() {
        let headers = |pairs: &[(&'static str, &'static str)]| pairs.iter().map(|(name, value)| (hyper::header::HeaderName::from_static(name), HeaderValue::from_static(value))).collect::<HeaderMap>();
        assert!(from_another_site(&headers(&[("origin", "https://evil.example"), ("content-type", "text/plain")])));
        assert!(from_another_site(&headers(&[("sec-fetch-site", "cross-site")])));
        assert!(!from_another_site(&headers(&[("origin", "http://localhost:3001"), ("content-type", "application/json; charset=utf-8")])));
        assert!(!from_another_site(&headers(&[("content-type", "application/x-www-form-urlencoded")])));
    }

    #[test]
    fn a_website_cannot_point_its_own_name_at_the_console() {
        let asked = |bind: &str, host: &'static str| borrowed_name(bind, 3001, Some("https://pay.shop.example"), &HeaderMap::from_iter([(HOST, HeaderValue::from_static(host))]));
        for host in ["evil.example:3001", "EVIL.example.:3001", "127.0.0.1.nip.example:3001", "localhost.evil.example:3001", "x.shop.example:3001"] {
            assert!(asked("127.0.0.1", host), "{host}");
            assert!(!asked("0.0.0.0", host), "{host}");
        }
        for host in ["localhost:3001", "127.0.0.1:3001", "[::1]:3001", "critorino.localhost:3001", "nas:3001", "pay.shop.example:3001", "console.shop.example", "console.shop.example:8443"] {
            assert!(!asked("127.0.0.1", host), "{host}");
        }
        assert!(!borrowed_name("127.0.0.1", 3001, None, &HeaderMap::new()));
    }

    #[test]
    fn the_checkout_surface_is_exactly_what_the_checkout_needs() {
        for path in ["/pay", "/request", "/pay/CRT-4KTQ-9WHM", "/favicon.svg", "/assets/pay-C4f4IdyQ.js", "/api/config", "/api/prices", "/api/health", "/api/orders/CRT-4KTQ-9WHM"] {
            assert!(is_checkout_path(path, &Method::GET, false), "{path}");
        }
        for path in ["/", "/api", "/index.html", "/developers", "/llms.txt", "/api/orders", "/assets/../server.mjs", "/assets/.env", "/pay/a/b", "/src/console.js"] {
            assert!(!is_checkout_path(path, &Method::GET, false), "{path}");
        }
        assert!(!is_checkout_path("/api/orders", &Method::POST, false));
        assert!(!is_checkout_path("/api/orders/CRT-4KTQ-9WHM", &Method::POST, false));
    }

    #[test]
    fn site_mode_adds_only_the_public_pages() {
        for path in ["/", "/api", "/item", "/shop", "/license", "/download", "/unlock.js", "/blocked.json", "/developers", "/integrations", "/open-source", "/terms", "/acceptable-use", "/privacy", "/data-processing", "/support", "/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml"] {
            assert!(is_checkout_path(path, &Method::GET, true), "{path}");
        }
        for path in ["/.well-known/search", "/.well-known/ai-catalog.json", "/.well-known/agent-skills/index.json", "/.well-known/agent-skills/accept-crypto-payments/SKILL.md", "/0123456789abcdef0123456789abcdef.txt"] {
            assert!(is_checkout_path(path, &Method::GET, true), "{path}");
            assert!(!is_checkout_path(path, &Method::GET, false), "{path}");
        }
        for path in ["/index.html", "/registry.json", "/agents.json", "/search.json", "/_headers", "/developers.html", "/admin", "/api/orders", "/.well-known/other", "/.well-known/agent-skills/../../x/SKILL.md", "/secret.txt"] {
            assert!(!is_checkout_path(path, &Method::GET, true), "{path}");
        }
        assert!(!is_checkout_path("/", &Method::POST, true));
    }

    #[test]
    fn only_built_files_map_to_disk() {
        assert_eq!(static_file("/").as_deref(), Some("index.html"));
        assert_eq!(static_file("/pay/CRT-4KTQ-9WHM").as_deref(), Some("pay.html"));
        assert_eq!(static_file("/request").as_deref(), Some("request.html"));
        assert_eq!(static_file("/buy").as_deref(), Some("buy.html"));
        assert_eq!(static_file("/swap").as_deref(), Some("swap.html"));
        assert_eq!(static_file("/docs").as_deref(), Some("docs.html"));
        assert_eq!(static_file("/docs/swap").as_deref(), Some("docs/swap.html"));
        assert_eq!(static_file("/docs/links.md").as_deref(), Some("docs/links.md"));
        assert_eq!(static_file("/docs/fees-and-limits.es.md").as_deref(), Some("docs/fees-and-limits.es.md"));
        assert_eq!(static_file("/guides/fees-and-limits").as_deref(), Some("guides/fees-and-limits.html"));
        assert_eq!(static_file("/es/guides/card-payments").as_deref(), Some("es/guides/card-payments.html"));
        assert_eq!(static_file("/assets/figtree-Dq2kX0_a.woff2").as_deref(), Some("assets/figtree-Dq2kX0_a.woff2"));
        for path in ["/server.mjs", "/package.json", "/.env", "/assets/../x.js", "/assets/a.map", "/registry.json", "/pay.html", "/_headers", "/docs/../registry.json", "/docs/.env", "/docs/A.md", "/docs/"] {
            assert_eq!(static_file(path), None, "{path}");
        }
    }

    #[test]
    fn translated_pages_follow_their_english_ones() {
        assert_eq!(static_file("/es/buy").as_deref(), Some("es/buy.html"));
        assert_eq!(static_file("/es").as_deref(), Some("es/index.html"));
        assert_eq!(static_file("/es/").as_deref(), Some("es/index.html"));
        assert_eq!(static_file("/es/docs/telegram").as_deref(), Some("es/docs/telegram.html"));
        for path in ["/es/es/buy", "/es/llms.txt", "/es/assets/a.js", "/es/../registry.json", "/esx/buy", "/es/docs/links.md"] {
            assert_eq!(static_file(path), None, "{path}");
        }
        for path in ["/es/request", "/es/buy", "/es/swap"] {
            assert!(is_checkout_path(path, &Method::GET, false), "{path}");
        }
        for path in ["/es/", "/es", "/es/index.html", "/es/api/orders", "/es/terms"] {
            assert!(!is_checkout_path(path, &Method::GET, false), "{path}");
        }
        assert!(is_checkout_path("/es/", &Method::GET, true));
        assert!(is_checkout_path("/es/terms", &Method::GET, true));
    }

    #[test]
    fn hashed_assets_are_recognised() {
        assert!(is_hashed(Path::new("assets/pay-C4f4IdyQ.js")));
        assert!(is_hashed(Path::new("assets/index-DLAF0ckN.css")));
        assert!(is_hashed(Path::new("assets/pay-CG8V36-4.js")));
        assert!(is_hashed(Path::new("assets/figtree-Dq2kX0_a.woff2")));
        assert!(is_hashed(Path::new("assets/qr-D7_cQuAJ.js")));
        assert!(!is_hashed(Path::new("assets/a.js")));
        assert!(!is_hashed(Path::new("assets/logo.svg")));
        assert!(!is_hashed(Path::new("index.html")));
    }
}

use std::collections::BTreeMap;
use std::env;
use std::path::PathBuf;

use serde::Serialize;
use sha3::{Digest, Keccak256};

use crate::files::{Files, HAS_PAGES};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChainEnv {
    Mainnet,
    Testnet,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkOverride {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub rpc_urls: Vec<String>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub tokens: BTreeMap<String, String>,
}

#[derive(Debug)]
pub struct Settings {
    pub chain_env: ChainEnv,
    pub port: u16,
    pub bind: String,
    pub checkout_port: Option<u16>,
    pub checkout_bind: String,
    pub console_enabled: bool,
    pub site_enabled: bool,
    pub base_path: String,
    pub public_url: Option<String>,
    pub tunnel: bool,
    pub console_secret: Option<String>,
    pub card_api: Option<String>,
    pub swap_api: Option<String>,
    pub ramp_api: Option<String>,
    pub pages: Files,
    pub data_dir: Option<PathBuf>,
    /// The site that says which version is the newest. On in the downloadable programs.
    pub updates: Option<String>,
    pub price_ttl_ms: u64,
    pub max_orders: usize,
    pub overrides: BTreeMap<String, NetworkOverride>,
}

fn var(name: &str) -> Option<String> {
    env::var(name).ok().map(|value| value.trim().to_string()).filter(|value| !value.is_empty())
}

fn number<T: std::str::FromStr>(name: &str, default: T) -> Result<T, String> {
    match var(name) {
        None => Ok(default),
        Some(raw) => raw.parse().map_err(|_| format!("{name} must be a number, got {raw:?}.")),
    }
}

/// On or off. Anything else is refused: a mistyped word must not leave the console open.
fn switch(name: &str, value: Option<String>, usual: bool) -> Result<bool, String> {
    match value.map(|value| value.to_lowercase()).as_deref() {
        None => Ok(usual),
        Some("on" | "true" | "yes" | "1") => Ok(true),
        Some("off" | "false" | "no" | "0") => Ok(false),
        Some(other) => Err(format!("{name} must be on or off, got {other:?}.")),
    }
}

/// A mistyped test network must not take real money.
fn chain_env(value: Option<String>) -> Result<ChainEnv, String> {
    match value.map(|value| value.to_lowercase()).as_deref() {
        None | Some("mainnet") => Ok(ChainEnv::Mainnet),
        Some("testnet") => Ok(ChainEnv::Testnet),
        Some(other) => Err(format!("CRITORINO_CHAIN_ENV must be mainnet or testnet, got {other:?}.")),
    }
}

pub fn normalise_base_path(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.trim_start_matches('/') == "es" {
        return Err("CRITORINO_BASE_PATH cannot be /es: that address belongs to the Spanish pages.".into());
    }
    let prefixed = if trimmed.starts_with('/') { trimmed.to_string() } else { format!("/{trimmed}") };
    let valid = prefixed.split('/').skip(1).all(|segment| {
        !segment.is_empty() && segment.chars().all(|c| c.is_ascii_alphanumeric() || "._~-".contains(c))
    });
    if valid {
        Ok(prefixed)
    } else {
        Err(format!(
            "CRITORINO_BASE_PATH is not a usable URL prefix: {raw:?}. Expected something like \"/shop\". \
             On Git Bash for Windows, prefix the command with MSYS_NO_PATHCONV=1."
        ))
    }
}

pub fn eip55_problem(address: &str) -> Option<String> {
    let hex = address.strip_prefix("0x")?;
    if hex.len() != 40 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Some(format!("{address} is not a 20-byte hex address"));
    }
    if hex == hex.to_lowercase() || hex == hex.to_uppercase() {
        return Some(format!("{address} has no EIP-55 checksum; use the mixed-case form"));
    }
    let hash = Keccak256::digest(hex.to_lowercase().as_bytes());
    let expected: String = hex
        .to_lowercase()
        .chars()
        .enumerate()
        .map(|(index, c)| {
            let nibble = (hash[index / 2] >> if index % 2 == 0 { 4 } else { 0 }) & 0x0f;
            if c.is_ascii_alphabetic() && nibble >= 8 { c.to_ascii_uppercase() } else { c }
        })
        .collect();
    (expected != hex).then(|| format!("{address} has a bad EIP-55 checksum"))
}

fn overrides_from(vars: impl Iterator<Item = (String, String)>) -> Result<BTreeMap<String, NetworkOverride>, String> {
    let mut overrides: BTreeMap<String, NetworkOverride> = BTreeMap::new();
    let mut problems = Vec::new();
    for (name, value) in vars {
        let Some(rest) = name.strip_prefix("CRITORINO_") else { continue };
        let value = value.trim();
        if value.is_empty() {
            continue;
        }
        let parts: Vec<&str> = rest.split('_').collect();
        let upper = |part: &str| !part.is_empty() && part.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit());
        match parts.as_slice() {
            [network, "RPC"] if upper(network) => {
                let urls: Vec<String> = value.split(',').map(str::trim).filter(|url| !url.is_empty()).map(String::from).collect();
                if let Some(bad) = urls.iter().find(|url| !url.starts_with("https://") && !plain_http_allowed(url, false)) {
                    problems.push(format!("{name}: {bad} must start with https:// (plain http only to this computer, for testing)"));
                }
                overrides.entry((*network).to_string()).or_default().rpc_urls = urls;
            }
            [network, asset, "TOKEN"] if upper(network) && upper(asset) => {
                if let Some(problem) = eip55_problem(value) {
                    problems.push(format!("{name}: {problem}"));
                }
                overrides.entry((*network).to_string()).or_default().tokens.insert((*asset).to_string(), value.to_string());
            }
            _ => {}
        }
    }
    if problems.is_empty() {
        Ok(overrides)
    } else {
        Err(format!("Refusing to start: a wrong contract or endpoint silently loses funds.\n  - {}", problems.join("\n  - ")))
    }
}

impl Settings {
    pub fn from_env() -> Result<Self, String> {
        let chain_env = chain_env(var("CRITORINO_CHAIN_ENV"))?;
        let port = match var("PORT").or_else(|| var("ADMIN_PORT")) {
            None => 3001,
            Some(raw) => raw.parse().map_err(|_| format!("PORT must be a number, got {raw:?}."))?,
        };
        let checkout_port: u16 = number("CRITORINO_CHECKOUT_PORT", 0)?;
        let console_enabled = switch("CRITORINO_CONSOLE", var("CRITORINO_CONSOLE"), true)?;
        let site_enabled = switch("CRITORINO_SITE", var("CRITORINO_SITE"), false)?;
        let tunnel = switch("CRITORINO_TUNNEL", var("CRITORINO_TUNNEL"), false)?;
        if tunnel && var("CRITORINO_PUBLIC_URL").is_some() {
            return Err("CRITORINO_TUNNEL=on makes its own temporary address. Leave CRITORINO_PUBLIC_URL out, or turn the tunnel off.".into());
        }
        let console_secret = var("CRITORINO_CONSOLE_SECRET");
        if console_secret.as_ref().is_some_and(|secret| secret.len() < 24) {
            return Err("CRITORINO_CONSOLE_SECRET must be at least 24 characters.".into());
        }
        if site_enabled && console_enabled {
            return Err("CRITORINO_SITE=on serves the public site and needs CRITORINO_CONSOLE=off, so the console is never reachable from it.".into());
        }
        Ok(Self {
            chain_env,
            port,
            bind: var("CRITORINO_BIND").unwrap_or_else(|| "127.0.0.1".into()),
            checkout_port: if checkout_port != 0 { Some(checkout_port) } else { tunnel.then_some(3002) },
            checkout_bind: var("CRITORINO_CHECKOUT_BIND").unwrap_or_else(|| if tunnel { "127.0.0.1".into() } else { "0.0.0.0".into() }),
            console_enabled,
            site_enabled,
            tunnel,
            console_secret,
            base_path: normalise_base_path(&var("CRITORINO_BASE_PATH").unwrap_or_default())?,
            public_url: match var("CRITORINO_PUBLIC_URL") {
                None => None,
                Some(url) if url.starts_with("https://") || plain_http_allowed(&url, true) => Some(url.trim_end_matches('/').to_string()),
                Some(url) => return Err(format!("CRITORINO_PUBLIC_URL must start with https:// (plain http only on this computer or a local network), got {url:?}.")),
            },
            card_api: service_setting("CRITORINO_CARD_API", var("CRITORINO_CARD_API"), HOSTED_CARD_API)?,
            swap_api: service_setting("CRITORINO_SWAP_API", var("CRITORINO_SWAP_API"), HOSTED_SWAP_API)?,
            ramp_api: service_setting("CRITORINO_RAMP_API", var("CRITORINO_RAMP_API"), HOSTED_RAMP_API)?,
            pages: match var("CRITORINO_WEB_DIST") {
                Some(folder) => Files::Folder(folder.into()),
                None if HAS_PAGES => Files::Inside,
                None => Files::Folder("apps/web/dist".into()),
            },
            data_dir: var("CRITORINO_DATA").map(PathBuf::from).or_else(|| if HAS_PAGES { user_data_dir() } else { None }),
            updates: match var("CRITORINO_UPDATES") {
                None if !HAS_PAGES => None,
                site => service_setting("CRITORINO_UPDATES", site, HOSTED_SITE)?,
            },
            price_ttl_ms: number("CRITORINO_PRICE_TTL_MS", 60_000)?,
            max_orders: number("CRITORINO_MAX_ORDERS", 5_000)?,
            overrides: overrides_from(env::vars())?,
        })
    }
}

fn user_data_dir() -> Option<PathBuf> {
    if cfg!(windows) {
        return var("LOCALAPPDATA").map(|folder| PathBuf::from(folder).join("Critorino"));
    }
    var("XDG_DATA_HOME").map(PathBuf::from).or_else(|| var("HOME").map(|home| PathBuf::from(home).join(".local/share"))).map(|folder| folder.join("critorino"))
}

pub const HOSTED_SITE: &str = "https://critorino.com";
pub const HOSTED_CARD_API: &str = "https://card.critorino.com";
pub const HOSTED_SWAP_API: &str = "https://swap.critorino.com";
pub const HOSTED_RAMP_API: &str = "https://ramp.critorino.com";

fn plain_http_allowed(url: &str, local_network: bool) -> bool {
    let Some(rest) = url.strip_prefix("http://") else { return false };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let host = match authority.strip_prefix('[') {
        Some(bracketed) => bracketed.split(']').next().unwrap_or_default(),
        None => authority.split(':').next().unwrap_or_default(),
    };
    let parts: Vec<&str> = host.split('.').collect();
    let octets: Vec<u8> = parts.iter().filter_map(|part| part.parse().ok()).collect();
    let ipv4 = parts.len() == 4 && octets.len() == 4;
    if host == "localhost" || host == "::1" || (ipv4 && octets[0] == 127) {
        return true;
    }
    if !local_network {
        return false;
    }
    (host.ends_with(".local") && !ipv4)
        || (ipv4 && matches!(octets.as_slice(), [10, _, _, _] | [192, 168, _, _]))
        || (ipv4 && matches!(octets.as_slice(), [172, second, _, _] if (16..=31).contains(second)))
}

fn service_setting(name: &str, value: Option<String>, hosted: &str) -> Result<Option<String>, String> {
    match value {
        None => Ok(Some(hosted.to_string())),
        Some(off) if off.eq_ignore_ascii_case("off") => Ok(None),
        Some(url) if url.starts_with("https://") || plain_http_allowed(&url, false) => Ok(Some(url.trim_end_matches('/').to_string())),
        Some(url) => Err(format!("{name} must start with https:// (or be a localhost address for testing), or be off, got {url:?}.")),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn hosted_card_api_matches_the_pages() {
        let shared = include_str!("../../../packages/core/src/services.ts");
        assert!(shared.contains(&format!("HOSTED_CARD_API = \"{}\"", super::HOSTED_CARD_API)));
        assert!(shared.contains(&format!("HOSTED_SWAP_API = \"{}\"", super::HOSTED_SWAP_API)));
        assert!(shared.contains(&format!("HOSTED_RAMP_API = \"{}\"", super::HOSTED_RAMP_API)));
    }

    use super::*;

    #[test]
    fn checksums_are_verified() {
        assert_eq!(eip55_problem("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"), None);
        assert!(eip55_problem("0xa0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48").is_some());
        assert!(eip55_problem("0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48").is_some());
        assert_eq!(eip55_problem("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"), None);
    }

    #[test]
    fn mistyped_switches_and_networks_are_refused() {
        let say = |value: &str| Some(value.to_string());
        assert!(switch("X", None, true).unwrap());
        for off in ["off", "OFF", "false", "no", "0"] {
            assert!(!switch("X", say(off), true).unwrap(), "{off}");
        }
        for on in ["on", "True", "yes", "1"] {
            assert!(switch("X", say(on), false).unwrap(), "{on}");
        }
        assert!(switch("X", say("offf"), true).is_err());
        assert_eq!(chain_env(None).unwrap(), ChainEnv::Mainnet);
        assert_eq!(chain_env(say("Testnet")).unwrap(), ChainEnv::Testnet);
        assert!(chain_env(say("test")).is_err());
    }

    #[test]
    fn base_paths_are_normalised_or_refused() {
        assert_eq!(normalise_base_path("").unwrap(), "");
        assert_eq!(normalise_base_path("shop/").unwrap(), "/shop");
        assert_eq!(normalise_base_path("/a/b").unwrap(), "/a/b");
        assert!(normalise_base_path("/es").is_err());
        assert!(normalise_base_path("C:/Program Files/Git/shop").is_err());
    }

    #[test]
    fn overrides_are_read_and_bad_contracts_refused() {
        let vars = vec![
            ("CRITORINO_BASE_RPC".to_string(), "https://a.example, https://b.example".to_string()),
            ("CRITORINO_ETHEREUM_USDC_TOKEN".to_string(), "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48".to_string()),
            ("CRITORINO_CHAIN_ENV".to_string(), "testnet".to_string()),
        ];
        let overrides = overrides_from(vars.into_iter()).unwrap();
        assert_eq!(overrides["BASE"].rpc_urls, vec!["https://a.example", "https://b.example"]);
        assert_eq!(overrides["ETHEREUM"].tokens["USDC"], "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
        let bad = vec![("CRITORINO_ETHEREUM_USDC_TOKEN".to_string(), "0xa0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48".to_string())];
        assert!(overrides_from(bad.into_iter()).is_err());
        let plain = vec![("CRITORINO_BASE_RPC".to_string(), "http://rpc.example".to_string())];
        assert!(overrides_from(plain.into_iter()).is_err());
        let local = vec![("CRITORINO_BASE_RPC".to_string(), "http://127.0.0.1:8545".to_string())];
        assert!(overrides_from(local.into_iter()).is_ok());
    }

    #[test]
    fn plain_http_is_limited_to_this_computer_or_a_local_network() {
        assert!(plain_http_allowed("http://localhost:3001", false));
        assert!(plain_http_allowed("http://127.0.0.1:8545/rpc", false));
        assert!(plain_http_allowed("http://[::1]:3001", false));
        assert!(!plain_http_allowed("http://192.168.1.20:3001", false));
        assert!(plain_http_allowed("http://192.168.1.20:3001", true));
        assert!(plain_http_allowed("http://10.0.0.5", true));
        assert!(plain_http_allowed("http://172.20.1.1:3001", true));
        assert!(plain_http_allowed("http://shop.local:3001", true));
        assert!(!plain_http_allowed("http://172.32.1.1", true));
        assert!(!plain_http_allowed("http://pay.example.com", true));
        assert!(!plain_http_allowed("http://127.0.0.1.evil.example", true));
        assert!(!plain_http_allowed("http://10.0.0.5.evil.example", true));
        assert!(!plain_http_allowed("https://pay.example.com", true));
    }
}

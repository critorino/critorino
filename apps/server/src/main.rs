#![cfg_attr(all(windows, feature = "window"), windows_subsystem = "windows")]

mod agents;
mod files;
mod http;
mod launcher;
mod orders;
mod prices;
mod settings;
mod tunnel;
mod updates;
#[cfg(all(windows, feature = "window"))]
mod window;

use std::convert::Infallible;
use std::net::SocketAddr;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use hyper::server::conn::http1;
use hyper::service::service_fn;
use hyper_util::rt::{TokioIo, TokioTimer};
use tokio::net::TcpListener;
use tokio::sync::Mutex;

use crate::http::{App, handle};
use crate::files::HAS_PAGES;
use crate::orders::{Registry, now_ms};
use crate::prices::Prices;
use crate::settings::{ChainEnv, Settings};
use crate::tunnel::Tunnel;

/// Whoever opens a connection has this long to ask for something, so that idle ones cannot use them all up.
const ASK_WITHIN: Duration = Duration::from_secs(20);

async fn listen(app: Arc<App>, host: &str, port: u16, checkout_only: bool) -> Result<SocketAddr, String> {
    let listener = TcpListener::bind((host, port)).await.map_err(|error| format!("Cannot listen on {host}:{port}: {error}"))?;
    let address = listener.local_addr().map_err(|error| error.to_string())?;
    tokio::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                // Usually too many open files. Trying again at once would only keep the processor busy.
                tokio::time::sleep(Duration::from_millis(200)).await;
                continue;
            };
            let app = app.clone();
            tokio::spawn(async move {
                let service = service_fn(move |request| {
                    let app = app.clone();
                    async move { Ok::<_, Infallible>(handle(app, request, checkout_only).await) }
                });
                let _ = http1::Builder::new().timer(TokioTimer::new()).header_read_timeout(ASK_WITHIN).serve_connection(TokioIo::new(stream), service).await;
            });
        }
    });
    Ok(address)
}

/// A port for the checkout alone, that only this computer reaches. Boxed, because what answers there can ask for one too.
fn checkout_only(app: Arc<App>) -> Pin<Box<dyn Future<Output = Result<u16, String>> + Send>> {
    Box::pin(async move { listen(app, "127.0.0.1", 0, true).await.map(|address| address.port()) })
}

fn open(settings: Settings) -> Result<Arc<App>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("critorino-server")
        .build()
        .map_err(|error| error.to_string())?;
    let prices = Prices::new(client.clone(), &settings.pages, settings.price_ttl_ms)?;
    if !settings.pages.has_pages() {
        eprintln!("  the pages have not been built yet; run npm run build:web");
    }
    let orders = match &settings.data_dir {
        Some(folder) => Registry::open(folder, settings.max_orders, now_ms())?,
        None => Registry::new(settings.max_orders),
    };
    let agents = if settings.site_enabled { agents::Agents::read(&settings.pages) } else { None };
    Ok(Arc::new(App { client, orders: Mutex::new(orders), prices, tunnel: Tunnel::default(), agents, settings }))
}

async fn run() -> Result<(), String> {
    let settings = Settings::from_env()?;
    let show = HAS_PAGES && settings.console_enabled && !std::env::args().any(|argument| argument == "--no-browser");
    let home = format!("http://localhost:{}{}/", settings.port, settings.base_path);
    if show && launcher::already_running(settings.port).await {
        println!("Critorino is already running at {home}");
        launcher::open_browser(&home);
        return Ok(());
    }
    let app = open(settings)?;
    let settings = &app.settings;

    let main = listen(app.clone(), &settings.bind, settings.port, !settings.console_enabled).await?;
    if show {
        println!("\n  Critorino {} is open in your browser at {home}\n  Keep this window open while you use it. Close it to stop.", env!("CARGO_PKG_VERSION"));
        if settings.chain_env == ChainEnv::Testnet {
            println!("  Test networks only.");
        }
        println!();
        launcher::open_browser(&home);
    } else {
        println!("critorino server: http://{main}{}  [{:?}]", settings.base_path, settings.chain_env);
        if settings.chain_env == ChainEnv::Mainnet {
            println!("  mainnet configuration - real funds");
        }
    }
    if !settings.console_enabled {
        println!("  console disabled: this port serves the checkout only");
    } else if settings.bind != "127.0.0.1" && settings.bind != "::1" && settings.bind != "localhost" {
        println!("  bound to {} - put authentication in front of the console", settings.bind);
    }
    if let Some(port) = settings.checkout_port {
        let checkout = listen(app.clone(), &settings.checkout_bind, port, true).await?;
        app.tunnel.use_port(checkout.port());
        println!("  checkout-only endpoint: http://{checkout}{}/pay", settings.base_path);
        if settings.tunnel {
            println!("  opening a temporary tunnel to it");
            tokio::spawn(tunnel::run(app.clone()));
        } else {
            println!("  point a tunnel or reverse proxy at THIS port, never the console's");
        }
    }
    if settings.console_secret.is_some() {
        println!("  console locked: only requests carrying the console secret reach it");
    }
    tokio::signal::ctrl_c().await.map_err(|error| error.to_string())?;
    app.tunnel.close().await;
    Ok(())
}

fn main() {
    #[cfg(all(windows, feature = "window"))]
    if window::wanted() {
        window::run();
    }
    let runtime = tokio::runtime::Runtime::new().expect("a runtime");
    runtime.block_on(serve());
}

async fn serve() {
    if std::env::args().any(|argument| argument == "--version") {
        println!("critorino {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    if let Err(message) = run().await {
        eprintln!("\n  {message}\n");
        if HAS_PAGES {
            launcher::wait_for_enter();
        }
        std::process::exit(1);
    }
}

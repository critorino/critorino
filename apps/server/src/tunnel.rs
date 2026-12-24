use std::process::Stdio;
use std::sync::Arc;

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use crate::http::App;

pub fn quick_address(line: &str) -> Option<String> {
    let start = line.find("https://")?;
    let address: String = line[start..].chars().take_while(|c| c.is_ascii_alphanumeric() || ":/.-".contains(*c)).collect();
    let host = address.strip_prefix("https://")?.trim_end_matches('/');
    let name = host.strip_suffix(".trycloudflare.com")?;
    let valid = !name.is_empty() && name != "api" && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    valid.then(|| format!("https://{host}"))
}

pub async fn run(app: Arc<App>, port: u16) {
    let target = format!("http://127.0.0.1:{port}");
    let started = Command::new("cloudflared")
        .args(["tunnel", "--no-autoupdate", "--url", &target])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn();
    let mut child = match started {
        Ok(child) => child,
        Err(error) => {
            eprintln!("  tunnel not started: {error}. Install cloudflared (github.com/cloudflare/cloudflared) and restart.");
            eprintln!("  until then, links open at critorino.com or at the address set in the console");
            return;
        }
    };
    if let Some(output) = child.stderr.take() {
        let mut lines = BufReader::new(output).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let Some(address) = quick_address(&line) else { continue };
            if app.tunnel_url.read().await.as_deref() == Some(address.as_str()) {
                continue;
            }
            println!("  tunnel open: {address}{}/pay", app.settings.base_path);
            println!("  its links stop working when this server stops; give each one a deadline");
            *app.tunnel_url.write().await = Some(address);
        }
    }
    let _ = child.wait().await;
    *app.tunnel_url.write().await = None;
    eprintln!("  tunnel closed: links made through it no longer open. Restart the server for a new address.");
}

#[cfg(test)]
mod tests {
    use super::quick_address;

    #[test]
    fn the_address_is_read_from_the_log_and_nothing_else_is_taken_for_one() {
        let line = "2026-12-21T10:00:00Z INF |  https://blue-river-words-here.trycloudflare.com                    |";
        assert_eq!(quick_address(line).as_deref(), Some("https://blue-river-words-here.trycloudflare.com"));
        for line in [
            "INF Requesting new quick Tunnel on trycloudflare.com...",
            "ERR failed to request https://api.trycloudflare.com/tunnel",
            "INF see https://developers.cloudflare.com/cloudflare-one/",
            "INF https://evil.example/.trycloudflare.com",
        ] {
            assert_eq!(quick_address(line), None, "{line}");
        }
    }
}

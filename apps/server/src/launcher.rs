use std::io::{BufRead, IsTerminal};
use std::process::{Command, Stdio};
use std::time::Duration;

use serde_json::Value;

pub fn open_browser(url: &str) {
    let (program, arguments): (&str, &[&str]) = if cfg!(windows) {
        ("rundll32", &["url.dll,FileProtocolHandler"])
    } else if cfg!(target_os = "macos") {
        ("open", &[])
    } else {
        ("xdg-open", &[])
    };
    let _ = Command::new(program).args(arguments).arg(url).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
}

pub async fn already_running(port: u16) -> bool {
    let Ok(client) = reqwest::Client::builder().timeout(Duration::from_secs(2)).no_proxy().build() else { return false };
    let Ok(response) = client.get(format!("http://127.0.0.1:{port}/api/health")).send().await else { return false };
    response.json::<Value>().await.is_ok_and(|body| body["role"] == "treasury-console")
}

pub fn wait_for_enter() {
    if std::io::stdin().is_terminal() {
        println!("  Press Enter to close this window.");
        let _ = std::io::stdin().lock().read_line(&mut String::new());
    }
}

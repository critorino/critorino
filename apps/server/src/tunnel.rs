//! A temporary public address for the payment page, through Cloudflare's own program. The console is never behind it.

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{Mutex, OnceCell, RwLock, oneshot};
use tokio::task::JoinHandle;

use crate::http::App;

const ANSWERS_WITHIN: Duration = Duration::from_secs(40);

#[derive(Default)]
pub struct Tunnel {
    url: Arc<RwLock<Option<String>>>,
    /// The port that serves only the checkout. Opened once, when it is first needed.
    port: OnceCell<u16>,
    keeper: Mutex<Option<(oneshot::Sender<()>, JoinHandle<()>)>>,
}

#[derive(Debug, PartialEq)]
pub enum Trouble {
    /// Cloudflare's program is not on this computer.
    Missing,
    Failed(String),
}

pub fn quick_address(line: &str) -> Option<String> {
    let start = line.find("https://")?;
    let address: String = line[start..].chars().take_while(|c| c.is_ascii_alphanumeric() || ":/.-".contains(*c)).collect();
    let host = address.strip_prefix("https://")?.trim_end_matches('/');
    let name = host.strip_suffix(".trycloudflare.com")?;
    let valid = !name.is_empty() && name != "api" && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    valid.then(|| format!("https://{host}"))
}

/// Where its installers leave the program. The first is enough on most computers; the rest serve one that was installed
/// after this program started, which does not see the new path yet.
fn places() -> Vec<PathBuf> {
    let mut places = vec![PathBuf::from("cloudflared")];
    if cfg!(windows) {
        for (folder, rest) in [("LOCALAPPDATA", "Microsoft/WinGet/Links"), ("ProgramFiles(x86)", "cloudflared"), ("ProgramFiles", "cloudflared")] {
            places.extend(std::env::var_os(folder).map(|root| PathBuf::from(root).join(rest).join("cloudflared.exe")));
        }
    }
    places
}

fn start(port: u16) -> Result<Child, Trouble> {
    let target = format!("http://127.0.0.1:{port}");
    for place in places() {
        let mut command = Command::new(&place);
        command.args(["tunnel", "--no-autoupdate", "--url", &target]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x0800_0000); // No black window of its own.
        match command.spawn() {
            Ok(child) => return Ok(child),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(Trouble::Failed(error.to_string())),
        }
    }
    Err(Trouble::Missing)
}

impl Tunnel {
    pub async fn url(&self) -> Option<String> {
        self.url.read().await.clone()
    }

    pub fn use_port(&self, port: u16) {
        let _ = self.port.set(port);
    }

    /// Opens it, or gives the address of the one that is open.
    pub async fn open(app: &Arc<App>) -> Result<String, Trouble> {
        let tunnel = &app.tunnel;
        let mut keeper = tunnel.keeper.lock().await;
        if let Some(url) = tunnel.url().await {
            return Ok(url);
        }
        let port = *tunnel.port.get_or_try_init(|| crate::checkout_only(app.clone())).await.map_err(Trouble::Failed)?;
        let mut child = start(port)?;
        let Some(output) = child.stderr.take() else { return Err(Trouble::Failed("It gave no output.".into())) };
        let mut lines = BufReader::new(output).lines();
        let found = tokio::time::timeout(ANSWERS_WITHIN, async {
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(address) = quick_address(&line) {
                    return Some(address);
                }
            }
            None
        });
        let Some(address) = found.await.ok().flatten() else { return Err(Trouble::Failed("Cloudflare gave no address. Check the connection and try again.".into())) };
        *tunnel.url.write().await = Some(address.clone());

        let (stop, mut stopped) = oneshot::channel();
        let url = tunnel.url.clone();
        let task = tokio::spawn(async move {
            // Its output has to be read to the end, or the program stops when nobody takes it.
            loop {
                tokio::select! {
                    line = lines.next_line() => if !matches!(line, Ok(Some(_))) { break },
                    _ = &mut stopped => break,
                }
            }
            let _ = child.kill().await;
            *url.write().await = None;
        });
        *keeper = Some((stop, task));
        Ok(address)
    }

    /// Returns when the program has ended, so that nothing is left running after this one.
    pub async fn close(&self) {
        if let Some((stop, task)) = self.keeper.lock().await.take() {
            let _ = stop.send(());
            let _ = task.await;
        }
    }
}

/// For servers that ask for one with CRITORINO_TUNNEL=on.
pub async fn run(app: Arc<App>) {
    match Tunnel::open(&app).await {
        Ok(address) => {
            println!("  tunnel open: {address}{}/pay", app.settings.base_path);
            println!("  its links stop working when this server stops; give each one a deadline");
        }
        Err(trouble) => {
            let why = match trouble {
                Trouble::Missing => "cloudflared is not installed (github.com/cloudflare/cloudflared)".to_string(),
                Trouble::Failed(message) => message,
            };
            eprintln!("  tunnel not started: {why}");
            eprintln!("  until then, links open at critorino.com or at the address set in the console");
        }
    }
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

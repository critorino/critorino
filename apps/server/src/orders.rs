use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use serde_json::Value;

const DEFAULT_TTL_MS: u64 = 24 * 60 * 60 * 1000;

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_millis() as u64).unwrap_or(0)
}

pub fn is_order_reference(value: &str) -> bool {
    let mut chars = value.chars();
    chars.next().is_some_and(|first| first.is_ascii_alphanumeric())
        && value.len() <= 40
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '-')
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    encoded: String,
    expires_at: u64,
    sequence: u64,
}

pub struct Registry {
    entries: HashMap<String, Entry>,
    capacity: usize,
    sequence: u64,
    file: Option<PathBuf>,
}

pub struct Stored {
    pub order: String,
    pub expires_at: u64,
}

impl Registry {
    pub fn new(capacity: usize) -> Self {
        Self { entries: HashMap::new(), capacity: capacity.max(1), sequence: 0, file: None }
    }

    /// Links kept in `folder`, so the ones already sent survive a restart.
    pub fn open(folder: &Path, capacity: usize, now: u64) -> Result<Self, String> {
        std::fs::create_dir_all(folder).map_err(|error| format!("{} cannot be used: {error}", folder.display()))?;
        let file = folder.join("links.json");
        let entries: HashMap<String, Entry> = match std::fs::read(&file) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|error| format!("{} is damaged ({error}). Move it away to start without the old short links.", file.display()))?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => HashMap::new(),
            Err(error) => return Err(format!("{} cannot be read: {error}", file.display())),
        };
        let sequence = entries.values().map(|entry| entry.sequence).max().unwrap_or(0);
        let mut registry = Self { entries, capacity: capacity.max(1), sequence, file: Some(file) };
        registry.sweep(now);
        Ok(registry)
    }

    pub fn save(&self) -> std::io::Result<()> {
        let Some(file) = &self.file else { return Ok(()) };
        let next = file.with_extension("new");
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let mut output = options.open(&next)?;
        output.write_all(&serde_json::to_vec(&self.entries)?)?;
        output.sync_all()?;
        std::fs::rename(next, file)
    }

    fn sweep(&mut self, now: u64) {
        self.entries.retain(|_, entry| entry.expires_at > now);
    }

    pub fn remember(&mut self, encoded: &str, now: u64) -> Result<Stored, &'static str> {
        let bytes = URL_SAFE_NO_PAD.decode(encoded.trim_end_matches('=')).map_err(|_| "That payload is not valid base64url.")?;
        let payload: Value = serde_json::from_slice(&bytes).map_err(|_| "That payload is not valid JSON.")?;
        let order = payload.get("o").and_then(Value::as_str).filter(|order| is_order_reference(order)).ok_or("That is not a valid order number.")?;
        let expires_at = match payload.get("e") {
            None | Some(Value::Null) => now + DEFAULT_TTL_MS,
            Some(value) => value.as_u64().ok_or("The deadline must be a whole number of milliseconds.")?,
        };
        if expires_at <= now {
            return Err("That payment link has already expired.");
        }
        self.sweep(now);
        if self.entries.len() >= self.capacity && !self.entries.contains_key(order) {
            if let Some(oldest) = self.entries.iter().min_by_key(|(_, entry)| entry.sequence).map(|(key, _)| key.clone()) {
                self.entries.remove(&oldest);
            }
        }
        self.sequence += 1;
        self.entries.insert(order.to_string(), Entry { encoded: encoded.to_string(), expires_at, sequence: self.sequence });
        Ok(Stored { order: order.to_string(), expires_at })
    }

    pub fn recall(&mut self, order: &str, now: u64) -> Option<String> {
        let live = self.entries.get(order).map(|entry| entry.expires_at > now)?;
        if live {
            self.entries.get(order).map(|entry| entry.encoded.clone())
        } else {
            self.entries.remove(order);
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn encode(order: &str, deadline: Option<u64>) -> String {
        let deadline = deadline.map_or("null".to_string(), |value| value.to_string());
        URL_SAFE_NO_PAD.encode(format!(r#"{{"v":1,"o":"{order}","e":{deadline}}}"#))
    }

    #[test]
    fn order_references_match_the_link_format() {
        for order in ["CRT-4KTQ-9WHM", "JUL-200731262046", "INV-42", "a1"] {
            assert!(is_order_reference(order), "{order}");
        }
        for order in ["", "-lead", "../server.mjs", "a b", "CRT_1", &"A".repeat(41)] {
            assert!(!is_order_reference(order), "{order}");
        }
    }

    #[test]
    fn links_expire_at_their_deadline() {
        let mut registry = Registry::new(10);
        registry.remember(&encode("CRT-4KTQ-9WHM", Some(2_000)), 1_000).unwrap();
        assert!(registry.recall("CRT-4KTQ-9WHM", 1_500).is_some());
        assert!(registry.recall("CRT-4KTQ-9WHM", 2_000).is_none());
    }

    #[test]
    fn a_link_without_deadline_lives_one_day() {
        let mut registry = Registry::new(10);
        let stored = registry.remember(&encode("CRT-4KTQ-9WHM", None), 1_000).unwrap();
        assert_eq!(stored.expires_at, 1_000 + DEFAULT_TTL_MS);
    }

    #[test]
    fn the_oldest_link_gives_way_at_capacity() {
        let mut registry = Registry::new(2);
        registry.remember(&encode("CRT-AAAA-AAAA", None), 1).unwrap();
        registry.remember(&encode("CRT-BBBB-BBBB", None), 2).unwrap();
        registry.remember(&encode("CRT-CCCC-CCCC", None), 3).unwrap();
        assert!(registry.recall("CRT-AAAA-AAAA", 4).is_none());
        assert!(registry.recall("CRT-CCCC-CCCC", 4).is_some());
    }

    #[test]
    fn links_survive_a_restart_until_their_deadline() {
        let folder = std::env::temp_dir().join(format!("critorino-links-{}-{}", std::process::id(), now_ms()));
        let mut registry = Registry::open(&folder, 10, 1).unwrap();
        registry.remember(&encode("CRT-AAAA-AAAA", Some(2_000)), 1).unwrap();
        registry.remember(&encode("CRT-BBBB-BBBB", Some(9_000)), 2).unwrap();
        registry.save().unwrap();
        let mut again = Registry::open(&folder, 10, 5_000).unwrap();
        assert!(again.recall("CRT-AAAA-AAAA", 5_000).is_none());
        assert!(again.recall("CRT-BBBB-BBBB", 5_000).is_some());
        assert_eq!(again.sequence, 2);
        std::fs::write(folder.join("links.json"), "{").unwrap();
        assert!(Registry::open(&folder, 10, 1).is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn malformed_and_expired_payloads_are_refused() {
        let mut registry = Registry::new(10);
        assert!(registry.remember("not base64 !", 1).is_err());
        assert!(registry.remember(&encode("../nope", None), 1).is_err());
        assert!(registry.remember(&encode("CRT-4KTQ-9WHM", Some(5)), 10).is_err());
    }
}

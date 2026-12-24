use curve25519_dalek::constants::ED25519_BASEPOINT_TABLE;
use curve25519_dalek::scalar::Scalar;
use serde_json::{Value, json};
use zeroize::Zeroizing;

use crate::hd::{HARD, Result, Seed, keccak};

/// The word list is kept once, next to the web console's code.
const WORDS: &str = include_str!("../../../../packages/chains/src/monero-words.ts");

fn words() -> Vec<&'static str> {
    WORDS.split('`').nth(1).unwrap_or_default().split_whitespace().collect()
}

/// The spend key a hardware wallet makes from the same 12 words.
fn spend_key(seed: &Seed) -> Result<Zeroizing<Scalar>> {
    let node = seed.node(&[44 | HARD, 128 | HARD, HARD, 0, 0])?;
    let hashed = Zeroizing::new(keccak(&[node.secret().to_bytes().as_ref()]));
    Ok(Zeroizing::new(Scalar::from_bytes_mod_order(*hashed)))
}

/// What the app keeps to see payments: the private view key and the public spend key.
pub fn watch_keys(seed: &Seed) -> Result<Value> {
    let spend = spend_key(seed)?;
    let view = Zeroizing::new(Scalar::from_bytes_mod_order(keccak(&[spend.as_bytes()])));
    Ok(json!({ "view": hex::encode(view.as_bytes()), "spend": hex::encode((ED25519_BASEPOINT_TABLE * &*spend).compress().as_bytes()) }))
}

fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(u32::MAX, |crc, byte| (0..8).fold(crc ^ u32::from(*byte), |crc, _| if crc & 1 == 1 { (crc >> 1) ^ 0xedb8_8320 } else { crc >> 1 }))
}

/// The 25 words that open this wallet in a Monero app. `watched` is the public spend key the app already watches, or empty.
pub fn seed_words(seed: &Seed, watched: &str) -> Result<Zeroizing<String>> {
    if !watched.is_empty() && watch_keys(seed)?["spend"] != watched {
        return Err("Those words do not open the Monero wallet watched here.".into());
    }
    let list = words();
    let count = list.len() as u32;
    let spend = spend_key(seed)?;
    let mut picked = Vec::with_capacity(25);
    for part in spend.as_bytes().chunks_exact(4) {
        let value = u32::from_le_bytes([part[0], part[1], part[2], part[3]]);
        let first = value % count;
        let second = (value / count + first) % count;
        picked.extend([first, second, (value / count / count + second) % count].map(|at| list[at as usize]));
    }
    let starts = Zeroizing::new(picked.iter().map(|word| &word[..3]).collect::<String>());
    picked.push(picked[crc32(starts.as_bytes()) as usize % picked.len()]);
    Ok(Zeroizing::new(picked.join(" ")))
}

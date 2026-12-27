use bip39::Mnemonic;
use hmac::{Hmac, Mac};
use k256::elliptic_curve::PrimeField;
use k256::elliptic_curve::sec1::ToSec1Point;
use k256::{NonZeroScalar, Scalar, SecretKey};
use ripemd::Ripemd160;
use sha2::{Digest, Sha256, Sha512};
use sha3::Keccak256;
use zeroize::Zeroizing;

use crate::session::{Kind, account_path};

pub type Result<T> = std::result::Result<T, String>;
pub const HARD: u32 = 0x8000_0000;

pub struct Seed(Zeroizing<[u8; 64]>);

/// A key and its chain code: everything below one step of a wallet, and nothing above it.
pub type Branch = Zeroizing<[u8; 64]>;

/// Where keys come from: the recovery phrase, or what was saved from it on this device.
pub trait KeySource {
    fn account(&self, kind: Kind, mainnet: bool) -> Result<Node>;
    fn solana(&self, mainnet: bool, index: u32) -> Result<ed25519_dalek::SigningKey>;
    /// What to say when an address is not from this wallet.
    fn stranger(&self) -> &'static str;
}

pub struct Node {
    key: SecretKey,
    chain: Zeroizing<[u8; 32]>,
    depth: u8,
    parent: [u8; 4],
    number: u32,
}

fn hmac512(key: &[u8], parts: &[&[u8]]) -> Zeroizing<[u8; 64]> {
    let mut mac = Hmac::<Sha512>::new_from_slice(key).expect("any key length is valid");
    for part in parts {
        mac.update(part);
    }
    Zeroizing::new(mac.finalize().into_bytes().into())
}

pub fn sha256(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}

pub fn keccak(parts: &[&[u8]]) -> [u8; 32] {
    let mut hash = Keccak256::new();
    for part in parts {
        hash.update(part);
    }
    hash.finalize().into()
}

pub fn hash160(bytes: &[u8]) -> [u8; 20] {
    Ripemd160::digest(sha256(bytes)).into()
}

pub fn generate_phrase() -> Result<Zeroizing<String>> {
    let mut entropy = Zeroizing::new([0u8; 16]);
    getrandom::getrandom(entropy.as_mut()).map_err(|_| "This phone could not make a secure random number.".to_string())?;
    let mnemonic = Mnemonic::from_entropy(entropy.as_ref()).map_err(|error| error.to_string())?;
    Ok(Zeroizing::new(mnemonic.to_string()))
}

impl Seed {
    pub fn from_phrase(phrase: &[u8]) -> Result<Self> {
        let text = std::str::from_utf8(phrase).map_err(|_| "That is not a valid recovery phrase.".to_string())?;
        let mut cleaned = Zeroizing::new(String::with_capacity(text.len()));
        for word in text.split_whitespace() {
            if !cleaned.is_empty() {
                cleaned.push(' ');
            }
            cleaned.extend(word.chars().map(|c| c.to_ascii_lowercase()));
        }
        let mnemonic = Mnemonic::parse_in_normalized(bip39::Language::English, &cleaned)
            .map_err(|_| "That recovery phrase is not valid. Check the words and their order.".to_string())?;
        Ok(Self(Zeroizing::new(mnemonic.to_seed_normalized(""))))
    }

    pub fn node(&self, path: &[u32]) -> Result<Node> {
        let mixed = hmac512(b"Bitcoin seed", &[self.0.as_ref()]);
        let mut chain = Zeroizing::new([0u8; 32]);
        chain.copy_from_slice(&mixed[32..]);
        let mut node = Node { key: SecretKey::from_slice(&mixed[..32]).map_err(|_| "This phrase cannot make a key.".to_string())?, chain, depth: 0, parent: [0; 4], number: 0 };
        for index in path {
            node = node.child(*index)?;
        }
        Ok(node)
    }

    pub fn solana_branch(&self) -> Branch {
        solana_steps(hmac512(b"ed25519 seed", &[self.0.as_ref()]), [44, 501])
    }
}

impl KeySource for Seed {
    fn account(&self, kind: Kind, mainnet: bool) -> Result<Node> {
        self.node(&account_path(kind, mainnet))
    }

    fn solana(&self, _: bool, index: u32) -> Result<ed25519_dalek::SigningKey> {
        Ok(solana_below(&self.solana_branch(), index))
    }

    fn stranger(&self) -> &'static str {
        "This recovery phrase does not belong to the watched wallet. Nothing was signed."
    }
}

fn solana_steps(mut mixed: Branch, steps: [u32; 2]) -> Branch {
    for step in steps {
        let number = (step | HARD).to_be_bytes();
        mixed = hmac512(&mixed[32..], &[&[0], &mixed[..32], &number]);
    }
    mixed
}

pub fn solana_below(branch: &Branch, index: u32) -> ed25519_dalek::SigningKey {
    let mixed = solana_steps(branch.clone(), [index, 0]);
    let mut secret = Zeroizing::new([0u8; 32]);
    secret.copy_from_slice(&mixed[..32]);
    ed25519_dalek::SigningKey::from_bytes(&secret)
}

impl Node {
    pub fn branch(&self) -> Branch {
        let mut out = Zeroizing::new([0u8; 64]);
        out[..32].copy_from_slice(Zeroizing::new(self.key.to_bytes()).as_slice());
        out[32..].copy_from_slice(self.chain.as_ref());
        out
    }

    /// Good for making the keys below it. Its place in the wallet is not known, so it cannot be written as an extended key.
    pub fn from_branch(branch: &Branch) -> Result<Self> {
        let mut chain = Zeroizing::new([0u8; 32]);
        chain.copy_from_slice(&branch[32..]);
        Ok(Self { key: SecretKey::from_slice(&branch[..32]).map_err(|_| "The saved key could not be read. Delete it and save it again.".to_string())?, chain, depth: 3, parent: [0; 4], number: 0 })
    }

    pub fn child(&self, number: u32) -> Result<Self> {
        let public = self.public_key();
        let bytes = number.to_be_bytes();
        let mixed = if number & HARD != 0 {
            let secret = Zeroizing::new(self.key.to_bytes());
            hmac512(self.chain.as_ref(), &[&[0], secret.as_slice(), &bytes])
        } else {
            hmac512(self.chain.as_ref(), &[&public, &bytes])
        };
        let bad = || "This phrase cannot make that address.".to_string();
        let left = Zeroizing::new(k256::FieldBytes::try_from(&mixed[..32]).map_err(|_| bad())?);
        let tweak: Scalar = Option::from(Scalar::from_repr(*left)).ok_or_else(bad)?;
        let sum = tweak + self.key.to_nonzero_scalar().as_ref();
        let scalar: NonZeroScalar = Option::from(NonZeroScalar::new(sum)).ok_or_else(bad)?;
        let mut chain = Zeroizing::new([0u8; 32]);
        chain.copy_from_slice(&mixed[32..]);
        let mut parent = [0u8; 4];
        parent.copy_from_slice(&hash160(&public)[..4]);
        Ok(Self { key: SecretKey::from(scalar), chain, depth: self.depth + 1, parent, number })
    }

    pub fn public_key(&self) -> [u8; 33] {
        compressed(&self.key)
    }

    pub fn secret(self) -> SecretKey {
        self.key
    }

    pub fn extended_public(&self, version: [u8; 4]) -> String {
        let mut out = Vec::with_capacity(78);
        out.extend_from_slice(&version);
        out.push(self.depth);
        out.extend_from_slice(&self.parent);
        out.extend_from_slice(&self.number.to_be_bytes());
        out.extend_from_slice(self.chain.as_ref());
        out.extend_from_slice(&self.public_key());
        bs58::encode(out).with_check().into_string()
    }
}

pub fn compressed(key: &SecretKey) -> [u8; 33] {
    key.public_key().to_sec1_point(true).as_bytes().try_into().expect("a compressed key is 33 bytes")
}

pub fn evm_bytes(key: &SecretKey) -> [u8; 20] {
    let point = key.public_key().to_sec1_point(false);
    keccak(&[&point.as_bytes()[1..]])[12..].try_into().expect("20 bytes")
}

pub fn evm_text(address: &[u8; 20]) -> String {
    let lower = hex::encode(address);
    let hash = keccak(&[lower.as_bytes()]);
    let mixed: String = lower
        .chars()
        .enumerate()
        .map(|(position, c)| {
            let nibble = (hash[position / 2] >> (if position % 2 == 0 { 4 } else { 0 })) & 0xf;
            if nibble >= 8 { c.to_ascii_uppercase() } else { c }
        })
        .collect();
    format!("0x{mixed}")
}

pub fn evm_parse(text: &str) -> Result<[u8; 20]> {
    let bytes = text.strip_prefix("0x").and_then(|rest| hex::decode(rest).ok()).and_then(|bytes| bytes.try_into().ok());
    bytes.ok_or_else(|| format!("{text} is not a valid 0x address."))
}

pub fn tron_text(address: &[u8; 20]) -> String {
    let mut bytes = vec![0x41];
    bytes.extend_from_slice(address);
    bs58::encode(bytes).with_check().into_string()
}

pub fn tron_parse(text: &str) -> Result<[u8; 20]> {
    let bytes = bs58::decode(text).with_check(None).into_vec().ok().filter(|bytes| bytes.len() == 21 && bytes[0] == 0x41);
    bytes.and_then(|bytes| bytes[1..].try_into().ok()).ok_or_else(|| format!("{text} is not a valid TRON address."))
}

pub fn bitcoin_text(public: &[u8; 33], mainnet: bool) -> String {
    let hrp = bech32::Hrp::parse_unchecked(if mainnet { "bc" } else { "tb" });
    bech32::segwit::encode_v0(hrp, &hash160(public)).expect("a 20 byte program is valid")
}

pub fn solana_parse(text: &str) -> Result<[u8; 32]> {
    bs58::decode(text).into_vec().ok().and_then(|bytes| bytes.try_into().ok()).ok_or_else(|| format!("{text} is not a valid Solana address."))
}

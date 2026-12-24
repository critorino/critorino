use std::time::{Duration, Instant};

use k256::SecretKey;
use k256::ecdsa::SigningKey;
use serde::Deserialize;
use serde_json::{Value, json};
use zeroize::Zeroizing;

use crate::hd::{HARD, KeySource, Result, Seed, bitcoin_text, compressed, evm_bytes, evm_parse, evm_text, solana_parse, tron_parse, tron_text};
use crate::monero::watch_keys;
use crate::{btc, evm, solana, tron};

const LIFETIME: Duration = Duration::from_secs(600);
/// A list is paid one by one, and each waits for its block.
const PER_LINE: Duration = Duration::from_secs(15);
const AUTHORIZATION_SECONDS: u128 = 7_200;

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "UPPERCASE")]
pub enum Kind {
    Evm,
    Tron,
    Bitcoin,
    Solana,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Source {
    pub index: u32,
    pub address: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FeeWallet {
    pub index: u32,
    pub address: String,
    pub max_each: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Payout {
    pub to: String,
    pub amount: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Policy {
    pub kind: Kind,
    pub mainnet: bool,
    #[serde(default)]
    pub chain_id: u64,
    pub token: Option<String>,
    pub to: String,
    pub from: Vec<Source>,
    pub fee_wallet: Option<FeeWallet>,
    pub max_total: Option<String>,
    pub max_fee: String,
    /// Several people paid in one approval. Each line is signed once, for its exact amount, and `to` is not used.
    #[serde(default)]
    pub payouts: Vec<Payout>,
}

enum Secret {
    Curve(SigningKey),
    Edwards(ed25519_dalek::SigningKey),
}

struct Held {
    address: String,
    secret: Secret,
    source: bool,
}

pub struct Session {
    policy: Policy,
    keys: Vec<Held>,
    to: String,
    owed: Vec<(String, u128)>,
    is_list: bool,
    lines: u32,
    remaining: Option<u128>,
    max_fee: u128,
    funding_each: u128,
    opened: Instant,
}

/// The one way each address is written here, so that two spellings of it compare as equal.
fn canonical(kind: Kind, mainnet: bool, address: &str) -> Result<String> {
    match kind {
        Kind::Evm => Ok(evm_text(&evm_parse(address)?)),
        Kind::Tron => Ok(tron_text(&tron_parse(address)?)),
        Kind::Solana => solana_parse(address).map(|bytes| bs58::encode(bytes).into_string()),
        Kind::Bitcoin => btc::script_for(address, mainnet).map(hex::encode),
    }
}

const PAYOUTS_MAX: usize = 500;
const REFUSED: &str = "This transaction is not what you approved. Nothing was signed.";

fn amount(text: &str) -> Result<u128> {
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) { Err("The approved amount could not be read.".into()) } else { text.parse().map_err(|_| "The approved amount is too large.".to_string()) }
}

pub fn account_path(kind: Kind, mainnet: bool) -> [u32; 3] {
    match kind {
        Kind::Tron => [44 | HARD, 195 | HARD, HARD],
        Kind::Bitcoin => [84 | HARD, if mainnet { HARD } else { 1 | HARD }, HARD],
        _ => [44 | HARD, 60 | HARD, HARD],
    }
}

pub fn address_at(keys: &dyn KeySource, kind: Kind, mainnet: bool, index: u32) -> Result<String> {
    derive(keys, kind, mainnet, index).map(|(address, _)| address)
}

fn derive(keys: &dyn KeySource, kind: Kind, mainnet: bool, index: u32) -> Result<(String, Secret)> {
    if index & HARD != 0 {
        return Err("The address number is too large.".into());
    }
    if kind == Kind::Solana {
        let key = keys.solana(mainnet, index)?;
        return Ok((bs58::encode(key.verifying_key().as_bytes()).into_string(), Secret::Edwards(key)));
    }
    Ok(named(kind, mainnet, keys.account(kind, mainnet)?.child(0)?.child(index)?.secret()))
}

/// A key and the address it pays from.
fn named(kind: Kind, mainnet: bool, secret: SecretKey) -> (String, Secret) {
    let address = match kind {
        Kind::Bitcoin => bitcoin_text(&compressed(&secret), mainnet),
        Kind::Tron => tron_text(&evm_bytes(&secret)),
        _ => evm_text(&evm_bytes(&secret)),
    };
    (address, Secret::Curve(SigningKey::from(secret)))
}

/// A private key as another wallet exports it: hex, WIF for Bitcoin, base58 for Solana.
fn outside(kind: Kind, mainnet: bool, text: &str) -> Result<(String, Secret)> {
    let wrong = "That is not a private key of this network. Copy it again from the wallet it is in.";
    let curve = |bytes: &[u8]| SecretKey::from_slice(bytes).map(|secret| named(kind, mainnet, secret)).map_err(|_| wrong.to_string());
    if text.split_whitespace().count() > 1 {
        return Err("That looks like a recovery phrase. This asks for the private key of one address.".into());
    }
    match kind {
        Kind::Solana => {
            let bytes = Zeroizing::new(bs58::decode(text).into_vec().map_err(|_| wrong)?);
            let secret: Zeroizing<[u8; 32]> = Zeroizing::new(bytes.get(..32).and_then(|half| half.try_into().ok()).ok_or(wrong)?);
            let key = ed25519_dalek::SigningKey::from_bytes(&secret);
            if bytes.len() != 32 && bytes[32..] != key.verifying_key().as_bytes()[..] {
                return Err("That private key is damaged: its two halves do not match.".into());
            }
            Ok((bs58::encode(key.verifying_key().as_bytes()).into_string(), Secret::Edwards(key)))
        }
        Kind::Bitcoin => {
            let bytes = Zeroizing::new(bs58::decode(text).with_check(None).into_vec().map_err(|_| wrong)?);
            // The last byte says the address uses the short form of the public key, as every address here does.
            if bytes.len() != 34 || bytes[33] != 1 || bytes[0] != if mainnet { 0x80 } else { 0xef } {
                return Err(wrong.into());
            }
            curve(&bytes[1..33])
        }
        _ => curve(&Zeroizing::new(hex::decode(text.trim_start_matches("0x")).map_err(|_| wrong)?)),
    }
}

pub fn public_keys(seed: &Seed, mainnet: bool, solana_count: u32) -> Result<Value> {
    let xpub = [0x04, 0x88, 0xb2, 0x1e];
    let sol: Vec<String> = (0..solana_count.min(1000)).map(|index| address_at(seed, Kind::Solana, mainnet, index)).collect::<Result<_>>()?;
    let mut keys = json!({
        "mainnet": mainnet,
        "evmXpub": seed.account(Kind::Evm, mainnet)?.child(0)?.extended_public(xpub),
        "tronXpub": seed.account(Kind::Tron, mainnet)?.child(0)?.extended_public(xpub),
        "btcXpub": seed.account(Kind::Bitcoin, mainnet)?.extended_public(if mainnet { [0x04, 0xb2, 0x47, 0x46] } else { [0x04, 0x5f, 0x1c, 0xf6] }),
        "solAddresses": sol,
    });
    if mainnet {
        keys["monero"] = watch_keys(seed)?;
    }
    Ok(keys)
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Request {
    Evm { address: String, unsigned: String },
    Authorization { address: String, message: evm::Authorization },
    Tron { address: String, raw: String },
    Solana { address: String, message: String },
    #[serde(rename_all = "camelCase")]
    Bitcoin {
        inputs: Vec<btc::Input>,
        send_sats: String,
        change_sats: String,
        change_address: Option<String>,
        #[serde(default)]
        payouts: Vec<Payout>,
    },
}

impl Session {
    pub fn open(from: &dyn KeySource, policy: Policy) -> Result<Self> {
        if policy.from.is_empty() || policy.from.len() > 1000 {
            return Err("Choose at least one address to send from.".into());
        }
        let mut keys = Vec::with_capacity(policy.from.len() + 1);
        let mut add = |index: u32, wanted: &str, source: bool| -> Result<()> {
            let (address, secret) = derive(from, policy.kind, policy.mainnet, index)?;
            if address != wanted {
                return Err(from.stranger().into());
            }
            keys.push(Held { address, secret, source });
            Ok(())
        };
        for source in &policy.from {
            add(source.index, &source.address, true)?;
        }
        if let Some(wallet) = &policy.fee_wallet {
            add(wallet.index, &wallet.address, false)?;
        }
        Self::with(keys, policy)
    }

    /// For one address of another wallet, with its own private key.
    pub fn open_outside(key: &[u8], policy: Policy) -> Result<Self> {
        let text = std::str::from_utf8(key).map_err(|_| "The key could not be read.".to_string())?.trim();
        let (address, secret) = outside(policy.kind, policy.mainnet, text)?;
        if policy.fee_wallet.is_some() || policy.from.len() != 1 || policy.from[0].address != address {
            return Err("That private key belongs to another address.".into());
        }
        Self::with(vec![Held { address, secret, source: true }], policy)
    }

    fn with(keys: Vec<Held>, policy: Policy) -> Result<Self> {
        if policy.payouts.len() > PAYOUTS_MAX || (!policy.payouts.is_empty() && policy.fee_wallet.is_some()) {
            return Err("That list cannot be approved at once.".into());
        }
        let owed = policy.payouts.iter().map(|line| Ok((canonical(policy.kind, policy.mainnet, &line.to)?, amount(&line.amount)?))).collect::<Result<Vec<_>>>()?;
        if owed.iter().any(|(_, value)| *value == 0) {
            return Err("Every line needs an amount.".into());
        }
        Ok(Self {
            to: canonical(policy.kind, policy.mainnet, &policy.to)?,
            is_list: !owed.is_empty(),
            lines: owed.len() as u32,
            owed,
            remaining: policy.max_total.as_deref().map(amount).transpose()?,
            max_fee: amount(&policy.max_fee)?,
            funding_each: policy.fee_wallet.as_ref().map(|wallet| amount(&wallet.max_each)).transpose()?.unwrap_or(0),
            opened: Instant::now(),
            policy,
            keys,
        })
    }

    pub fn expired(&self) -> bool {
        self.opened.elapsed() > LIFETIME + PER_LINE * self.lines
    }

    fn key(&self, address: &str, source: bool) -> Result<&Held> {
        self.keys.iter().find(|held| held.source == source && held.address == address).ok_or_else(|| REFUSED.into())
    }

    fn spend(&mut self, value: u128) -> Result<()> {
        if let Some(left) = self.remaining {
            self.remaining = Some(left.checked_sub(value).ok_or(REFUSED)?);
        }
        Ok(())
    }

    /// Lets one transfer through: to the approved recipient within the total, or as a line of the list not signed before.
    fn pay(&mut self, receiver: &str, value: u128) -> Result<()> {
        if !self.is_list {
            return if receiver == self.to { self.spend(value) } else { Err(REFUSED.into()) };
        }
        let line = self.owed.iter().position(|(to, amount)| to == receiver && *amount == value).ok_or(REFUSED)?;
        self.owed.swap_remove(line);
        Ok(())
    }

    fn recoverable(held: &Held, digest: &[u8; 32]) -> Result<String> {
        let Secret::Curve(key) = &held.secret else { return Err(REFUSED.into()) };
        let (signature, recovery) = key.sign_prehash_recoverable(digest).map_err(|_| "The transaction could not be signed.".to_string())?;
        Ok(format!("{}{:02x}", hex::encode(signature.to_bytes()), recovery.to_byte()))
    }

    pub fn sign(&mut self, request: &str, now: u64) -> Result<Value> {
        if self.expired() {
            return Err("The approval has expired. Check the transfer and approve it again.".into());
        }
        let bytes = |text: &str| hex::decode(text.trim_start_matches("0x")).map_err(|_| REFUSED.to_string());
        match serde_json::from_str::<Request>(request).map_err(|_| REFUSED.to_string())? {
            Request::Evm { address, unsigned } if self.policy.kind == Kind::Evm => {
                let transaction = evm::parse(&bytes(&unsigned)?)?;
                let source = self.evm(&address, &transaction)?;
                Ok(json!({ "signature": Self::recoverable(self.key(&address, source)?, &transaction.digest)? }))
            }
            Request::Authorization { address, message } if self.policy.kind == Kind::Evm && !self.is_list => {
                let token = evm_parse(self.policy.token.as_deref().ok_or(REFUSED)?)?;
                let value = amount(&message.value)?;
                let before = amount(&message.valid_before)?;
                self.key(&address, true)?;
                if evm_parse(&message.to)? != evm_parse(&self.policy.to)? || before > u128::from(now) + AUTHORIZATION_SECONDS {
                    return Err(REFUSED.into());
                }
                let digest = evm::authorization_digest(&message, self.policy.chain_id.into(), &token, &evm_parse(&address)?, value)?;
                self.spend(value)?;
                Ok(json!({ "signature": Self::recoverable(self.key(&address, true)?, &digest)? }))
            }
            Request::Tron { address, raw } if self.policy.kind == Kind::Tron => {
                let transfer = tron::parse(&bytes(&raw)?)?;
                let source = self.tron(&address, &transfer)?;
                Ok(json!({ "signature": Self::recoverable(self.key(&address, source)?, &transfer.digest)? }))
            }
            Request::Solana { address, message } if self.policy.kind == Kind::Solana => {
                let message = bytes(&message)?;
                let source = self.solana(&address, &solana::parse(&message)?)?;
                let Secret::Edwards(key) = &self.key(&address, source)?.secret else { return Err(REFUSED.into()) };
                Ok(json!({ "signature": hex::encode(ed25519_dalek::Signer::sign(key, &message).to_bytes()) }))
            }
            Request::Bitcoin { inputs, send_sats, change_sats, change_address, payouts } if self.policy.kind == Kind::Bitcoin => self.bitcoin(&inputs, &send_sats, &change_sats, change_address, &payouts),
            _ => Err(REFUSED.into()),
        }
    }

    fn evm(&mut self, address: &str, transaction: &evm::Transaction) -> Result<bool> {
        if transaction.chain_id != u128::from(self.policy.chain_id) || transaction.max_fee > self.max_fee {
            return Err(REFUSED.into());
        }
        let to = evm_parse(&self.policy.to)?;
        let token = self.policy.token.as_deref().map(evm_parse).transpose()?;
        if self.key(address, true).is_ok() {
            let sent = match token {
                None if transaction.data.is_empty() => Some((transaction.to, transaction.value)),
                Some(token) if transaction.to == token && transaction.value == 0 => evm::token_transfer(&transaction.data)?,
                _ => None,
            };
            if sent.is_some_and(|(receiver, value)| self.pay(&evm_text(&receiver), value).is_ok()) {
                return Ok(true);
            }
        }
        self.key(address, false)?;
        let sources = self.policy.from.iter().map(|source| evm_parse(&source.address)).collect::<Result<Vec<_>>>()?;
        let funding = transaction.data.is_empty() && sources.contains(&transaction.to) && transaction.value <= self.funding_each;
        let relayed = token == Some(transaction.to) && transaction.value == 0 && evm::relayed_transfer(&transaction.data)?.is_some_and(|(from, receiver, _)| sources.contains(&from) && receiver == to);
        if funding || relayed { Ok(false) } else { Err(REFUSED.into()) }
    }

    fn tron(&mut self, address: &str, transfer: &tron::Transfer) -> Result<bool> {
        if tron_text(&transfer.owner) != address || transfer.fee_limit > self.max_fee {
            return Err(REFUSED.into());
        }
        let token = self.policy.token.as_deref().map(tron_parse).transpose()?;
        if self.key(address, true).is_ok() && transfer.token == token && self.pay(&tron_text(&transfer.to), transfer.amount).is_ok() {
            return Ok(true);
        }
        self.key(address, false)?;
        let receiver = tron_text(&transfer.to);
        let funding = transfer.token.is_none() && transfer.amount <= self.funding_each && self.policy.from.iter().any(|source| source.address == receiver);
        if funding { Ok(false) } else { Err(REFUSED.into()) }
    }

    fn solana(&mut self, address: &str, transfer: &solana::Transfer) -> Result<bool> {
        let signer = solana_parse(address)?;
        let mint = self.policy.token.as_deref().map(solana_parse).transpose()?;
        let owner = bs58::encode(transfer.owner).into_string();
        let payer = bs58::encode(transfer.payer).into_string();
        self.key(&owner, true)?;
        let receiver = bs58::encode(transfer.to).into_string();
        if transfer.mint != mint || (!self.is_list && receiver != self.to) || (payer != owner && self.key(&payer, false).is_err()) {
            return Err(REFUSED.into());
        }
        if signer == transfer.owner {
            self.pay(&receiver, transfer.amount)?;
            return Ok(true);
        }
        if signer == transfer.payer { Ok(false) } else { Err(REFUSED.into()) }
    }

    fn bitcoin(&mut self, inputs: &[btc::Input], send: &str, change: &str, change_address: Option<String>, payouts: &[Payout]) -> Result<Value> {
        let small = |text: &str| amount(text).and_then(|value| u64::try_from(value).map_err(|_| REFUSED.to_string()));
        let (send, change) = (small(send)?, small(change)?);
        let mut total = 0u64;
        let mut spends = Vec::with_capacity(inputs.len());
        for input in inputs {
            let value = small(&input.value)?;
            total = total.checked_add(value).ok_or(REFUSED)?;
            let Secret::Curve(key) = &self.key(&input.address, true)?.secret else { return Err(REFUSED.into()) };
            spends.push(btc::Spend { input, value, key });
        }
        let fee = total.checked_sub(send).and_then(|left| left.checked_sub(change)).ok_or(REFUSED)?;
        if send == 0 || u128::from(fee) > self.max_fee || fee > send || self.remaining.is_some_and(|left| u128::from(send) > left) {
            return Err(REFUSED.into());
        }
        let mut outputs = if self.is_list {
            payouts.iter().map(|line| Ok(btc::Output { address: line.to.clone(), value: small(&line.amount)? })).collect::<Result<Vec<_>>>()?
        } else {
            vec![btc::Output { address: self.policy.to.clone(), value: send }]
        };
        if outputs.iter().map(|output| u128::from(output.value)).sum::<u128>() != u128::from(send) {
            return Err(REFUSED.into());
        }
        if change > 0 {
            let address = change_address.ok_or(REFUSED)?;
            self.key(&address, true)?;
            outputs.push(btc::Output { address, value: change });
        }
        let signed = btc::sign(&spends, &outputs, self.policy.mainnet)?;
        drop(spends);
        for output in outputs.iter().take(if self.is_list { payouts.len() } else { 1 }) {
            self.pay(&canonical(Kind::Bitcoin, self.policy.mainnet, &output.address)?, output.value.into())?;
        }
        Ok(json!({ "hex": signed.hex, "txid": signed.txid, "vsize": signed.vsize }))
    }
}

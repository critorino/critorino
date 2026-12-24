use k256::ecdsa::SigningKey;
use k256::ecdsa::signature::hazmat::PrehashSigner;
use serde::Deserialize;

use crate::hd::{Result, hash160, sha256};

const BAD: &str = "The Bitcoin transaction is not the one that was asked for. Nothing was signed.";

#[derive(Deserialize)]
pub struct Input {
    pub txid: String,
    pub vout: u32,
    pub value: String,
    pub address: String,
}

pub struct Spend<'a> {
    pub input: &'a Input,
    pub value: u64,
    pub key: &'a SigningKey,
}

pub struct Output {
    pub address: String,
    pub value: u64,
}

pub struct Signed {
    pub hex: String,
    pub txid: String,
    pub vsize: usize,
}

fn double(bytes: &[u8]) -> [u8; 32] {
    sha256(&sha256(bytes))
}

fn size(out: &mut Vec<u8>, count: usize) {
    match count {
        0..=0xfc => out.push(count as u8),
        0xfd..=0xffff => {
            out.push(0xfd);
            out.extend_from_slice(&(count as u16).to_le_bytes());
        }
        _ => {
            out.push(0xfe);
            out.extend_from_slice(&(count as u32).to_le_bytes());
        }
    }
}

pub fn script_for(address: &str, mainnet: bool) -> Result<Vec<u8>> {
    let bad = || format!("{address} is not a valid Bitcoin address for this network.");
    if let Ok((hrp, version, program)) = bech32::segwit::decode(address) {
        if hrp.to_lowercase() != if mainnet { "bc" } else { "tb" } {
            return Err(bad());
        }
        let version = version.to_u8();
        let mut script = vec![if version == 0 { 0 } else { 0x50 + version }, program.len() as u8];
        script.extend_from_slice(&program);
        return Ok(script);
    }
    let bytes = bs58::decode(address).with_check(None).into_vec().map_err(|_| bad())?;
    let (pubkey, script) = if mainnet { (0x00, 0x05) } else { (0x6f, 0xc4) };
    match bytes.split_first() {
        Some((version, hash)) if hash.len() == 20 && *version == pubkey => Ok([&[0x76, 0xa9, 0x14], hash, &[0x88, 0xac]].concat()),
        Some((version, hash)) if hash.len() == 20 && *version == script => Ok([&[0xa9, 0x14], hash, &[0x87]].concat()),
        _ => Err(bad()),
    }
}

fn outpoint(input: &Input) -> Result<[u8; 36]> {
    let mut id: [u8; 32] = hex::decode(&input.txid).ok().and_then(|bytes| bytes.try_into().ok()).ok_or(BAD)?;
    id.reverse();
    let mut out = [0u8; 36];
    out[..32].copy_from_slice(&id);
    out[32..].copy_from_slice(&input.vout.to_le_bytes());
    Ok(out)
}

const SEQUENCE: [u8; 4] = [0xff; 4];

pub fn digests(spends: &[(&Input, u64, [u8; 33])], outputs: &[Output], mainnet: bool) -> Result<Vec<[u8; 32]>> {
    let mut points = Vec::new();
    for (input, _, _) in spends {
        points.extend_from_slice(&outpoint(input)?);
    }
    let sequences = SEQUENCE.repeat(spends.len());
    let paid = serialize_outputs(outputs, mainnet)?;
    let (points_hash, sequence_hash, outputs_hash) = (double(&points), double(&sequences), double(&paid));
    spends
        .iter()
        .map(|(input, value, public)| {
            let hash = hash160(public);
            let mut pre = Vec::with_capacity(182);
            pre.extend_from_slice(&2u32.to_le_bytes());
            pre.extend_from_slice(&points_hash);
            pre.extend_from_slice(&sequence_hash);
            pre.extend_from_slice(&outpoint(input)?);
            pre.extend_from_slice(&[0x19, 0x76, 0xa9, 0x14]);
            pre.extend_from_slice(&hash);
            pre.extend_from_slice(&[0x88, 0xac]);
            pre.extend_from_slice(&value.to_le_bytes());
            pre.extend_from_slice(&SEQUENCE);
            pre.extend_from_slice(&outputs_hash);
            pre.extend_from_slice(&0u32.to_le_bytes());
            pre.extend_from_slice(&1u32.to_le_bytes());
            Ok(double(&pre))
        })
        .collect()
}

fn serialize_outputs(outputs: &[Output], mainnet: bool) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    for output in outputs {
        let script = script_for(&output.address, mainnet)?;
        out.extend_from_slice(&output.value.to_le_bytes());
        size(&mut out, script.len());
        out.extend_from_slice(&script);
    }
    Ok(out)
}

pub fn sign(spends: &[Spend<'_>], outputs: &[Output], mainnet: bool) -> Result<Signed> {
    let described: Vec<_> = spends.iter().map(|spend| (spend.input, spend.value, public(spend.key))).collect();
    let hashes = digests(&described, outputs, mainnet)?;
    let mut body = Vec::new();
    size(&mut body, spends.len());
    for spend in spends {
        body.extend_from_slice(&outpoint(spend.input)?);
        body.push(0);
        body.extend_from_slice(&SEQUENCE);
    }
    size(&mut body, outputs.len());
    body.extend_from_slice(&serialize_outputs(outputs, mainnet)?);
    let mut witness = Vec::new();
    for (spend, hash) in spends.iter().zip(&hashes) {
        let signature: k256::ecdsa::Signature = spend.key.sign_prehash(hash).map_err(|_| BAD.to_string())?;
        let signature = signature.normalize_s().unwrap_or(signature).to_der();
        witness.push(2);
        size(&mut witness, signature.as_bytes().len() + 1);
        witness.extend_from_slice(signature.as_bytes());
        witness.push(1);
        witness.push(33);
        witness.extend_from_slice(&public(spend.key));
    }
    let (version, lock) = (2u32.to_le_bytes(), 0u32.to_le_bytes());
    let bare = [version.as_slice(), &body, &lock].concat();
    let full = [version.as_slice(), &[0, 1], &body, &witness, &lock].concat();
    let mut id = double(&bare);
    id.reverse();
    Ok(Signed { hex: hex::encode(&full), txid: hex::encode(id), vsize: (bare.len() * 3 + full.len()).div_ceil(4) })
}

fn public(key: &SigningKey) -> [u8; 33] {
    key.verifying_key().to_encoded_point(true).as_bytes().try_into().expect("33 bytes")
}

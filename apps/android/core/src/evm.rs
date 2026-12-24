use crate::hd::{Result, evm_parse, keccak};

enum Item<'a> {
    Bytes(&'a [u8]),
    List(Vec<Item<'a>>),
}

const MALFORMED: &str = "The transaction could not be read. Nothing was signed.";

fn item(input: &[u8]) -> Result<(Item<'_>, &[u8])> {
    let bad = || MALFORMED.to_string();
    let (&first, rest) = input.split_first().ok_or_else(bad)?;
    let long = |rest: &'_ [u8], size: usize| -> Result<usize> {
        let digits = rest.get(..size).ok_or_else(bad)?;
        if size > 4 { Err(bad()) } else { Ok(digits.iter().fold(0, |total, byte| (total << 8) | usize::from(*byte))) }
    };
    let (is_list, skip, length) = match first {
        0..=0x7f => return Ok((Item::Bytes(&input[..1]), rest)),
        0x80..=0xb7 => (false, 0, usize::from(first - 0x80)),
        0xb8..=0xbf => (false, usize::from(first - 0xb7), long(rest, usize::from(first - 0xb7))?),
        0xc0..=0xf7 => (true, 0, usize::from(first - 0xc0)),
        0xf8..=0xff => (true, usize::from(first - 0xf7), long(rest, usize::from(first - 0xf7))?),
    };
    let end = skip.checked_add(length).ok_or_else(bad)?;
    let body = rest.get(skip..end).ok_or_else(bad)?;
    let after = &rest[end..];
    if !is_list {
        return Ok((Item::Bytes(body), after));
    }
    let mut items = Vec::new();
    let mut left = body;
    while !left.is_empty() {
        let (next, remaining) = item(left)?;
        items.push(next);
        left = remaining;
    }
    Ok((Item::List(items), after))
}

pub fn number(bytes: &[u8]) -> Result<u128> {
    let start = bytes.iter().position(|byte| *byte != 0).unwrap_or(bytes.len());
    let digits = &bytes[start..];
    if digits.len() > 16 { Err("An amount in the transaction is too large. Nothing was signed.".into()) } else { Ok(digits.iter().fold(0, |total, byte| (total << 8) | u128::from(*byte))) }
}

pub struct Transaction {
    pub chain_id: u128,
    pub max_fee: u128,
    pub to: [u8; 20],
    pub value: u128,
    pub data: Vec<u8>,
    pub digest: [u8; 32],
}

pub fn parse(unsigned: &[u8]) -> Result<Transaction> {
    let bad = || MALFORMED.to_string();
    let (typed, body) = match unsigned.first() {
        Some(2) => (true, &unsigned[1..]),
        Some(0xc0..=0xff) => (false, unsigned),
        _ => return Err(bad()),
    };
    let (Item::List(fields), rest) = item(body)? else { return Err(bad()) };
    if !rest.is_empty() || fields.len() != 9 {
        return Err(bad());
    }
    let bytes = |position: usize| -> Result<&[u8]> { if let Item::Bytes(value) = &fields[position] { Ok(value) } else { Err(bad()) } };
    let (chain, price, gas, to) = if typed { (0, 3, 4, 5) } else { (6, 1, 2, 3) };
    if typed {
        if !matches!(&fields[8], Item::List(list) if list.is_empty()) {
            return Err(bad());
        }
    } else if !bytes(7)?.is_empty() || !bytes(8)?.is_empty() {
        return Err(bad());
    }
    Ok(Transaction {
        chain_id: number(bytes(chain)?)?,
        max_fee: number(bytes(price)?)?.checked_mul(number(bytes(gas)?)?).ok_or_else(bad)?,
        to: bytes(to)?.try_into().map_err(|_| bad())?,
        value: number(bytes(to + 1)?)?,
        data: bytes(to + 2)?.to_vec(),
        digest: keccak(&[unsigned]),
    })
}

fn word_address(word: &[u8]) -> Result<[u8; 20]> {
    if word[..12].iter().any(|byte| *byte != 0) { Err(MALFORMED.into()) } else { Ok(word[12..].try_into().expect("20 bytes")) }
}

pub fn token_transfer(data: &[u8]) -> Result<Option<([u8; 20], u128)>> {
    if data.len() != 68 || data[..4] != [0xa9, 0x05, 0x9c, 0xbb] {
        return Ok(None);
    }
    Ok(Some((word_address(&data[4..36])?, number(&data[36..68])?)))
}

pub fn relayed_transfer(data: &[u8]) -> Result<Option<([u8; 20], [u8; 20], u128)>> {
    if data.len() != 4 + 9 * 32 || data[..4] != [0xe3, 0xee, 0x16, 0x0e] {
        return Ok(None);
    }
    Ok(Some((word_address(&data[4..36])?, word_address(&data[36..68])?, number(&data[68..100])?)))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Authorization {
    pub name: String,
    pub version: String,
    pub to: String,
    pub value: String,
    pub valid_before: String,
    pub nonce: String,
}

fn word(value: u128) -> [u8; 32] {
    let mut out = [0u8; 32];
    out[16..].copy_from_slice(&value.to_be_bytes());
    out
}

fn padded(address: &[u8; 20]) -> [u8; 32] {
    let mut out = [0u8; 32];
    out[12..].copy_from_slice(address);
    out
}

pub fn authorization_digest(request: &Authorization, chain_id: u128, token: &[u8; 20], from: &[u8; 20], value: u128) -> Result<[u8; 32]> {
    let domain = keccak(&[
        &keccak(&[b"EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"]),
        &keccak(&[request.name.as_bytes()]),
        &keccak(&[request.version.as_bytes()]),
        &word(chain_id),
        &padded(token),
    ]);
    let before: u128 = request.valid_before.parse().map_err(|_| MALFORMED.to_string())?;
    let nonce: [u8; 32] = request.nonce.strip_prefix("0x").and_then(|rest| hex::decode(rest).ok()).and_then(|bytes| bytes.try_into().ok()).ok_or(MALFORMED)?;
    let message = keccak(&[
        &keccak(&[b"TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"]),
        &padded(from),
        &padded(&evm_parse(&request.to)?),
        &word(value),
        &word(0),
        &word(before),
        &nonce,
    ]);
    Ok(keccak(&[&[0x19, 0x01], &domain, &message]))
}

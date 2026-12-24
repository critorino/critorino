use crate::hd::{Result, sha256};

const BAD: &str = "The TRON transaction is not the one that was asked for. Nothing was signed.";

pub struct Transfer {
    pub owner: [u8; 20],
    pub to: [u8; 20],
    pub amount: u128,
    pub token: Option<[u8; 20]>,
    pub fee_limit: u128,
    pub digest: [u8; 32],
}

enum Value<'a> {
    Number(u64),
    Bytes(&'a [u8]),
}

fn varint(input: &mut &[u8]) -> Result<u64> {
    let mut total = 0u64;
    for shift in (0..64).step_by(7) {
        let (&byte, rest) = input.split_first().ok_or(BAD)?;
        *input = rest;
        total |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Ok(total);
        }
    }
    Err(BAD.into())
}

fn fields(mut input: &[u8]) -> Result<Vec<(u64, Value<'_>)>> {
    let mut out = Vec::new();
    while !input.is_empty() {
        let tag = varint(&mut input)?;
        let value = match tag & 7 {
            0 => Value::Number(varint(&mut input)?),
            2 => {
                let length = usize::try_from(varint(&mut input)?).map_err(|_| BAD.to_string())?;
                let body = input.get(..length).ok_or(BAD)?;
                input = &input[length..];
                Value::Bytes(body)
            }
            _ => return Err(BAD.into()),
        };
        out.push((tag >> 3, value));
    }
    Ok(out)
}

fn single<'a, 'b>(list: &'b [(u64, Value<'a>)], number: u64) -> Result<Option<&'b Value<'a>>> {
    let mut found = list.iter().filter(|(field, _)| *field == number).map(|(_, value)| value);
    let first = found.next();
    if found.next().is_some() { Err(BAD.into()) } else { Ok(first) }
}

fn bytes<'a>(list: &[(u64, Value<'a>)], number: u64) -> Result<&'a [u8]> {
    match single(list, number)? {
        Some(Value::Bytes(value)) => Ok(value),
        _ => Err(BAD.into()),
    }
}

fn integer(list: &[(u64, Value<'_>)], number: u64) -> Result<u64> {
    match single(list, number)? {
        None => Ok(0),
        Some(Value::Number(value)) => Ok(*value),
        _ => Err(BAD.into()),
    }
}

fn address(value: &[u8]) -> Result<[u8; 20]> {
    if value.len() == 21 && value[0] == 0x41 { Ok(value[1..].try_into().expect("20 bytes")) } else { Err(BAD.into()) }
}

pub fn parse(raw: &[u8]) -> Result<Transfer> {
    let top = fields(raw)?;
    let contract = fields(bytes(&top, 11)?)?;
    let any = fields(bytes(&contract, 2)?)?;
    let body = fields(bytes(&any, 2)?)?;
    let kind = integer(&contract, 1)?;
    let url = bytes(&any, 1)?;
    let owner = address(bytes(&body, 1)?)?;
    let digest = sha256(raw);
    let fee_limit = u128::from(integer(&top, 18)?);
    if kind == 1 && url == b"type.googleapis.com/protocol.TransferContract" {
        return Ok(Transfer { owner, to: address(bytes(&body, 2)?)?, amount: u128::from(integer(&body, 3)?), token: None, fee_limit, digest });
    }
    if kind != 31 || url != b"type.googleapis.com/protocol.TriggerSmartContract" {
        return Err(BAD.into());
    }
    if integer(&body, 3)? != 0 || integer(&body, 5)? != 0 || integer(&body, 6)? != 0 {
        return Err(BAD.into());
    }
    let data = bytes(&body, 4)?;
    let (to, amount) = crate::evm::token_transfer(data)?.ok_or(BAD)?;
    Ok(Transfer { owner, to, amount, token: Some(address(bytes(&body, 2)?)?), fee_limit, digest })
}

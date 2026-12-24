use curve25519_dalek::edwards::CompressedEdwardsY;
use sha2::{Digest, Sha256};

use crate::hd::{Result, solana_parse};

const BAD: &str = "The Solana transaction is not the one that was asked for. Nothing was signed.";
const SYSTEM: [u8; 32] = [0; 32];
const TOKEN: &str = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ASSOCIATED: &str = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

pub struct Transfer {
    pub payer: [u8; 32],
    pub owner: [u8; 32],
    pub to: [u8; 32],
    pub amount: u128,
    pub mint: Option<[u8; 32]>,
    pub decimals: u8,
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, count: usize) -> Result<&'a [u8]> {
        let (head, rest) = self.0.split_at_checked(count).ok_or(BAD)?;
        self.0 = rest;
        Ok(head)
    }
    fn byte(&mut self) -> Result<u8> {
        Ok(self.take(1)?[0])
    }
    fn length(&mut self) -> Result<usize> {
        let mut total = 0usize;
        for shift in [0, 7, 14] {
            let byte = self.byte()?;
            total |= usize::from(byte & 0x7f) << shift;
            if byte & 0x80 == 0 {
                return Ok(total);
            }
        }
        Err(BAD.into())
    }
}

struct Instruction<'a> {
    program: [u8; 32],
    accounts: Vec<[u8; 32]>,
    data: &'a [u8],
}

pub fn token_account(owner: &[u8; 32], mint: &[u8; 32], program: &[u8; 32]) -> Result<[u8; 32]> {
    let associated = solana_parse(ASSOCIATED)?;
    for bump in (0..=255u8).rev() {
        let mut hash = Sha256::new();
        for part in [owner.as_slice(), program, mint, &[bump], &associated, b"ProgramDerivedAddress"] {
            hash.update(part);
        }
        let candidate: [u8; 32] = hash.finalize().into();
        if CompressedEdwardsY(candidate).decompress().is_none() {
            return Ok(candidate);
        }
    }
    Err(BAD.into())
}

pub fn parse(message: &[u8]) -> Result<Transfer> {
    let mut reader = Reader(message);
    let header = reader.take(3)?;
    if header[0] == 0 || header[0] & 0x80 != 0 {
        return Err(BAD.into());
    }
    let count = reader.length()?;
    let mut keys = Vec::with_capacity(count.min(64));
    for _ in 0..count {
        keys.push(<[u8; 32]>::try_from(reader.take(32)?).expect("32 bytes"));
    }
    reader.take(32)?;
    let total = reader.length()?;
    let key = |position: u8| -> Result<[u8; 32]> { keys.get(usize::from(position)).copied().ok_or_else(|| BAD.to_string()) };
    let mut list = Vec::new();
    for _ in 0..total.min(3) {
        let program = key(reader.byte()?)?;
        let size = reader.length()?;
        let accounts = reader.take(size)?.iter().map(|position| key(*position)).collect::<Result<Vec<_>>>()?;
        let size = reader.length()?;
        list.push(Instruction { program, accounts, data: reader.take(size)? });
    }
    if !reader.0.is_empty() {
        return Err(BAD.into());
    }
    let payer = key(0)?;
    match list.as_slice() {
        [only] => {
            if only.program != SYSTEM || only.accounts.len() != 2 || only.data.len() != 12 || only.data[..4] != [2, 0, 0, 0] {
                return Err(BAD.into());
            }
            let amount = u64::from_le_bytes(only.data[4..].try_into().expect("8 bytes"));
            Ok(Transfer { payer, owner: only.accounts[0], to: only.accounts[1], amount: amount.into(), mint: None, decimals: 9 })
        }
        [create, transfer] => {
            let program = transfer.program;
            if program != solana_parse(TOKEN)? && program != solana_parse(TOKEN_2022)? {
                return Err(BAD.into());
            }
            if create.program != solana_parse(ASSOCIATED)? || create.data != [1] || create.accounts.len() != 6 || transfer.accounts.len() != 4 || transfer.data.len() != 10 || transfer.data[0] != 12 {
                return Err(BAD.into());
            }
            let (to, mint) = (create.accounts[2], create.accounts[3]);
            let destination = token_account(&to, &mint, &program)?;
            let expected = [payer, destination, to, mint, SYSTEM, program];
            if create.accounts != expected || transfer.accounts[1] != mint || transfer.accounts[2] != destination {
                return Err(BAD.into());
            }
            let amount = u64::from_le_bytes(transfer.data[1..9].try_into().expect("8 bytes"));
            Ok(Transfer { payer, owner: transfer.accounts[3], to, amount: amount.into(), mint: Some(mint), decimals: transfer.data[9] })
        }
        _ => Err(BAD.into()),
    }
}

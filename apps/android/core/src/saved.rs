//! Spending keys a person chose to keep on their device. Never the recovery phrase: one key per network family, taken
//! below a hardened step, so a stolen copy reaches neither the words nor the other families.

use serde::Deserialize;
use zeroize::Zeroizing;

use crate::hd::{Branch, KeySource, Node, Result, Seed};
use crate::session::{Kind, account_path, address_at};

const MARK: &[u8; 4] = b"CKS1";
const ENTRY: usize = 1 + 64;

pub struct Saved {
    mainnet: bool,
    families: Vec<(Kind, Branch)>,
}

/// What to save, with the first address the console watches in each family, so a wrong phrase is caught here.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Wanted {
    pub mainnet: bool,
    pub families: Vec<Family>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Family {
    pub kind: Kind,
    pub first: String,
}

const fn number(kind: Kind) -> u8 {
    match kind {
        Kind::Evm => 1,
        Kind::Tron => 2,
        Kind::Bitcoin => 3,
        Kind::Solana => 4,
    }
}

impl Saved {
    /// The bytes to encrypt and keep.
    pub fn take(seed: &Seed, wanted: &Wanted) -> Result<Zeroizing<Vec<u8>>> {
        if wanted.families.is_empty() || wanted.families.len() > 4 {
            return Err("Choose at least one network to save a key for.".into());
        }
        let mut out = Zeroizing::new(Vec::with_capacity(5 + 4 * ENTRY));
        out.extend_from_slice(MARK);
        out.push(u8::from(wanted.mainnet));
        for family in &wanted.families {
            if address_at(seed, family.kind, wanted.mainnet, 0)? != family.first {
                return Err("This recovery phrase does not belong to the watched wallet. Nothing was saved.".into());
            }
            let branch = if family.kind == Kind::Solana { seed.solana_branch() } else { seed.node(&account_path(family.kind, wanted.mainnet))?.branch() };
            out.push(number(family.kind));
            out.extend_from_slice(branch.as_ref());
        }
        Ok(out)
    }

    pub fn read(bytes: &[u8]) -> Result<Self> {
        let damaged = || "The saved key could not be read. Delete it and save it again.".to_string();
        let rest = bytes.strip_prefix(MARK).ok_or_else(damaged)?;
        let (mainnet, entries) = rest.split_first().ok_or_else(damaged)?;
        if *mainnet > 1 || entries.is_empty() || entries.len() % ENTRY != 0 {
            return Err(damaged());
        }
        let families = entries
            .chunks_exact(ENTRY)
            .map(|entry| {
                let kind = [Kind::Evm, Kind::Tron, Kind::Bitcoin, Kind::Solana].into_iter().find(|kind| number(*kind) == entry[0]).ok_or_else(damaged)?;
                let mut branch = Zeroizing::new([0u8; 64]);
                branch.copy_from_slice(&entry[1..]);
                Ok((kind, branch))
            })
            .collect::<Result<_>>()?;
        Ok(Self { mainnet: *mainnet == 1, families })
    }

    fn branch(&self, kind: Kind, mainnet: bool) -> Result<&Branch> {
        let found = self.families.iter().find(|(family, _)| *family == kind && self.mainnet == mainnet);
        found.map(|(_, branch)| branch).ok_or_else(|| "No key is saved for this network. Use the recovery phrase.".to_string())
    }
}

impl KeySource for Saved {
    fn account(&self, kind: Kind, mainnet: bool) -> Result<Node> {
        Node::from_branch(self.branch(kind, mainnet)?)
    }

    fn solana(&self, mainnet: bool, index: u32) -> Result<ed25519_dalek::SigningKey> {
        Ok(crate::hd::solana_below(self.branch(Kind::Solana, mainnet)?, index))
    }

    fn stranger(&self) -> &'static str {
        "The saved key does not belong to the watched wallet. Nothing was signed."
    }
}

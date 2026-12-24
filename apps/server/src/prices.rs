use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use crate::files::Files;
use crate::orders::now_ms;

const FEED: &str = "https://api.coingecko.com/api/v3/simple/price";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Registry {
    price_ids: BTreeMap<String, String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub rates: BTreeMap<String, f64>,
    pub source: &'static str,
    pub updated_at: u64,
    pub error: Option<String>,
}

pub struct Prices {
    ids: BTreeMap<String, String>,
    ttl_ms: u64,
    client: reqwest::Client,
    cache: Mutex<Option<(Snapshot, u64)>>,
}

impl Prices {
    pub fn new(client: reqwest::Client, pages: &Files, ttl_ms: u64) -> Result<Self, String> {
        let ids = match pages.read("registry.json") {
            Some(bytes) => serde_json::from_slice::<Registry>(&bytes).map_err(|error| format!("registry.json is unreadable: {error}"))?.price_ids,
            None => BTreeMap::new(),
        };
        Ok(Self { ids, ttl_ms, client, cache: Mutex::new(None) })
    }

    async fn fetch(&self) -> Result<BTreeMap<String, f64>, String> {
        if self.ids.is_empty() {
            return Err("The pages have not been built, so the price list is unknown. Run npm run build:web.".into());
        }
        let mut unique: Vec<&str> = self.ids.values().map(String::as_str).collect();
        unique.sort_unstable();
        unique.dedup();
        let response = self
            .client
            .get(FEED)
            .query(&[("ids", unique.join(",")), ("vs_currencies", "usd".into())])
            .send()
            .await
            .map_err(|error| format!("The price feed could not be reached: {error}"))?;
        if !response.status().is_success() {
            return Err(format!("CoinGecko responded {}", response.status().as_u16()));
        }
        let body: BTreeMap<String, BTreeMap<String, f64>> = response.json().await.map_err(|_| "The price feed answered with something unreadable.".to_string())?;
        let rates: BTreeMap<String, f64> = self
            .ids
            .iter()
            .filter_map(|(asset, id)| body.get(id)?.get("usd").filter(|usd| usd.is_finite() && **usd > 0.0).map(|usd| (asset.clone(), *usd)))
            .collect();
        if rates.is_empty() { Err("No usable prices returned.".into()) } else { Ok(rates) }
    }

    pub async fn snapshot(&self) -> Snapshot {
        let mut cache = self.cache.lock().await;
        let now = now_ms();
        if let Some((snapshot, _)) = cache.as_ref().filter(|(_, attempted)| now.saturating_sub(*attempted) < self.ttl_ms) {
            return snapshot.clone();
        }
        let snapshot = match self.fetch().await {
            Ok(rates) => Snapshot { rates, source: "coingecko", updated_at: now, error: None },
            Err(error) => match cache.as_ref() {
                Some((previous, _)) => Snapshot { error: Some(error), ..previous.clone() },
                None => Snapshot {
                    rates: BTreeMap::from([("USDC".into(), 1.0), ("USDT".into(), 1.0)]),
                    source: "fallback",
                    updated_at: now,
                    error: Some(error),
                },
            },
        };
        *cache = Some((snapshot.clone(), now));
        snapshot
    }
}

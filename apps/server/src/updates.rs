use serde::{Deserialize, Serialize};

/// What the site says about the newest version. Nothing else in its answer is kept.
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Latest {
    version: String,
    safe_from: String,
}

/// The page decides when to ask: once a day, and never if the person turned it off.
pub async fn latest(client: &reqwest::Client, site: &str) -> Option<Latest> {
    let answer = client.get(format!("{site}/downloads.json")).send().await.ok()?;
    answer.error_for_status().ok()?.json().await.ok()
}

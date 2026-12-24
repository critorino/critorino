//! What the public site answers to assistants: any page as Markdown, and a search of its own.
//! The build ranks the words (packages/core/src/site-search.ts), so this only adds up numbers.

use std::collections::HashMap;

use serde::Deserialize;

use crate::files::Files;

const MOST_RESULTS: usize = 8;
const LONGEST_QUERY: usize = 200;
const COMMON: &str = " a an and are as at be by can do does for from how i in is it my of on or that the this to what when which who with you your al como con cual de del el en es la las los mi para por que se si sin su un una y ";

#[derive(Deserialize)]
struct Entry {
    url: String,
    title: String,
    heading: String,
    text: String,
    full: String,
}

#[derive(Deserialize)]
struct Index {
    entries: Vec<Entry>,
    words: HashMap<String, Vec<(usize, u64)>>,
}

#[derive(Deserialize)]
struct Site {
    link: String,
    markdown: HashMap<String, String>,
}

pub struct Agents {
    site: Site,
    index: Index,
}

impl Agents {
    pub fn read(pages: &Files) -> Option<Self> {
        let site = serde_json::from_slice(&pages.read("agents.json")?).ok()?;
        let index = serde_json::from_slice(&pages.read("search.json")?).ok()?;
        Some(Self { site, index })
    }

    /// The Link header of the home page, which says where everything for machines is.
    pub fn link(&self) -> &str {
        &self.site.link
    }

    pub fn markdown(&self, path: &str) -> Option<&str> {
        self.site.markdown.get(path).map(String::as_str)
    }

    pub fn search(&self, query: &str) -> String {
        let asked: String = query.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(LONGEST_QUERY).collect();
        let asked = asked.trim_end();
        let mut words = words_of(asked);
        words.sort();
        words.dedup();
        let mut scores: HashMap<usize, u64> = HashMap::new();
        for (entry, weight) in words.iter().filter_map(|word| self.index.words.get(word)).flatten() {
            *scores.entry(*entry).or_default() += weight;
        }
        let mut best: Vec<(usize, u64)> = scores.into_iter().collect();
        best.sort_by(|(a, x), (b, y)| y.cmp(x).then(a.cmp(b)));
        let found: Vec<String> = best.iter().take(MOST_RESULTS).filter_map(|(number, score)| {
            let Entry { url, title, heading, text, full } = self.index.entries.get(*number)?;
            let heading = if heading.is_empty() { String::new() } else { format!(": {heading}") };
            Some(format!("## {url} (score: {}.{:02})\n\n**{title}{heading}**\n\n{text}\n\nWhole page: {full}\n", score / 100, score % 100))
        }).collect();
        if found.is_empty() {
            return format!("# Search results for: {asked}\n\nNothing matches. Every page is listed in /llms.txt.\n");
        }
        format!("# Search results for: {asked}\n\n{}", found.join("\n"))
    }
}

fn plain(letter: char) -> char {
    match letter {
        'á' | 'à' | 'ä' | 'â' | 'ã' | 'å' => 'a',
        'é' | 'è' | 'ë' | 'ê' => 'e',
        'í' | 'ì' | 'ï' | 'î' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' | 'õ' => 'o',
        'ú' | 'ù' | 'ü' | 'û' => 'u',
        'ñ' => 'n',
        'ç' => 'c',
        other => other,
    }
}

fn words_of(text: &str) -> Vec<String> {
    text.to_lowercase().chars().map(plain).collect::<String>()
        .split(|letter: char| !letter.is_ascii_lowercase() && !letter.is_ascii_digit())
        .filter(|word| word.len() > 1 && !COMMON.contains(&format!(" {word} ")))
        .map(|word| if word.len() > 3 { word.strip_suffix('s').unwrap_or(word) } else { word }.to_owned())
        .collect()
}

/// The value of `q` in a query string.
pub fn asked_for(query: Option<&str>) -> Option<String> {
    let raw = query?.split('&').find_map(|pair| pair.strip_prefix("q="))?.as_bytes();
    let mut bytes = Vec::with_capacity(raw.len());
    let mut at = 0;
    while at < raw.len() {
        let coded = (raw[at] == b'%').then(|| raw.get(at + 1..at + 3)).flatten().and_then(|pair| std::str::from_utf8(pair).ok()).and_then(|pair| u8::from_str_radix(pair, 16).ok());
        match coded {
            Some(byte) => {
                bytes.push(byte);
                at += 3;
            }
            None => {
                bytes.push(if raw[at] == b'+' { b' ' } else { raw[at] });
                at += 1;
            }
        }
    }
    let text = String::from_utf8_lossy(&bytes).trim().to_owned();
    (!text.is_empty()).then_some(text)
}

/// True when the client prefers Markdown over HTML, as coding assistants say in their Accept header.
pub fn wants_markdown(accept: Option<&str>) -> bool {
    let accept = accept.unwrap_or_default().to_lowercase();
    let weight = |kind: &str| accept.split(',').filter_map(|part| {
        let mut pieces = part.split(';').map(str::trim);
        if pieces.next() != Some(kind) {
            return None;
        }
        Some(pieces.find_map(|rule| rule.strip_prefix("q=")).map_or(1.0, |q| q.parse::<f32>().unwrap_or(0.0)))
    }).fold(0.0, f32::max);
    let markdown = weight("text/markdown");
    markdown > 0.0 && markdown >= weight("text/html")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_are_the_ones_the_build_indexes() {
        assert_eq!(words_of("¿Cuáles son las comisiones de una tarjeta?"), ["cuale", "son", "comisione", "tarjeta"]);
        assert_eq!(words_of("How do I get USDC on my site's page"), ["get", "usdc", "site", "page"]);
    }

    #[test]
    fn a_question_is_read_from_the_address() {
        assert_eq!(asked_for(Some("x=1&q=card+fees%3F%20%C3%B1")).as_deref(), Some("card fees? ñ"));
        assert_eq!(asked_for(Some("q=100%")).as_deref(), Some("100%"));
        assert_eq!(asked_for(Some("q=%20")), None);
        assert_eq!(asked_for(None), None);
    }

    #[test]
    fn only_clients_that_prefer_markdown_get_it() {
        for accept in ["text/markdown", "text/markdown, text/html;q=0.9, */*;q=0.1", "TEXT/MARKDOWN;q=1.0, text/html"] {
            assert!(wants_markdown(Some(accept)), "{accept}");
        }
        for accept in ["text/html,application/xhtml+xml,*/*;q=0.8", "*/*", "text/html, text/markdown;q=0.5", "text/markdown;q=0"] {
            assert!(!wants_markdown(Some(accept)), "{accept}");
        }
        assert!(!wants_markdown(None));
    }
}

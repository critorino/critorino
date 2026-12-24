use critorino_core::hd::Seed;
use critorino_core::saved::{Saved, Wanted};
use critorino_core::monero::seed_words;
use critorino_core::session::{Session, public_keys};
use critorino_core::{btc, evm, solana, tron};
use k256::ecdsa::signature::hazmat::PrehashVerifier;
use serde_json::{Value, json};

const NOW: u64 = 1_800_000_000;

fn vectors() -> Value {
    serde_json::from_str(include_str!("vectors.json")).unwrap()
}

fn seed(v: &Value) -> Seed {
    Seed::from_phrase(v["phrase"].as_str().unwrap().as_bytes()).unwrap()
}

fn text(value: &Value) -> &str {
    value.as_str().unwrap()
}

fn open(v: &Value, policy: Value) -> Result<Session, String> {
    Session::open(&seed(v), serde_json::from_value(policy).map_err(|error| error.to_string())?)
}

fn evm_policy(v: &Value, token: bool) -> Value {
    json!({ "kind": "EVM", "mainnet": true, "chainId": 8453, "token": if token { v["evm"]["token"].clone() } else { Value::Null }, "to": v["evm"]["to"],
        "from": [{ "index": 3, "address": v["addresses"]["evm"][1] }], "feeWallet": { "index": 0, "address": v["addresses"]["evm"][0], "maxEach": "100000000000000" },
        "maxTotal": if token { "5000000" } else { "1000000000000000" }, "maxFee": "200000000000000" })
}

fn tron_policy(v: &Value, token: bool) -> Value {
    json!({ "kind": "TRON", "mainnet": true, "token": if token { v["tron"]["token"].clone() } else { Value::Null }, "to": v["tron"]["to"],
        "from": [{ "index": 3, "address": v["addresses"]["tron"][1] }], "feeWallet": { "index": 0, "address": v["addresses"]["tron"][0], "maxEach": "2000000" },
        "maxTotal": if token { "5000000" } else { "7000000" }, "maxFee": "40000000" })
}

fn solana_policy(v: &Value, token: bool) -> Value {
    json!({ "kind": "SOLANA", "mainnet": true, "token": if token { v["solana"]["token"].clone() } else { Value::Null }, "to": v["solana"]["to"],
        "from": [{ "index": 3, "address": v["addresses"]["sol"][1] }], "feeWallet": if token { json!({ "index": 0, "address": v["addresses"]["sol"][0], "maxEach": "0" }) } else { Value::Null },
        "maxTotal": if token { "5000000" } else { "123456" }, "maxFee": "0" })
}

fn bitcoin_policy(v: &Value) -> Value {
    json!({ "kind": "BITCOIN", "mainnet": true, "token": null, "to": v["bitcoin"]["to"],
        "from": [{ "index": 0, "address": v["addresses"]["btc"][0] }, { "index": 3, "address": v["addresses"]["btc"][1] }], "feeWallet": null, "maxTotal": "90000", "maxFee": "1000" })
}

fn evm_request(case: &Value) -> String {
    json!({ "op": "evm", "address": case["address"], "unsigned": case["unsigned"] }).to_string()
}

fn tron_request(case: &Value) -> String {
    json!({ "op": "tron", "address": case["address"], "raw": case["raw"] }).to_string()
}

fn bitcoin_request(v: &Value) -> Value {
    let b = &v["bitcoin"];
    json!({ "op": "bitcoin", "inputs": b["inputs"], "sendSats": b["sendSats"], "changeSats": b["changeSats"], "changeAddress": b["changeAddress"] })
}

#[test]
fn keys_and_addresses_match_the_web_console() {
    let v = vectors();
    assert_eq!(public_keys(&seed(&v), true, 3).unwrap(), v["mainnet"]);
    let test = public_keys(&seed(&v), false, 0).unwrap();
    assert_eq!(test["btcXpub"], v["testnet"]["btcXpub"]);
    for policy in [evm_policy(&v, true), tron_policy(&v, true), solana_policy(&v, true), bitcoin_policy(&v)] {
        assert!(open(&v, policy).is_ok());
    }
    let mut testnet = bitcoin_policy(&v);
    testnet["mainnet"] = json!(false);
    testnet["to"] = v["addresses"]["btcTest"][1].clone();
    testnet["from"] = json!([{ "index": 0, "address": v["addresses"]["btcTest"][0] }]);
    assert!(open(&v, testnet).is_ok());
}

#[test]
fn a_phrase_is_cleaned_up_but_never_guessed() {
    let v = vectors();
    let messy = format!("  {}\n", text(&v["phrase"]).to_uppercase().replace(' ', "   "));
    assert_eq!(public_keys(&Seed::from_phrase(messy.as_bytes()).unwrap(), true, 3).unwrap(), v["mainnet"]);
    for bad in ["", "abandon abandon", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon"] {
        assert!(Seed::from_phrase(bad.as_bytes()).is_err(), "{bad}");
    }
    assert_ne!(*critorino_core::hd::generate_phrase().unwrap(), *critorino_core::hd::generate_phrase().unwrap());
}

#[test]
fn evm_signatures_match_the_web_console() {
    let v = vectors();
    for (name, token) in [("native", false), ("legacy", false), ("funding", false), ("transfer", true), ("relayed", true), ("funding", true)] {
        let case = &v["evm"][name];
        let mut session = open(&v, evm_policy(&v, token)).unwrap();
        assert_eq!(session.sign(&evm_request(case), NOW).unwrap()["signature"], case["signature"], "{name}");
    }
    let case = &v["evm"]["authorization"];
    let request = json!({ "op": "authorization", "address": case["address"], "message": case["message"] }).to_string();
    assert_eq!(open(&v, evm_policy(&v, true)).unwrap().sign(&request, NOW).unwrap()["signature"], case["signature"]);
}

#[test]
fn tron_and_solana_signatures_match_the_web_console() {
    let v = vectors();
    for (name, token) in [("transfer", true), ("native", false), ("funding", true)] {
        let case = &v["tron"][name];
        assert_eq!(open(&v, tron_policy(&v, token)).unwrap().sign(&tron_request(case), NOW).unwrap()["signature"], case["signature"], "{name}");
    }
    for (name, token) in [("native", false), ("transfer", true)] {
        let case = &v["solana"][name];
        let mut session = open(&v, solana_policy(&v, token)).unwrap();
        for signer in case["signers"].as_array().unwrap() {
            let request = json!({ "op": "solana", "address": signer["address"], "message": case["message"] }).to_string();
            assert_eq!(session.sign(&request, NOW).unwrap()["signature"], signer["signature"], "{name}");
        }
    }
}

#[test]
fn a_bitcoin_transaction_has_the_same_id_and_the_web_signatures_verify_against_it() {
    let v = vectors();
    let signed = open(&v, bitcoin_policy(&v)).unwrap().sign(&bitcoin_request(&v).to_string(), NOW).unwrap();
    assert_eq!(signed["txid"], v["bitcoin"]["txid"]);
    let inputs: Vec<btc::Input> = serde_json::from_value(v["bitcoin"]["inputs"].clone()).unwrap();
    let outputs = [
        btc::Output { address: text(&v["bitcoin"]["to"]).into(), value: 90_000 },
        btc::Output { address: text(&v["bitcoin"]["changeAddress"]).into(), value: 19_000 },
    ];
    for hex_text in [text(&v["bitcoin"]["hex"]), text(&signed["hex"])] {
        let bytes = hex::decode(hex_text).unwrap();
        let mut rest = &bytes[bytes.len() - 4 - witness_length(&bytes)..bytes.len() - 4];
        let mut found = Vec::new();
        for input in &inputs {
            let length = usize::from(rest[1]);
            let der = k256::ecdsa::Signature::from_der(&rest[2..1 + length]).unwrap();
            let public: [u8; 33] = rest[3 + length..36 + length].try_into().unwrap();
            found.push((input, input.value.parse::<u64>().unwrap(), public, der));
            rest = &rest[36 + length..];
        }
        assert!(rest.is_empty());
        let described: Vec<_> = found.iter().map(|(input, value, public, _)| (*input, *value, *public)).collect();
        for (digest, (_, _, public, signature)) in btc::digests(&described, &outputs, true).unwrap().iter().zip(&found) {
            k256::ecdsa::VerifyingKey::from_sec1_bytes(public).unwrap().verify_prehash(digest, signature).unwrap();
        }
    }
}

fn witness_length(bytes: &[u8]) -> usize {
    let outputs = 1 + (8 + 1 + 34) + (8 + 1 + 22);
    bytes.len() - 4 - 6 - (1 + 2 * 41) - outputs
}

#[test]
fn anything_that_was_not_approved_is_refused() {
    let v = vectors();
    let other = json!("0x000000000000000000000000000000000000dEaD");
    let refuse = |mut policy: Value, change: &dyn Fn(&mut Value), request: &str, why: &str| {
        change(&mut policy);
        let refused = open(&v, policy).unwrap().sign(request, NOW);
        assert!(refused.is_err(), "{why}");
    };
    let native = evm_request(&v["evm"]["native"]);
    let transfer = evm_request(&v["evm"]["transfer"]);
    refuse(evm_policy(&v, false), &|p| p["to"] = other.clone(), &native, "another recipient");
    refuse(evm_policy(&v, true), &|p| p["to"] = other.clone(), &transfer, "another token recipient");
    refuse(evm_policy(&v, true), &|p| p["token"] = other.clone(), &transfer, "another token");
    refuse(evm_policy(&v, true), &|p| p["token"] = Value::Null, &transfer, "a token call when only the coin was approved");
    refuse(evm_policy(&v, true), &|p| p["chainId"] = json!(1), &transfer, "another network");
    refuse(evm_policy(&v, true), &|p| p["maxTotal"] = json!("4999999"), &transfer, "more than approved");
    refuse(evm_policy(&v, true), &|p| p["maxFee"] = json!("1000"), &transfer, "a fee above the limit");
    refuse(evm_policy(&v, true), &|p| p["feeWallet"]["maxEach"] = json!("1"), &evm_request(&v["evm"]["funding"]), "too much gas money");
    refuse(evm_policy(&v, true), &|p| p["feeWallet"] = Value::Null, &evm_request(&v["evm"]["funding"]), "a fee wallet that was not approved");
    refuse(tron_policy(&v, true), &|p| p["to"] = v["addresses"]["tron"][1].clone(), &tron_request(&v["tron"]["transfer"]), "another TRON recipient");
    refuse(tron_policy(&v, true), &|p| p["maxFee"] = json!("39999999"), &tron_request(&v["tron"]["transfer"]), "a TRON fee limit above the approval");
    refuse(tron_policy(&v, true), &|_| (), &tron_request(&v["tron"]["native"]), "TRX when a token was approved");
    let message = &v["solana"]["transfer"];
    let request = json!({ "op": "solana", "address": message["signers"][1]["address"], "message": message["message"] }).to_string();
    refuse(solana_policy(&v, true), &|p| p["to"] = v["addresses"]["sol"][0].clone(), &request, "another Solana recipient");
    refuse(solana_policy(&v, true), &|p| p["maxTotal"] = json!("4999999"), &request, "more on Solana than approved");
    for (field, value) in [("sendSats", "90001"), ("changeSats", "1000"), ("changeAddress", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq")] {
        let mut request = bitcoin_request(&v);
        request[field] = json!(value);
        assert!(open(&v, bitcoin_policy(&v)).unwrap().sign(&request.to_string(), NOW).is_err(), "bitcoin {field}");
    }
    assert!(open(&v, evm_policy(&v, true)).unwrap().sign(&tron_request(&v["tron"]["transfer"]), NOW).is_err(), "another kind of network");
    assert!(open(&v, evm_policy(&v, true)).unwrap().sign("{\"op\":\"raw\",\"digest\":\"00\"}", NOW).is_err(), "a bare digest");
}

#[test]
fn an_approval_cannot_be_spent_twice() {
    let v = vectors();
    let mut session = open(&v, evm_policy(&v, true)).unwrap();
    let transfer = evm_request(&v["evm"]["transfer"]);
    assert!(session.sign(&transfer, NOW).is_ok());
    assert!(session.sign(&transfer, NOW).is_err());
    let mut session = open(&v, bitcoin_policy(&v)).unwrap();
    assert!(session.sign(&bitcoin_request(&v).to_string(), NOW).is_ok());
    assert!(session.sign(&bitcoin_request(&v).to_string(), NOW).is_err());
}

#[test]
fn the_wrong_phrase_never_opens_a_session() {
    let v = vectors();
    let other = Seed::from_phrase(b"legal winner thank year wave sausage worth useful legal winner thank yellow").unwrap();
    for policy in [evm_policy(&v, true), tron_policy(&v, true), solana_policy(&v, true), bitcoin_policy(&v)] {
        assert!(Session::open(&other, serde_json::from_value(policy).unwrap()).is_err());
    }
    let mut unknown = evm_policy(&v, true);
    unknown["extra"] = json!(1);
    assert!(open(&v, unknown).is_err());
}

#[test]
fn damaged_transactions_never_crash_or_pass() {
    let v = vectors();
    let samples = [hex::decode(text(&v["evm"]["transfer"]["unsigned"]).trim_start_matches("0x")).unwrap(), hex::decode(text(&v["tron"]["transfer"]["raw"])).unwrap(), hex::decode(text(&v["solana"]["transfer"]["message"])).unwrap()];
    for sample in &samples {
        for cut in 0..sample.len() {
            let _ = (evm::parse(&sample[..cut]).is_ok(), tron::parse(&sample[..cut]).is_ok(), solana::parse(&sample[..cut]).is_ok());
        }
        for position in 0..sample.len() {
            for flip in [0x01, 0x80, 0xff] {
                let mut changed = sample.clone();
                changed[position] ^= flip;
                let _ = (evm::parse(&changed).is_ok(), tron::parse(&changed).is_ok(), solana::parse(&changed).is_ok());
            }
        }
    }
    assert!(evm::parse(&samples[0][..samples[0].len() - 1]).is_err());
}

fn wanted(v: &Value, kinds: &[(&str, &str)]) -> Wanted {
    let families: Vec<Value> = kinds.iter().map(|(kind, list)| json!({ "kind": kind, "first": v["addresses"][*list][0] })).collect();
    serde_json::from_value(json!({ "mainnet": true, "families": families })).unwrap()
}

const ALL: [(&str, &str); 4] = [("EVM", "evm"), ("TRON", "tron"), ("BITCOIN", "btc"), ("SOLANA", "sol")];

#[test]
fn a_saved_key_signs_exactly_what_the_phrase_signs() {
    let v = vectors();
    let bytes = Saved::take(&seed(&v), &wanted(&v, &ALL)).unwrap();
    assert_eq!(bytes.len(), 5 + 4 * 65);
    let saved = Saved::read(&bytes).unwrap();
    for (policy, request) in [
        (evm_policy(&v, true), evm_request(&v["evm"]["transfer"])),
        (tron_policy(&v, true), tron_request(&v["tron"]["transfer"])),
        (solana_policy(&v, true), json!({ "op": "solana", "address": v["solana"]["transfer"]["signers"][1]["address"], "message": v["solana"]["transfer"]["message"] }).to_string()),
        (bitcoin_policy(&v), bitcoin_request(&v).to_string()),
    ] {
        let by_phrase = open(&v, policy.clone()).unwrap().sign(&request, NOW);
        let by_saved = Session::open(&saved, serde_json::from_value(policy).unwrap()).unwrap().sign(&request, NOW);
        assert_eq!(by_saved, by_phrase);
        assert!(by_saved.is_ok(), "{by_saved:?}");
    }
}

#[test]
fn a_saved_key_opens_only_its_own_family_and_holds_no_phrase() {
    let v = vectors();
    let bytes = Saved::take(&seed(&v), &wanted(&v, &ALL[1..2])).unwrap();
    let saved = Saved::read(&bytes).unwrap();
    assert!(Session::open(&saved, serde_json::from_value(tron_policy(&v, true)).unwrap()).is_ok());
    for policy in [evm_policy(&v, true), bitcoin_policy(&v), solana_policy(&v, true)] {
        assert!(Session::open(&saved, serde_json::from_value(policy).unwrap()).is_err_and(|why| why.contains("No key is saved")));
    }
    let master = seed(&v).node(&[]).unwrap().branch();
    assert!(!bytes.windows(32).any(|part| part == &master[..32] || part == &master[32..]));
}

#[test]
fn a_wrong_phrase_or_a_damaged_key_saves_and_opens_nothing() {
    let v = vectors();
    let other = Seed::from_phrase(b"legal winner thank year wave sausage worth useful legal winner thank yellow").unwrap();
    assert!(Saved::take(&other, &wanted(&v, &ALL)).is_err_and(|why| why.contains("Nothing was saved")));
    let good = Saved::take(&seed(&v), &wanted(&v, &ALL)).unwrap();
    for bad in [&good[..good.len() - 1], &good[1..], b"CKS1\x01".as_slice(), b"CKS1\x02".as_slice(), b"".as_slice()] {
        assert!(Saved::read(bad).is_err());
    }
    let mut unknown = good.to_vec();
    unknown[5] = 9;
    assert!(Saved::read(&unknown).is_err());
}

/// The policy of the usual transfer, turned into a list with that transfer as one of its lines.
fn list(mut policy: Value, amount: &str, other: &str) -> Value {
    policy["feeWallet"] = Value::Null;
    policy["maxTotal"] = Value::Null;
    policy["payouts"] = json!([{ "to": other, "amount": "7" }, { "to": policy["to"], "amount": amount }]);
    policy
}

#[test]
fn a_list_signs_each_line_once_and_nothing_else() {
    let v = vectors();
    let evm_other = text(&v["addresses"]["evm"][0]);
    let mut session = open(&v, list(evm_policy(&v, true), "5000000", evm_other)).unwrap();
    let request = evm_request(&v["evm"]["transfer"]);
    assert_eq!(session.sign(&request, NOW).unwrap()["signature"], v["evm"]["transfer"]["signature"]);
    assert!(session.sign(&request, NOW).is_err(), "a line was signed twice");
    for amount in ["4999999", "5000001"] {
        assert!(open(&v, list(evm_policy(&v, true), amount, evm_other)).unwrap().sign(&request, NOW).is_err(), "another amount");
    }

    let tron_other = text(&v["addresses"]["tron"][0]);
    let mut session = open(&v, list(tron_policy(&v, true), "5000000", tron_other)).unwrap();
    let request = tron_request(&v["tron"]["transfer"]);
    assert!(session.sign(&request, NOW).is_ok());
    assert!(session.sign(&request, NOW).is_err());

    let mut native = solana_policy(&v, false);
    native["maxTotal"] = Value::Null;
    let mut session = open(&v, list(native, "123456", text(&v["addresses"]["sol"][0]))).unwrap();
    let case = &v["solana"]["native"];
    let request = json!({ "op": "solana", "address": case["signers"][0]["address"], "message": case["message"] }).to_string();
    assert!(session.sign(&request, NOW).is_ok());
    assert!(session.sign(&request, NOW).is_err());
}

#[test]
fn a_bitcoin_list_is_one_transaction_with_every_line() {
    let v = vectors();
    let lines = json!([{ "to": v["bitcoin"]["to"], "amount": "50000" }, { "to": v["addresses"]["btc"][1], "amount": "40000" }]);
    let mut policy = bitcoin_policy(&v);
    policy["payouts"] = lines.clone();
    let mut request = bitcoin_request(&v);
    assert!(open(&v, policy.clone()).unwrap().sign(&request.to_string(), NOW).is_err(), "the lines were left out");
    request["payouts"] = lines.clone();
    let mut session = open(&v, policy.clone()).unwrap();
    let signed = session.sign(&request.to_string(), NOW).unwrap();
    let hex = text(&signed["hex"]);
    for sats in [50_000u64, 40_000, 19_000] {
        assert!(hex.contains(&hex::encode(sats.to_le_bytes())), "{sats}");
    }
    assert!(session.sign(&request.to_string(), NOW).is_err());
    request["payouts"][0]["amount"] = json!("50001");
    request["payouts"][1]["amount"] = json!("39999");
    assert!(open(&v, policy).unwrap().sign(&request.to_string(), NOW).is_err(), "money moved from one line to another");
}

#[test]
fn a_list_that_makes_no_sense_is_not_approved() {
    let v = vectors();
    let good = list(evm_policy(&v, true), "5", text(&v["addresses"]["evm"][0]));
    assert!(open(&v, good.clone()).is_ok());
    let mut zero = good.clone();
    zero["payouts"][0]["amount"] = json!("0");
    let mut wrong = good.clone();
    wrong["payouts"][0]["to"] = json!("0x12");
    let mut wallet = good;
    wallet["feeWallet"] = evm_policy(&v, true)["feeWallet"].clone();
    for bad in [zero, wrong, wallet] {
        assert!(open(&v, bad).is_err());
    }
}

#[test]
fn monero_words_match_the_web_console_and_belong_to_the_watched_wallet() {
    let v = vectors();
    let watched = text(&v["mainnet"]["monero"]["spend"]);
    for spend in ["", watched] {
        assert_eq!(seed_words(&seed(&v), spend).unwrap().as_str(), v["moneroWords"]);
    }
    assert!(seed_words(&seed(&v), &"00".repeat(32)).is_err());
}

#[test]
fn one_address_of_another_wallet_signs_with_its_own_key() {
    let v = vectors();
    let alone = |mut policy: Value, address: &Value| {
        policy["feeWallet"] = Value::Null;
        policy["from"] = json!([{ "index": 0, "address": address }]);
        policy
    };
    let open_with = |key: &Value, policy: Value| Session::open_outside(text(key).as_bytes(), serde_json::from_value(policy).unwrap());
    let (keys, addresses) = (&v["outside"], &v["addresses"]);

    let evm = alone(evm_policy(&v, true), &addresses["evm"][1]);
    let signed = open_with(&keys["evm"], evm.clone()).unwrap().sign(&evm_request(&v["evm"]["transfer"]), NOW).unwrap();
    assert_eq!(signed["signature"], v["evm"]["transfer"]["signature"]);
    let tron = open_with(&keys["tron"], alone(tron_policy(&v, true), &addresses["tron"][1])).unwrap().sign(&tron_request(&v["tron"]["transfer"]), NOW);
    assert!(tron.is_ok());
    let case = &v["solana"]["native"];
    let request = json!({ "op": "solana", "address": case["signers"][0]["address"], "message": case["message"] }).to_string();
    assert!(open_with(&keys["sol"], alone(solana_policy(&v, false), &addresses["sol"][1])).unwrap().sign(&request, NOW).is_ok());
    assert!(open_with(&keys["btc"], alone(bitcoin_policy(&v), &addresses["btc"][1])).is_ok());

    // Another address, another network, a phrase, and a policy that would also pay fees from somewhere else.
    assert!(open_with(&keys["evm"], alone(evm_policy(&v, true), &addresses["evm"][0])).is_err());
    assert!(open_with(&keys["btcTest"], alone(bitcoin_policy(&v), &addresses["btc"][1])).is_err());
    assert!(open_with(&keys["sol"], evm.clone()).is_err());
    assert!(open_with(&v["phrase"], evm.clone()).err().unwrap().contains("recovery phrase"));
    let mut wallet = evm;
    wallet["feeWallet"] = evm_policy(&v, true)["feeWallet"].clone();
    assert!(open_with(&keys["evm"], wallet).is_err());
}

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use jni::JNIEnv;
use jni::objects::{JByteArray, JClass, JString};
use jni::sys::{jboolean, jbyteArray, jint, jstring};
use serde_json::{Value, json};
use zeroize::Zeroizing;

use crate::hd::{KeySource, Result, Seed, generate_phrase};
use crate::saved::Saved;
use crate::monero::seed_words;
use crate::session::{Policy, Session, public_keys};

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

fn take(env: &mut JNIEnv, array: &JByteArray) -> Result<Zeroizing<Vec<u8>>> {
    let lost = |_| "The key could not be read.".to_string();
    let bytes = Zeroizing::new(env.convert_byte_array(array).map_err(lost)?);
    env.set_byte_array_region(array, 0, &vec![0i8; bytes.len()]).map_err(lost)?;
    Ok(bytes)
}

fn answer(env: &mut JNIEnv, work: impl FnOnce(&mut JNIEnv) -> Result<Value>) -> jstring {
    let result = catch_unwind(AssertUnwindSafe(|| work(env))).unwrap_or_else(|_| Err("Something went wrong. Nothing was signed.".into()));
    let text = match result {
        Ok(value) => value.to_string(),
        Err(message) => json!({ "error": message }).to_string(),
    };
    env.new_string(text).map_or(std::ptr::null_mut(), |text| text.into_raw())
}

fn text(env: &mut JNIEnv, value: &JString) -> Result<String> {
    env.get_string(value).map(Into::into).map_err(|_| "The request could not be read.".to_string())
}

fn session() -> std::sync::MutexGuard<'static, Option<Session>> {
    SESSION.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_generate(env: JNIEnv, _: JClass) -> jbyteArray {
    generate_phrase().ok().and_then(|phrase| env.byte_array_from_slice(phrase.as_bytes()).ok()).map_or(std::ptr::null_mut(), |array| array.into_raw())
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_publicKeys(mut env: JNIEnv, _: JClass, phrase: JByteArray, mainnet: jboolean, solana_count: jint) -> jstring {
    answer(&mut env, |env| public_keys(&Seed::from_phrase(&take(env, &phrase)?)?, mainnet != 0, solana_count.max(0) as u32))
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_open(mut env: JNIEnv, _: JClass, phrase: JByteArray, policy: JString) -> jstring {
    answer(&mut env, |env| {
        let phrase = take(env, &phrase)?;
        open(env, &Seed::from_phrase(&phrase)?, &policy)
    })
}

fn open(env: &mut JNIEnv, keys: &dyn KeySource, policy: &JString) -> Result<Value> {
    *session() = Some(Session::open(keys, approved(env, policy)?)?);
    Ok(json!({ "open": true }))
}

fn approved(env: &mut JNIEnv, policy: &JString) -> Result<Policy> {
    serde_json::from_str(&text(env, policy)?).map_err(|_| "The transfer details could not be read.".to_string())
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_openOutside(mut env: JNIEnv, _: JClass, key: JByteArray, policy: JString) -> jstring {
    answer(&mut env, |env| {
        let key = take(env, &key)?;
        *session() = Some(Session::open_outside(&key, approved(env, &policy)?)?);
        Ok(json!({ "open": true }))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_openSaved(mut env: JNIEnv, _: JClass, saved: JByteArray, policy: JString) -> jstring {
    answer(&mut env, |env| {
        let saved = take(env, &saved)?;
        open(env, &Saved::read(&saved)?, &policy)
    })
}

/// The key to keep, after a zero byte. After any other byte, why it was refused.
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_save(mut env: JNIEnv, _: JClass, phrase: JByteArray, wanted: JString) -> jbyteArray {
    secret(&mut env, |env| {
        let phrase = take(env, &phrase)?;
        let wanted = serde_json::from_str(&text(env, &wanted)?).map_err(|_| "The request could not be read.".to_string())?;
        Saved::take(&Seed::from_phrase(&phrase)?, &wanted)
    })
}

/// The 25 Monero words, answered as in `save`.
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_moneroWords(mut env: JNIEnv, _: JClass, phrase: JByteArray, watched: JString) -> jbyteArray {
    secret(&mut env, |env| {
        let phrase = take(env, &phrase)?;
        let words = seed_words(&Seed::from_phrase(&phrase)?, &text(env, &watched)?)?;
        Ok(Zeroizing::new(words.as_bytes().to_vec()))
    })
}

fn secret(env: &mut JNIEnv, work: impl FnOnce(&mut JNIEnv) -> Result<Zeroizing<Vec<u8>>>) -> jbyteArray {
    let made = catch_unwind(AssertUnwindSafe(|| work(env))).unwrap_or_else(|_| Err("Something went wrong. Nothing was saved.".into()));
    let mut out = Zeroizing::new(Vec::with_capacity(400));
    match &made {
        Ok(bytes) => {
            out.push(0);
            out.extend_from_slice(bytes);
        }
        Err(message) => {
            out.push(1);
            out.extend_from_slice(message.as_bytes());
        }
    }
    env.byte_array_from_slice(&out).map_or(std::ptr::null_mut(), |array| array.into_raw())
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_sign(mut env: JNIEnv, _: JClass, request: JString) -> jstring {
    answer(&mut env, |env| {
        let request = text(env, &request)?;
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_secs()).unwrap_or(0);
        let mut slot = session();
        let result = slot.as_mut().ok_or("Approve the transfer on this phone first.")?.sign(&request, now);
        if slot.as_ref().is_some_and(Session::expired) {
            *slot = None;
        }
        result
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_critorino_app_Core_close(_: JNIEnv, _: JClass) {
    *session() = None;
}

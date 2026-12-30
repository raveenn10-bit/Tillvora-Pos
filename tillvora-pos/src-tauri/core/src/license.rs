//! Offline licence verification. This file holds verification only: no signing key exists on the desktop.
//! Contract: shared/license-spec/README.md (test vectors are run by both this crate and the Worker).
use crate::db::DataDirectories;
use crate::error::{AppError, AppResult};
use crate::util::setting;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::PathBuf;

pub const PRODUCT_ID: &str = "tillvora-pos";
pub const MAJOR_VERSION: i64 = 1;
const EVALUATION_DAYS: i64 = 14;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Envelope {
    pub format: String,
    pub key_id: String,
    pub payload: String,
    pub signature: String,
}

fn bad<T>(m: &str) -> AppResult<T> {
    Err(AppError::License(m.into()))
}

/// RFC 8785 for the subset the contract allows: objects, arrays, strings, integers, booleans, null.
/// Keys must be ASCII, so byte order equals the UTF-16 order the RFC asks for.
pub fn canonical(v: &Value) -> AppResult<String> {
    fn ok(v: &Value) -> bool {
        match v {
            Value::Number(n) => n.as_i64().is_some_and(|n| n.abs() <= 9_007_199_254_740_991),
            Value::Array(a) => a.iter().all(ok),
            Value::Object(o) => o.iter().all(|(k, v)| k.is_ascii() && ok(v)),
            _ => true,
        }
    }
    if !ok(v) {
        return bad("The licence uses an unsupported value");
    }
    fn put(v: &Value, o: &mut String) {
        match v {
            Value::Object(m) => {
                let mut k: Vec<_> = m.keys().collect();
                k.sort();
                o.push('{');
                for (i, k) in k.into_iter().enumerate() {
                    if i > 0 {
                        o.push(',');
                    }
                    o.push_str(&Value::from(k.as_str()).to_string());
                    o.push(':');
                    put(&m[k], o);
                }
                o.push('}');
            }
            Value::Array(a) => {
                o.push('[');
                for (i, x) in a.iter().enumerate() {
                    if i > 0 {
                        o.push(',');
                    }
                    put(x, o);
                }
                o.push(']');
            }
            _ => o.push_str(&v.to_string()),
        }
    }
    let mut o = String::new();
    put(v, &mut o);
    Ok(o)
}

/// Checks format, key, signature over the exact payload bytes, and that those bytes are canonical.
pub fn open_envelope(e: &Envelope, keys: &[(String, VerifyingKey)]) -> AppResult<Value> {
    if e.format != "tillvora-license-v1" {
        return bad("This is not a TILLVORA licence file");
    }
    let Some((_, key)) = keys.iter().find(|(id, _)| *id == e.key_id) else { return bad("The licence was signed with an unknown key") };
    let body = B64.decode(&e.payload).map_err(|_| AppError::License("The licence file is damaged".into()))?;
    let sig = B64.decode(&e.signature).ok().and_then(|s| Signature::from_slice(&s).ok()).ok_or_else(|| AppError::License("The licence file is damaged".into()))?;
    key.verify_strict(&body, &sig).map_err(|_| AppError::License("The licence signature is not valid".into()))?;
    let v: Value = serde_json::from_slice(&body)?;
    if canonical(&v)?.as_bytes() != body.as_slice() {
        return bad("The licence is not in canonical form");
    }
    Ok(v)
}

/// "key_id:base64url,key_id:base64url" fixed at build time. Release builds without it say so instead of pretending.
fn parse_keys(s: &str) -> Vec<(String, VerifyingKey)> {
    s.split(',')
        .filter_map(|p| {
            let (id, k) = p.trim().split_once(':')?;
            let b: [u8; 32] = B64.decode(k).ok()?.try_into().ok()?;
            Some((id.to_string(), VerifyingKey::from_bytes(&b).ok()?))
        })
        .collect()
}

pub fn trusted_keys() -> Vec<(String, VerifyingKey)> {
    // Development builds may add a test key; optimised builds never read the environment for trust.
    if cfg!(debug_assertions) {
        if let Ok(t) = std::env::var("TILLVORA_TEST_LICENSE_KEYS") {
            return parse_keys(&t);
        }
    }
    parse_keys(option_env!("TILLVORA_LICENSE_PUBLIC_KEYS").unwrap_or(""))
}

fn activation_url() -> Option<String> {
    let u = if cfg!(debug_assertions) { std::env::var("TILLVORA_ACTIVATION_URL").ok() } else { None }.or_else(|| option_env!("TILLVORA_ACTIVATION_URL").map(String::from))?;
    (u.starts_with("https://") || (cfg!(debug_assertions) && u.starts_with("http://127.0.0.1"))).then_some(u)
}

/// Whether the publisher has a newer version. Sends nothing about the shop; without internet it just says no.
pub fn newer() -> Value {
    let none = json!({ "available": false });
    let Some(url) = activation_url() else { return none };
    let agent = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(8)).redirects(0).build();
    let Ok(list) = agent.get(&format!("{url}/api/releases/public")).call().map_err(|_| ()).and_then(|r| r.into_json::<Value>().map_err(|_| ())) else { return none };
    let Some(v) = list[0]["version"].as_str() else { return none };
    if !is_newer(v, env!("CARGO_PKG_VERSION")) {
        return none;
    }
    json!({ "available": true, "version": v, "current": env!("CARGO_PKG_VERSION"), "notes": list[0]["notes"].as_str().unwrap_or("") })
}
fn is_newer(a: &str, b: &str) -> bool {
    let n = |v: &str| v.split('.').map(|x| x.parse::<u32>().unwrap_or(0)).collect::<Vec<_>>();
    n(a) > n(b)
}

#[cfg(test)]
mod update_tests {
    #[test]
    fn compares_versions_as_numbers() {
        assert!(super::is_newer("1.10.0", "1.9.0"));
        assert!(!super::is_newer("1.4.0", "1.4.0"));
        assert!(!super::is_newer("1.3.9", "1.4.0"));
    }
}

// Device identity ---------------------------------------------------------------------------
pub struct Device {
    pub installation_id: String,
    key: SigningKey,
}

impl Device {
    /// Random per installation; no hardware serial is read. The private key is sealed with Windows DPAPI.
    pub fn load(d: &DataDirectories) -> AppResult<Self> {
        let path = d.device_dir.join("device.json");
        if let Ok(s) = std::fs::read_to_string(&path) {
            let v: Value = serde_json::from_str(&s)?;
            let sealed = B64.decode(v["key"].as_str().unwrap_or("")).map_err(|_| AppError::License("The device identity file is damaged".into()))?;
            let raw: [u8; 32] = unseal(&sealed)?.try_into().map_err(|_| AppError::License("The device identity file is damaged".into()))?;
            return Ok(Self { installation_id: v["installation_id"].as_str().unwrap_or("").into(), key: SigningKey::from_bytes(&raw) });
        }
        let mut seed = [0u8; 32];
        rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut seed);
        let key = SigningKey::from_bytes(&seed);
        let id = uuid::Uuid::new_v4().to_string();
        std::fs::write(&path, json!({ "installation_id": id, "key": B64.encode(seal(&key.to_bytes())?) }).to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
        }
        Ok(Self { installation_id: id, key })
    }
    pub fn public_key(&self) -> String {
        B64.encode(self.key.verifying_key().to_bytes())
    }
    pub fn binding(&self) -> String {
        hex::encode(Sha256::digest(format!("{}|{}", self.installation_id, self.public_key())))
    }
    /// Signed request: proves the sender holds the device key. Works through the network or as a file.
    pub fn request(&self, label: &str) -> AppResult<Envelope> {
        let v = json!({
            "app_version": env!("CARGO_PKG_VERSION"), "created_at": chrono::Utc::now().timestamp(), "device_label": label.chars().filter(|c| !c.is_control()).take(60).collect::<String>(),
            "device_public_key": self.public_key(), "installation_id": self.installation_id, "major_version": MAJOR_VERSION,
            "nonce": uuid::Uuid::new_v4().simple().to_string(), "product_id": PRODUCT_ID, "type": "activation-request"
        });
        let body = canonical(&v)?;
        Ok(Envelope { format: "tillvora-activation-request-v1".into(), key_id: "device".into(), signature: B64.encode(self.key.sign(body.as_bytes()).to_bytes()), payload: B64.encode(body) })
    }
}

#[cfg(windows)]
fn dpapi(data: &[u8], protect: bool) -> AppResult<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::*;
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB::default();
    // Machine scope: every cashier account on the same PC shares one activation.
    let flags = CRYPTPROTECT_UI_FORBIDDEN | CRYPTPROTECT_LOCAL_MACHINE;
    unsafe {
        if protect { CryptProtectData(&input, None, None, None, None, flags, &mut out) } else { CryptUnprotectData(&input, None, None, None, None, flags, &mut out) }
            .map_err(|e| AppError::License(format!("Windows could not open the device key: {e}")))?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(HLOCAL(out.pbData as *mut _));
        Ok(v)
    }
}
pub(crate) fn seal(b: &[u8]) -> AppResult<Vec<u8>> {
    #[cfg(windows)]
    return dpapi(b, true);
    #[cfg(not(windows))]
    Ok(b.to_vec())
}
pub(crate) fn unseal(b: &[u8]) -> AppResult<Vec<u8>> {
    #[cfg(windows)]
    return dpapi(b, false);
    #[cfg(not(windows))]
    Ok(b.to_vec())
}

// Licence state -------------------------------------------------------------------------------
fn path(d: &DataDirectories) -> PathBuf {
    d.device_dir.join("license.tillvora")
}

pub fn check(e: &Envelope, dev: &Device, keys: &[(String, VerifyingKey)], now: i64) -> AppResult<Value> {
    let v = open_envelope(e, keys)?;
    if v["type"] != "license" || v["schema_version"] != 1 {
        return bad("This is not a licence");
    }
    if v["product_id"] != PRODUCT_ID {
        return bad("This licence is for a different product");
    }
    if v["max_major_version"].as_i64().unwrap_or(0) < MAJOR_VERSION {
        return bad("This licence does not cover this major version");
    }
    if v["device_binding"].as_str() != Some(&dev.binding()) {
        return bad("This licence belongs to a different computer");
    }
    if v["environment"] != "live" && !cfg!(debug_assertions) {
        return bad("Test licences are not accepted by this application");
    }
    if let Some(x) = v["expires_at"].as_i64() {
        if x < now {
            return bad("This licence has expired");
        }
    }
    Ok(v)
}

pub fn status(conn: &Connection, d: &DataDirectories) -> AppResult<Value> {
    let keys = trusted_keys();
    let dev = Device::load(d);
    let id = dev.as_ref().map(|x| x.installation_id.clone()).unwrap_or_default();
    let mut out = json!({ "installation_id": id, "online_available": activation_url().is_some(), "enforced": !keys.is_empty() });
    if keys.is_empty() {
        out["state"] = "NOT_CONFIGURED".into();
        return Ok(out);
    }
    if let Ok(s) = std::fs::read_to_string(path(d)) {
        let r = dev.and_then(|dev| check(&serde_json::from_str(&s)?, &dev, &keys, chrono::Utc::now().timestamp()));
        match r {
            Ok(v) => {
                out["state"] = "ACTIVE".into();
                out["license"] = v;
                return Ok(out);
            }
            Err(e) => out["problem"] = e.to_string().into(),
        }
    }
    let left = setting(conn, "installed_at")
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
        .map(|t| EVALUATION_DAYS - (chrono::Utc::now() - t.with_timezone(&chrono::Utc)).num_days())
        .unwrap_or(EVALUATION_DAYS);
    out["state"] = if left > 0 { "EVALUATION" } else { "EXPIRED" }.into();
    out["days_left"] = left.max(0).into();
    Ok(out)
}

/// The only thing a missing licence stops is a NEW invoice. Viewing, reports, export, backup and restore always work.
pub fn require_billing(conn: &Connection, d: &DataDirectories) -> AppResult<()> {
    if status(conn, d)?["state"] == "EXPIRED" {
        return bad("The evaluation period has ended. Activate this computer to create new invoices. Your data, reports and backups stay available.");
    }
    Ok(())
}

pub fn install(d: &DataDirectories, body: &str) -> AppResult<Value> {
    if body.len() > 20_000 {
        return bad("This is not a TILLVORA licence file");
    }
    let e: Envelope = serde_json::from_str(body).map_err(|_| AppError::License("This is not a TILLVORA licence file".into()))?;
    let v = check(&e, &Device::load(d)?, &trusted_keys(), chrono::Utc::now().timestamp())?;
    std::fs::write(path(d), serde_json::to_vec_pretty(&e)?)?;
    Ok(v)
}

/// Custom functions this licence names. None without a valid licence.
pub fn custom(conn: &Connection, d: &DataDirectories) -> Vec<String> {
    status(conn, d).ok().and_then(|s| s["license"]["features"].as_array().map(|f| f.iter().filter_map(|x| x.as_str()).filter(|x| x.starts_with("x_")).map(String::from).collect())).unwrap_or_default()
}

/// Professional functions: open with a Professional licence, and for everyone while trying the program.
pub fn pro(conn: &Connection, d: &DataDirectories) -> bool {
    status(conn, d).is_ok_and(|s| match s["state"].as_str() {
        Some("ACTIVE") => s["license"]["edition"] == "professional" || s["license"]["features"].as_array().is_some_and(|f| f.iter().any(|x| x == "pro")),
        Some("EVALUATION" | "NOT_CONFIGURED") => true,
        _ => false,
    })
}

/// Asks for the licence of this activated computer again, to pick up changes made by the publisher.
pub fn refresh(conn: &Connection, d: &DataDirectories, label: &str) -> AppResult<Value> {
    let s = status(conn, d)?;
    let id = s["license"]["license_id"].as_str().ok_or_else(|| AppError::License("Activate this computer first.".into()))?;
    send(d, "refresh", json!({ "license_id": id }), label)
}
pub fn activate_online(d: &DataDirectories, token: &str, label: &str) -> AppResult<Value> {
    send(d, "complete", json!({ "token": token.trim() }), label)
}
fn send(d: &DataDirectories, what: &str, mut body: Value, label: &str) -> AppResult<Value> {
    let url = activation_url().ok_or_else(|| AppError::License("Online activation is not configured in this build. Use the activation file instead.".into()))?;
    body["request"] = serde_json::to_value(Device::load(d)?.request(label)?)?;
    let agent = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(20)).redirects(0).build();
    let r = agent.post(&format!("{url}/api/activation/{what}")).send_json(body);
    let body = match r {
        Ok(r) => r.into_string()?,
        Err(ureq::Error::Status(_, r)) => {
            let m = r.into_json::<Value>().ok().and_then(|v| v["error"]["message"].as_str().map(String::from));
            return bad(&m.unwrap_or_else(|| "The activation server refused the request".into()));
        }
        Err(_) => return bad("The activation server could not be reached. Check the internet connection or use the activation file."),
    };
    install(d, &body)
}

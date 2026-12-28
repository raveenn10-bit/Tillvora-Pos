//! DEVELOPMENT ONLY: serves tillvora-core to a browser on this computer for automated UI tests. Not part of any release.
use serde_json::{json, Value};
use std::io::Read;
use tillvora_core::{db::DataDirectories, Core};

fn main() {
    let core = Core::open(DataDirectories::resolve().expect("data folder")).expect("database");
    let port = std::env::var("BRIDGE_PORT").unwrap_or_else(|_| "1430".into());
    let srv = tiny_http::Server::http(format!("127.0.0.1:{port}")).expect("port");
    eprintln!("dev bridge on {port}, data in {}", core.dirs.root.display());
    for mut r in srv.incoming_requests() {
        let cmd = r.url().trim_start_matches("/ipc/").to_string();
        let mut b = String::new();
        let _ = r.as_reader().read_to_string(&mut b);
        let out = match core.invoke(&cmd, serde_json::from_str(&b).unwrap_or(Value::Null)) {
            Ok(v) => json!({ "ok": v }),
            Err(e) => json!({ "err": e }),
        };
        let h = tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap();
        let _ = r.respond(tiny_http::Response::from_string(out.to_string()).with_header(h));
    }
}

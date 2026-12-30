//! Thin desktop shell: a window, file dialogs and one command that forwards to tillvora-core.
use serde_json::Value;
use std::sync::Arc;
use std::time::Duration;
use tauri::{Manager, RunEvent};
use tillvora_core::{db::DataDirectories, error::AppError, Core};

type Shared = Arc<Core>;

#[tauri::command]
async fn core_invoke(state: tauri::State<'_, Shared>, cmd: String, args: Value) -> Result<Value, AppError> {
    let core = state.inner().clone();
    // Password hashing, backups and reports must not freeze the window
    tauri::async_runtime::spawn_blocking(move || core.invoke(&cmd, args)).await.unwrap_or_else(|e| Err(AppError::BusinessRule(format!("The operation stopped unexpectedly: {e}"))))
}

/// Opens the customer's WhatsApp chat with the bill text filled in. Nothing is sent until the user presses send.
#[tauri::command]
fn open_whatsapp(phone: String, text: String) -> Result<(), AppError> {
    let bad = || AppError::Validation("Check the phone number".into());
    if !(8..=15).contains(&phone.len()) || !phone.bytes().all(|b| b.is_ascii_digit()) {
        return Err(bad());
    }
    // The text arrives percent-encoded, so nothing but these characters can reach the system
    if text.len() > 1800 || !text.bytes().all(|b| b.is_ascii_alphanumeric() || b"%-_.~!*'()".contains(&b)) {
        return Err(AppError::Validation("The message is too long".into()));
    }
    let url = format!("https://wa.me/{phone}?text={text}");
    #[cfg(windows)]
    let run = std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", &url]).spawn();
    #[cfg(not(windows))]
    let run = std::process::Command::new("xdg-open").arg(&url).spawn();
    run.map(|_| ()).map_err(|e| AppError::BusinessRule(format!("WhatsApp could not be opened: {e}")))
}

/// Opens the publisher's download or price page in the browser. The addresses are fixed.
#[tauri::command]
fn open_download(prices: Option<bool>) -> Result<(), AppError> {
    let url = if prices == Some(true) { "https://pos.harshapex.com.lk/pricing" } else { "https://pos.harshapex.com.lk/account" };
    #[cfg(windows)]
    let run = std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", url]).spawn();
    #[cfg(not(windows))]
    let run = std::process::Command::new("xdg-open").arg(url).spawn();
    run.map(|_| ()).map_err(|e| AppError::BusinessRule(format!("The browser could not be opened: {e}")))
}

pub fn run() {
    let app = tauri::Builder::default()
        // Two windows writing to one till would confuse shifts and drafts; a second launch shows the first window
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![core_invoke, open_whatsapp, open_download])
        .setup(|app| {
            match DataDirectories::resolve().and_then(Core::open) {
                Ok(core) => {
                    let core: Shared = Arc::new(core);
                    app.manage(core.clone());
                    std::thread::spawn(move || loop {
                        std::thread::sleep(Duration::from_secs(60));
                        if let Err(e) = core.scheduled_backup("SCHEDULED") {
                            eprintln!("scheduled backup: {e}");
                        }
                        std::thread::sleep(Duration::from_secs(840));
                    });
                }
                Err(e) => {
                    use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
                    app.dialog()
                        .message(format!("TILLVORA POS could not open the store database. Your data has not been changed.\n\n{e}"))
                        .title("TILLVORA POS")
                        .kind(MessageDialogKind::Error)
                        .blocking_show();
                    std::process::exit(1);
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Error while starting TILLVORA POS");
    app.run(|h, e| {
        if let RunEvent::Exit = e {
            if let Some(core) = h.try_state::<Shared>() {
                let _ = core.scheduled_backup("AUTO_EXIT");
            }
        }
    });
}

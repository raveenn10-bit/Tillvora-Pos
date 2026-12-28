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
        .invoke_handler(tauri::generate_handler![core_invoke])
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

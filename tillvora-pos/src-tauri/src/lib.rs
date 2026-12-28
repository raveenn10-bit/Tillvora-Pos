pub mod auth;
pub mod billing;
pub mod commands;
pub mod db;
pub mod error;
pub mod models;
pub mod printing;
pub mod reports;
pub mod units;

use db::DbState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let db_state = DbState::initialize().expect("Failed to initialize TILLVORA POS SQLite database");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .manage(db_state)
        .invoke_handler(tauri::generate_handler![
            commands::check_initialized,
            commands::initialize_business,
            commands::login_password,
            commands::login_pin,
            commands::recover_password_offline,
            commands::finalize_sale,
            commands::switch_business_profile,
            commands::get_profit_report,
            commands::create_backup,
            commands::verify_backup_file,
            commands::get_printers,
        ])
        .run(tauri::generate_context!())
        .expect("Error while running TILLVORA POS");
}

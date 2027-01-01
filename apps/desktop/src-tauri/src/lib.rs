use keyring::{Entry, Error};
use tauri::Manager;

fn entry() -> Result<Entry, String> { Entry::new("com.searchit.desktop", "session").map_err(|e| e.to_string()) }

/// The session token is kept in Windows Credential Manager, macOS Keychain or the Linux Secret Service.
#[tauri::command]
fn token_get() -> Result<Option<String>, String> {
    match entry()?.get_password() { Ok(t) => Ok(Some(t)), Err(Error::NoEntry) => Ok(None), Err(e) => Err(e.to_string()) }
}
#[tauri::command]
fn token_set(token: String) -> Result<(), String> {
    if token.is_empty() || token.len() > 512 { return Err("The token is not valid.".into()); }
    entry()?.set_password(&token).map_err(|e| e.to_string())
}
#[tauri::command]
fn token_clear() -> Result<(), String> {
    match entry()?.delete_credential() { Ok(()) | Err(Error::NoEntry) => Ok(()), Err(e) => Err(e.to_string()) }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| { if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); } }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![token_get, token_set, token_clear])
        .run(tauri::generate_context!())
        .expect("Search-it could not start");
}

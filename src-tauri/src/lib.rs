pub mod builder;
pub mod env;
pub mod models;
pub mod office;
pub mod presets;
pub mod scripts;
pub mod unattend;
pub mod updates;
pub mod voice;
pub mod wim;

use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::models::{
    ExportBundleResult, GeneratedArtifacts, HostEnvironment, ProjectConfig, SourceInspection,
    UpdateDownloadResult, UpdateScanResult,
};

pub struct BuildState {
    pub cancel_flag: Arc<AtomicBool>,
    pub is_running: Arc<AtomicBool>,
}

impl Default for BuildState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
            is_running: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
fn detect_environment() -> HostEnvironment {
    env::detect_host_environment()
}

#[tauri::command]
fn get_default_config() -> ProjectConfig {
    presets::default_project_config()
}

#[tauri::command]
fn inspect_source(source_path: String) -> Result<SourceInspection, String> {
    wim::inspect_source_file(&source_path)
}

#[tauri::command]
async fn scan_monthly_updates(
    os_version: String,
    arch: String,
    edition_name: String,
    include_preview: bool,
) -> Result<UpdateScanResult, String> {
    updates::scan_monthly_updates(&os_version, &arch, &edition_name, include_preview).await
}

#[tauri::command]
async fn download_catalog_update(
    app: AppHandle,
    update_id: String,
    dest_dir: String,
) -> Result<UpdateDownloadResult, String> {
    updates::download_catalog_update(app, update_id, dest_dir).await
}

#[tauri::command]
fn generate_artifacts(config: ProjectConfig) -> GeneratedArtifacts {
    scripts::generate_all_artifacts(&config)
}

#[tauri::command]
fn export_build_bundle(
    config: ProjectConfig,
    target_dir: String,
) -> Result<ExportBundleResult, String> {
    builder::export_bundle_to_dir(&config, &target_dir)
}

#[tauri::command]
fn save_profile(config: ProjectConfig, file_path: String) -> Result<String, String> {
    let json = serde_json::to_string_pretty(&config)
        .map_err(|e| format!("Failed serializing profile: {}", e))?;
    fs::write(&file_path, json).map_err(|e| format!("Failed writing profile: {}", e))?;
    Ok(file_path)
}

#[tauri::command]
fn load_profile(file_path: String) -> Result<ProjectConfig, String> {
    let content =
        fs::read_to_string(&file_path).map_err(|e| format!("Failed reading profile: {}", e))?;
    serde_json::from_str(&content).map_err(|e| format!("Invalid profile JSON: {}", e))
}

#[tauri::command]
async fn start_build(
    app: AppHandle,
    state: State<'_, BuildState>,
    config: ProjectConfig,
) -> Result<String, String> {
    if state.is_running.swap(true, Ordering::SeqCst) {
        return Err("A build is already running.".into());
    }
    state.cancel_flag.store(false, Ordering::SeqCst);

    let cancel = Arc::clone(&state.cancel_flag);
    let running = Arc::clone(&state.is_running);

    let result = builder::run_build_pipeline(app, config, cancel).await;
    running.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
async fn master_iso_only(
    app: AppHandle,
    state: State<'_, BuildState>,
    config: ProjectConfig,
) -> Result<String, String> {
    if state.is_running.swap(true, Ordering::SeqCst) {
        return Err("A build is already running.".into());
    }
    state.cancel_flag.store(false, Ordering::SeqCst);

    let cancel = Arc::clone(&state.cancel_flag);
    let running = Arc::clone(&state.is_running);

    let result = builder::run_master_iso_only(app, config, cancel).await;
    running.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
fn cancel_build(state: State<'_, BuildState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}

#[tauri::command]
async fn synthesize_speech_wav(text: String) -> Result<String, String> {
    voice::synthesize_speech_wav(text).await
}

#[tauri::command]
fn restart_as_admin(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let exe = std::env::current_exe()
            .map_err(|e| format!("Failed resolving executable path: {}", e))?;

        Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process -FilePath $env:WINFORGE_EXE -Verb RunAs",
            ])
            .env("WINFORGE_EXE", exe.to_string_lossy().to_string())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed launching elevated WinForge: {}", e))?;

        app.exit(0);
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Err("Restart as Admin is only available on Windows.".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(BuildState::default())
        .invoke_handler(tauri::generate_handler![
            detect_environment,
            get_default_config,
            inspect_source,
            scan_monthly_updates,
            download_catalog_update,
            generate_artifacts,
            export_build_bundle,
            save_profile,
            load_profile,
            start_build,
            master_iso_only,
            cancel_build,
            synthesize_speech_wav,
            restart_as_admin,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WinForge Tauri application");
}

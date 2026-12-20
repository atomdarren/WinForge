use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    pub name: String,
    pub available: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub required_on_platform: bool,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostEnvironment {
    pub os: String,
    pub arch: String,
    pub is_elevated: bool,
    pub can_run_native_build: bool,
    pub tools: Vec<ToolStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WimIndexInfo {
    pub index: u32,
    pub name: String,
    pub description: String,
    pub architecture: String,
    pub version: String,
    pub size_bytes: u64,
    pub size_display: String,
    pub languages: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInspection {
    pub source_path: String,
    pub source_type: String, // "iso" | "wim" | "esd"
    pub image_file_inside: String,
    pub is_esd: bool,
    pub has_efi_boot: bool,
    pub has_bios_boot: bool,
    pub total_size_bytes: u64,
    pub indexes: Vec<WimIndexInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceConfig {
    pub source_path: String,
    pub source_type: String, // "iso" | "wim" | "esd"
    pub selected_index: u32,
    pub selected_edition_name: String,
    pub work_dir: String,
    pub export_compression: String, // "max" | "fast" | "none" | "recovery"
    pub convert_esd_to_wim: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnattendConfig {
    pub enabled: bool,
    pub bypass_tpm: bool,
    pub bypass_secure_boot: bool,
    pub bypass_ram: bool,
    pub bypass_cpu: bool,
    pub bypass_storage: bool,
    pub bypass_nro: bool,
    pub skip_eula: bool,
    pub skip_oobe_privacy: bool,
    pub skip_oobe_network: bool,
    pub create_local_user: bool,
    pub username: String,
    pub password: String,
    pub auto_logon: bool,
    pub computer_name: String,
    pub language: String,
    pub keyboard_layout: String,
    pub timezone: String,
    pub product_key: String,
    pub auto_select_edition: bool,
    pub disable_bitlocker: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebloatConfig {
    pub remove_appx_packages: Vec<String>,
    pub enable_features: Vec<String>,
    pub disable_features: Vec<String>,
    pub remove_onedrive: bool,
    pub remove_edge_shortcuts: bool,
    pub cleanup_component_store: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TweaksConfig {
    pub enabled_tweaks: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomAppEntry {
    pub id: String,
    pub name: String,
    pub installer_path: String,
    pub silent_args: String,
    pub run_phase: String, // "setupcomplete" | "firstlogon"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlipstreamConfig {
    pub driver_folders: Vec<String>,
    pub force_unsigned_drivers: bool,
    pub update_packages: Vec<String>,
    pub custom_apps: Vec<CustomAppEntry>,
    pub winget_packages: Vec<String>,
    pub custom_setup_complete: String,
    pub custom_first_logon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IsoOutputConfig {
    pub output_iso_path: String,
    pub volume_label: String,
    pub boot_mode: String, // "dual" | "uefi" | "bios"
    pub no_prompt_boot: bool,
    pub iso_engine: String, // "auto" | "oscdimg" | "xorriso"
    pub keep_work_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectConfig {
    pub project_name: String,
    pub preset_id: Option<String>,
    pub source: SourceConfig,
    pub unattend: UnattendConfig,
    pub debloat: DebloatConfig,
    pub tweaks: TweaksConfig,
    pub slipstream: SlipstreamConfig,
    pub output: IsoOutputConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedArtifacts {
    pub autounattend_xml: String,
    pub setup_complete_cmd: String,
    pub first_logon_ps1: String,
    pub offline_registry_ps1: String,
    pub build_script_ps1: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildProgressEvent {
    pub step_index: usize,
    pub total_steps: usize,
    pub step_id: String,
    pub step_label: String,
    pub percent: u8,
    pub status: String, // "running" | "completed" | "failed" | "cancelled"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildLogEvent {
    pub timestamp: String,
    pub level: String, // "info" | "cmd" | "success" | "warn" | "error"
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportBundleResult {
    pub output_dir: String,
    pub files: Vec<String>,
}

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use chrono::Local;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use crate::models::{BuildLogEvent, BuildProgressEvent, ExportBundleResult, ProjectConfig};
use crate::scripts::{
    generate_all_artifacts, generate_install_offline_apps_ps1, generate_master_iso_ps1,
    generate_stage_offline_payloads_ps1,
};

fn emit_log(app: &AppHandle, level: &str, message: impl Into<String>) {
    let evt = BuildLogEvent {
        timestamp: Local::now().format("%H:%M:%S").to_string(),
        level: level.to_string(),
        message: message.into(),
    };
    let _ = app.emit("build://log", evt);
}

fn emit_progress(
    app: &AppHandle,
    step_index: usize,
    total_steps: usize,
    step_id: &str,
    step_label: &str,
    percent: u8,
    status: &str,
) {
    let evt = BuildProgressEvent {
        step_index,
        total_steps,
        step_id: step_id.to_string(),
        step_label: step_label.to_string(),
        percent,
        status: status.to_string(),
    };
    let _ = app.emit("build://progress", evt);
}

async fn run_streaming_cmd(
    app: &AppHandle,
    cancel: &Arc<AtomicBool>,
    program: &str,
    args: &[String],
) -> Result<(), String> {
    emit_log(app, "cmd", format!("$ {} {}", program, args.join(" ")));

    let mut child = Command::new(program)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch '{}': {}", program, e))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let app_out = app.clone();
    let out_task = tokio::spawn(async move {
        if let Some(stream) = stdout {
            let mut reader = BufReader::new(stream);
            let mut buf = Vec::with_capacity(512);
            let mut last_bucket: i32 = -1;
            loop {
                buf.clear();
                match reader.read_until(b'\n', &mut buf).await {
                    Ok(0) => break,
                    Ok(_) => {
                        let line = String::from_utf8_lossy(&buf);
                        let trimmed = line.trim();
                        if trimmed.is_empty() {
                            continue;
                        }
                        // Detect live build stage headers (`==> [N/8] ...`) and emit structured progress events
                        if let Some(rest) = trimmed.strip_prefix("==> [") {
                            if let Some((nums, label_part)) = rest.split_once(']') {
                                if let Some((n_str, tot_str)) = nums.split_once('/') {
                                    if let (Ok(step_n), Ok(tot_n)) =
                                        (n_str.parse::<usize>(), tot_str.parse::<usize>())
                                    {
                                        let label = label_part.trim();
                                        let pct: u8 = match step_n {
                                            1 => 8,
                                            2 => 16,
                                            3 => 28,
                                            4 => 42,
                                            5 => 56,
                                            6 => 76,
                                            7 => 85,
                                            8 => 94,
                                            _ => 50,
                                        };
                                        emit_progress(
                                            &app_out,
                                            step_n,
                                            tot_n,
                                            &format!("stage-{}", step_n),
                                            &format!("Phase {}/{}: {}", step_n, tot_n, label),
                                            pct,
                                            "running",
                                        );
                                    }
                                }
                            }
                        }
                        // Collapse noisy DISM progress bar frames (`[==== 23.0% ====]`) to 10% intervals
                        if trimmed.starts_with('[') && trimmed.ends_with(']') && trimmed.contains('%') {
                            let pct_num: Option<f32> = trimmed
                                .split('%')
                                .next()
                                .and_then(|lhs| {
                                    let digits: String = lhs
                                        .chars()
                                        .rev()
                                        .take_while(|c| c.is_ascii_digit() || *c == '.')
                                        .collect::<String>()
                                        .chars()
                                        .rev()
                                        .collect();
                                    digits.parse::<f32>().ok()
                                });
                            if let Some(p) = pct_num {
                                let bucket = (p / 10.0).floor() as i32;
                                if bucket == last_bucket {
                                    continue;
                                }
                                last_bucket = bucket;
                            }
                        } else {
                            last_bucket = -1;
                        }
                        emit_log(&app_out, "info", trimmed);
                    }
                    Err(_) => break,
                }
            }
        }
    });

    let app_err = app.clone();
    let err_task = tokio::spawn(async move {
        if let Some(stream) = stderr {
            let mut reader = BufReader::new(stream);
            let mut buf = Vec::with_capacity(512);
            loop {
                buf.clear();
                match reader.read_until(b'\n', &mut buf).await {
                    Ok(0) => break,
                    Ok(_) => {
                        let line = String::from_utf8_lossy(&buf);
                        let trimmed = line.trim();
                        if !trimmed.is_empty() {
                            emit_log(&app_err, "warn", trimmed);
                        }
                    }
                    Err(_) => break,
                }
            }
        }
    });

    loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill().await;
            return Err("Build cancelled by user.".into());
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                let _ = out_task.await;
                let _ = err_task.await;
                if status.success() {
                    return Ok(());
                }
                return Err(format!("Command '{}' exited with status {}", program, status));
            }
            Ok(None) => {
                tokio::time::sleep(std::time::Duration::from_millis(120)).await;
            }
            Err(e) => return Err(format!("Error waiting for '{}': {}", program, e)),
        }
    }
}

/// Writes the complete generated bundle (`autounattend.xml`, `office-config.xml`, `SetupComplete.cmd`,
/// `FirstLogon.ps1`, `install-offline-apps.ps1`, `stage-offline-payloads.ps1`, `offline-registry.ps1`,
/// `master-iso.ps1`, `build-iso.ps1`, and `profile.json`) to a directory.
pub fn export_bundle_to_dir(
    cfg: &ProjectConfig,
    target_dir: &str,
) -> Result<ExportBundleResult, String> {
    let dir = PathBuf::from(target_dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create export directory: {}", e))?;

    let artifacts = generate_all_artifacts(cfg);
    let install_offline_apps = generate_install_offline_apps_ps1();
    let stage_offline = generate_stage_offline_payloads_ps1(cfg);
    let master_iso = generate_master_iso_ps1(cfg);
    let profile_json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed to serialize profile JSON: {}", e))?;

    let entries = [
        ("autounattend.xml", artifacts.autounattend_xml),
        ("office-config.xml", artifacts.office_config_xml),
        ("SetupComplete.cmd", artifacts.setup_complete_cmd),
        ("FirstLogon.ps1", artifacts.first_logon_ps1),
        ("install-offline-apps.ps1", install_offline_apps),
        ("stage-offline-payloads.ps1", stage_offline),
        ("offline-registry.ps1", artifacts.offline_registry_ps1),
        ("master-iso.ps1", master_iso),
        ("build-iso.ps1", artifacts.build_script_ps1),
        ("profile.json", profile_json),
    ];

    let mut written = Vec::new();
    for (filename, content) in entries {
        let p = dir.join(filename);
        fs::write(&p, content).map_err(|e| format!("Failed writing {}: {}", filename, e))?;
        written.push(p.display().to_string());
    }

    Ok(ExportBundleResult {
        output_dir: dir.display().to_string(),
        files: written,
    })
}

/// Stages offline payloads (autounattend.xml, Office 365 offline payload, bundled Winget apps)
/// and masters a bootable `.iso` directly from an already-extracted `<workDir>\iso` directory
/// without re-running ISO extraction, DISM servicing, or WIM/ESD compression!
pub async fn run_master_iso_only(
    app: AppHandle,
    cfg: ProjectConfig,
    cancel: Arc<AtomicBool>,
) -> Result<String, String> {
    let work_dir = PathBuf::from(&cfg.source.work_dir);
    let iso_extract = work_dir.join("iso");
    if !iso_extract.exists() {
        return Err(format!(
            "No extracted ISO workspace found at '{}'. Run a full build first.",
            iso_extract.display()
        ));
    }

    let bundle_dir = work_dir.join("bundle");
    export_bundle_to_dir(&cfg, &bundle_dir.to_string_lossy())?;

    emit_progress(
        &app,
        8,
        8,
        "master-only",
        "Phase 8/8: Staging offline Office 365 / apps & mastering bootable ISO",
        88,
        "running",
    );
    emit_log(
        &app,
        "info",
        format!(
            "Staging offline payloads & mastering ISO directly from {}",
            iso_extract.display()
        ),
    );

    #[cfg(target_os = "windows")]
    {
        let stage_script = bundle_dir.join("stage-offline-payloads.ps1");
        let stage_args = vec![
            "-NoProfile".into(),
            "-ExecutionPolicy".into(),
            "Bypass".into(),
            "-File".into(),
            stage_script.display().to_string(),
        ];
        if let Err(err) = run_streaming_cmd(&app, &cancel, "powershell.exe", &stage_args).await {
            let status = if cancel.load(Ordering::Relaxed) { "cancelled" } else { "failed" };
            emit_log(&app, "error", &err);
            emit_progress(&app, 8, 8, "error", &err, 88, status);
            return Err(err);
        }

        let master_script = bundle_dir.join("master-iso.ps1");
        let master_args = vec![
            "-NoProfile".into(),
            "-ExecutionPolicy".into(),
            "Bypass".into(),
            "-File".into(),
            master_script.display().to_string(),
        ];
        match run_streaming_cmd(&app, &cancel, "powershell.exe", &master_args).await {
            Ok(()) => {
                emit_progress(&app, 8, 8, "done", "Custom ISO created", 100, "completed");
                emit_log(&app, "success", format!("ISO ready: {}", cfg.output.output_iso_path));
                return Ok(cfg.output.output_iso_path);
            }
            Err(err) => {
                let status = if cancel.load(Ordering::Relaxed) { "cancelled" } else { "failed" };
                emit_log(&app, "error", &err);
                emit_progress(&app, 8, 8, "error", &err, 94, status);
                return Err(err);
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = cancel;
        Err("Master ISO Only is supported on Windows hosts.".into())
    }
}

/// Runs the native ISO/WIM build pipeline on the host OS, streaming real-time progress and logs.
pub async fn run_build_pipeline(
    app: AppHandle,
    cfg: ProjectConfig,
    cancel: Arc<AtomicBool>,
) -> Result<String, String> {
    let total_steps = 7;

    emit_progress(&app, 0, total_steps, "validate", "Validating configuration & workspace", 5, "running");
    emit_log(&app, "info", format!("Starting WinForge build for project '{}'", cfg.project_name));

    if cfg.source.source_path.trim().is_empty() || !Path::new(&cfg.source.source_path).exists() {
        let msg = format!("Source ISO/WIM file not found: '{}'", cfg.source.source_path);
        emit_log(&app, "error", &msg);
        emit_progress(&app, 0, total_steps, "validate", "Source file missing", 5, "failed");
        return Err(msg);
    }

    let work_dir = PathBuf::from(&cfg.source.work_dir);
    let bundle_dir = work_dir.join("bundle");
    export_bundle_to_dir(&cfg, &bundle_dir.to_string_lossy())?;
    emit_log(&app, "success", format!("Generated build bundle in {}", bundle_dir.display()));

    #[cfg(target_os = "windows")]
    {
        let script_path = bundle_dir.join("build-iso.ps1");
        emit_progress(
            &app,
            1,
            total_steps,
            "execute",
            "Running elevated DISM + oscdimg build pipeline",
            25,
            "running",
        );

        let args = vec![
            "-NoProfile".into(),
            "-ExecutionPolicy".into(),
            "Bypass".into(),
            "-File".into(),
            script_path.display().to_string(),
        ];

        match run_streaming_cmd(&app, &cancel, "powershell.exe", &args).await {
            Ok(()) => {
                emit_progress(&app, total_steps, total_steps, "done", "Custom ISO created", 100, "completed");
                emit_log(
                    &app,
                    "success",
                    format!("Build complete: {}", cfg.output.output_iso_path),
                );
                return Ok(cfg.output.output_iso_path);
            }
            Err(err) => {
                let status = if cancel.load(Ordering::Relaxed) {
                    "cancelled"
                } else {
                    "failed"
                };
                emit_log(&app, "error", &err);
                emit_progress(&app, 1, total_steps, "execute", &err, 25, status);
                return Err(err);
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        // Cross-platform pipeline using 7z + wimlib-imagex + xorriso (injects autounattend & $OEM$, exports edition).
        let iso_extract = work_dir.join("iso");
        fs::create_dir_all(&iso_extract)
            .map_err(|e| format!("Failed creating extract folder: {}", e))?;

        emit_progress(&app, 1, total_steps, "extract", "Extracting ISO via 7z", 20, "running");
        run_streaming_cmd(
            &app,
            &cancel,
            "7z",
            &[
                "x".into(),
                "-y".into(),
                format!("-o{}", iso_extract.display()),
                cfg.source.source_path.clone(),
            ],
        )
        .await?;

        emit_progress(&app, 2, total_steps, "wim", "Exporting edition index via wimlib-imagex", 45, "running");
        let src_wim = iso_extract.join("sources").join("install.wim");
        let src_esd = iso_extract.join("sources").join("install.esd");
        let active_img = if src_wim.exists() { src_wim.clone() } else { src_esd.clone() };
        let out_img = if cfg.source.export_compression == "recovery" {
            iso_extract.join("sources").join("install.esd")
        } else {
            iso_extract.join("sources").join("install.wim")
        };
        let temp_img = work_dir.join("exported.wim");
        let compress = match cfg.source.export_compression.as_str() {
            "none" => "none",
            "fast" => "XPRESS",
            "recovery" => "LZMS",
            _ => "LZX",
        };
        let mut wim_args = vec![
            "export".into(),
            active_img.display().to_string(),
            cfg.source.selected_index.max(1).to_string(),
            temp_img.display().to_string(),
            format!("--compress={}", compress),
        ];
        if cfg.source.export_compression == "recovery" {
            wim_args.push("--solid".into());
        }
        run_streaming_cmd(&app, &cancel, "wimlib-imagex", &wim_args).await?;
        let _ = fs::remove_file(&src_wim);
        let _ = fs::remove_file(&src_esd);
        fs::rename(&temp_img, &out_img)
            .map_err(|e| format!("Failed moving exported WIM/ESD: {}", e))?;

        emit_progress(&app, 4, total_steps, "inject", "Injecting autounattend.xml & $OEM$ scripts", 70, "running");
        if cfg.unattend.enabled {
            fs::copy(bundle_dir.join("autounattend.xml"), iso_extract.join("autounattend.xml"))
                .map_err(|e| format!("Failed copying autounattend.xml: {}", e))?;
        }
        let oem_scripts = iso_extract.join("sources/$OEM$/$$/Setup/Scripts");
        let oem_apps = iso_extract.join("sources/$OEM$/$$/Setup/Apps");
        fs::create_dir_all(&oem_scripts).map_err(|e| e.to_string())?;
        fs::create_dir_all(&oem_apps).map_err(|e| e.to_string())?;
        fs::copy(bundle_dir.join("SetupComplete.cmd"), oem_scripts.join("SetupComplete.cmd"))
            .map_err(|e| e.to_string())?;
        fs::copy(bundle_dir.join("FirstLogon.ps1"), oem_scripts.join("FirstLogon.ps1"))
            .map_err(|e| e.to_string())?;

        for app_entry in &cfg.slipstream.custom_apps {
            let p = Path::new(&app_entry.installer_path);
            if p.exists() {
                if let Some(name) = p.file_name() {
                    let _ = fs::copy(p, oem_apps.join(name));
                }
            }
        }

        emit_log(
            &app,
            "warn",
            "Note: Offline DISM Appx/driver/registry servicing requires Windows. Exported build-iso.ps1 for full Windows DISM servicing.",
        );

        emit_progress(&app, 6, total_steps, "iso", "Mastering bootable ISO via xorriso", 88, "running");
        let out_iso = PathBuf::from(&cfg.output.output_iso_path);
        if let Some(parent) = out_iso.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }

        let efi_rel = if cfg.output.no_prompt_boot
            && iso_extract.join("efi/microsoft/boot/efisys_noprompt.bin").exists()
        {
            "efi/microsoft/boot/efisys_noprompt.bin"
        } else {
            "efi/microsoft/boot/efisys.bin"
        };

        run_streaming_cmd(
            &app,
            &cancel,
            "xorriso",
            &[
                "-as".into(),
                "mkisofs".into(),
                "-iso-level".into(),
                "3".into(),
                "-full-iso9660-filenames".into(),
                "-UDF".into(),
                "-V".into(),
                cfg.output.volume_label.clone(),
                "-b".into(),
                "boot/etfsboot.com".into(),
                "-no-emul-boot".into(),
                "-boot-load-size".into(),
                "8".into(),
                "-eltorito-alt-boot".into(),
                "-e".into(),
                efi_rel.into(),
                "-no-emul-boot".into(),
                "-o".into(),
                out_iso.display().to_string(),
                iso_extract.display().to_string(),
            ],
        )
        .await?;

        emit_progress(&app, total_steps, total_steps, "done", "Custom ISO created", 100, "completed");
        emit_log(&app, "success", format!("Custom ISO ready: {}", out_iso.display()));
        Ok(out_iso.display().to_string())
    }
}

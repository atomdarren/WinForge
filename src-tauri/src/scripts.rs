use std::path::Path;

use crate::models::{GeneratedArtifacts, ProjectConfig};
use crate::office::generate_office_config_xml_for_lang;
use crate::presets::tweak_registry_ops;
use crate::unattend::generate_autounattend_xml;

fn ps_escape(s: &str) -> String {
    s.replace('\'', "''")
}

/// Generates `sources\$OEM$\$$\Setup\Scripts\SetupComplete.cmd` (runs as SYSTEM before first login).
pub fn generate_setup_complete_cmd(cfg: &ProjectConfig) -> String {
    let mut lines = vec![
        "@echo off".to_string(),
        "setlocal EnableDelayedExpansion".to_string(),
        "echo [WinForge] Running SetupComplete.cmd >> \"%SystemRoot%\\Panther\\WinForge.log\""
            .to_string(),
        String::new(),
    ];

    if cfg.debloat.remove_onedrive {
        lines.push("rem Remove OneDrive setup stub".into());
        lines.push(
            "if exist \"%SystemRoot%\\SysWOW64\\OneDriveSetup.exe\" del /f /q \"%SystemRoot%\\SysWOW64\\OneDriveSetup.exe\""
                .into(),
        );
        lines.push(
            "if exist \"%SystemRoot%\\System32\\OneDriveSetup.exe\" del /f /q \"%SystemRoot%\\System32\\OneDriveSetup.exe\""
                .into(),
        );
        lines.push(String::new());
    }

    if cfg.debloat.remove_edge_shortcuts {
        lines.push("rem Remove Public Desktop Edge shortcuts".into());
        lines.push("del /f /q \"%Public%\\Desktop\\Microsoft Edge.lnk\" 2>nul".into());
        lines.push(String::new());
    }

    if cfg.tweaks.enabled_tweaks.iter().any(|t| t == "disable_widgets") {
        lines.push("rem Apply Widgets policy as SYSTEM (avoids offline TrustedInstaller ACL lock)".into());
        lines.push("reg add \"HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh\" /v AllowNewsAndInterests /t REG_DWORD /d 0 /f >nul 2>&1".into());
        lines.push(String::new());
    }

    if cfg.office.enabled && cfg.office.install_mode == "offline_iso" {
        lines.push(format!(
            "rem Install Microsoft 365 Apps 100%% OFFLINE from ISO payload ({}, licensing: {})",
            cfg.office.product_id, cfg.office.licensing_mode
        ));
        lines.push(
            "if exist \"%SystemRoot%\\Setup\\Office\\setup.exe\" (".into(),
        );
        lines.push(
            "  echo [WinForge] Installing Microsoft 365 offline via ODT >> \"%SystemRoot%\\Panther\\WinForge.log\""
                .into(),
        );
        lines.push("  pushd \"%SystemRoot%\\Setup\\Office\"".into());
        lines.push("  setup.exe /configure office-config.xml".into());
        lines.push("  popd".into());
        lines.push(")".into());
        lines.push(String::new());
    }

    if cfg.slipstream.bundle_winget_offline && !cfg.slipstream.winget_packages.is_empty() {
        lines.push("rem Install offline pre-downloaded Winget applications silently".into());
        lines.push("if exist \"%SystemRoot%\\Setup\\Scripts\\install-offline-apps.ps1\" (".into());
        lines.push("  echo [WinForge] Installing offline bundled applications >> \"%SystemRoot%\\Panther\\WinForge.log\"".into());
        lines.push("  powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%SystemRoot%\\Setup\\Scripts\\install-offline-apps.ps1\"".into());
        lines.push(")".into());
        lines.push(String::new());
    }

    let setup_apps: Vec<_> = cfg
        .slipstream
        .custom_apps
        .iter()
        .filter(|a| a.run_phase == "setupcomplete")
        .collect();

    if !setup_apps.is_empty() {
        lines.push("rem Install staged silent applications".into());
        for app in setup_apps {
            let filename = Path::new(&app.installer_path)
                .file_name()
                .and_then(|f| f.to_str())
                .unwrap_or("installer.exe");
            let lower = filename.to_ascii_lowercase();
            lines.push(format!(
                "echo [WinForge] Installing {} >> \"%SystemRoot%\\Panther\\WinForge.log\"",
                app.name
            ));
            if lower.ends_with(".msi") {
                let args = if app.silent_args.trim().is_empty() {
                    "/qn /norestart"
                } else {
                    app.silent_args.trim()
                };
                lines.push(format!(
                    "msiexec.exe /i \"%SystemRoot%\\Setup\\Apps\\{}\" {}",
                    filename, args
                ));
            } else if lower.ends_with(".ps1") {
                lines.push(format!(
                    "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%SystemRoot%\\Setup\\Apps\\{}\"",
                    filename
                ));
            } else {
                let args = app.silent_args.trim();
                lines.push(format!(
                    "start /wait \"\" \"%SystemRoot%\\Setup\\Apps\\{}\" {}",
                    filename, args
                ));
            }
        }
        lines.push(String::new());
    }

    if !cfg.slipstream.custom_setup_complete.trim().is_empty() {
        lines.push("rem User custom SetupComplete commands".into());
        lines.push(cfg.slipstream.custom_setup_complete.trim().to_string());
        lines.push(String::new());
    }

    lines.push(
        "echo [WinForge] SetupComplete finished. >> \"%SystemRoot%\\Panther\\WinForge.log\"".into(),
    );
    lines.push("exit /b 0".into());
    lines.join("\r\n")
}

/// Generates `sources\$OEM$\$$\Setup\Scripts\FirstLogon.ps1` (runs in user session on first boot).
pub fn generate_first_logon_ps1(cfg: &ProjectConfig) -> String {
    let mut lines = vec![
        "# Generated by WinForge Custom Windows ISO & WIM Creator".to_string(),
        "$ErrorActionPreference = 'Continue'".to_string(),
        "$Log = Join-Path $env:LOCALAPPDATA 'WinForge-FirstLogon.log'".to_string(),
        "Start-Transcript -Path $Log -Append | Out-Null".to_string(),
        "Write-Host '[WinForge] Starting first-logon customization...'".to_string(),
        String::new(),
    ];

    if !cfg.debloat.remove_appx_packages.is_empty() {
        lines.push("# Safety pass: remove residual user-scoped Appx packages".into());
        let quoted: Vec<String> = cfg
            .debloat
            .remove_appx_packages
            .iter()
            .map(|p| format!("'{}'", ps_escape(p)))
            .collect();
        lines.push(format!("$BloatPackages = @(\n  {}\n)", quoted.join(",\n  ")));
        lines.push("foreach ($pkg in $BloatPackages) {".into());
        lines.push(
            "  Get-AppxPackage -Name \"*$pkg*\" | Remove-AppxPackage -ErrorAction SilentlyContinue"
                .into(),
        );
        lines.push("}".into());
        lines.push(String::new());
    }

    if cfg.office.enabled && cfg.office.install_mode != "offline_iso" {
        lines.push(format!(
            "# Install Microsoft 365 Apps online via official ODT ({}, mode: {})",
            cfg.office.product_id, cfg.office.licensing_mode
        ));
        lines.push("$OfficeDir = Join-Path $env:SystemRoot 'Setup\\Office'".into());
        lines.push("$OfficeXml = Join-Path $OfficeDir 'office-config.xml'".into());
        lines.push("if (Test-Path $OfficeXml) {".into());
        lines.push("  Write-Host '[WinForge] Downloading Microsoft Office Deployment Tool (setup.exe)...'".into());
        lines.push("  $OdtWork = Join-Path $env:TEMP 'WinForgeODT'".into());
        lines.push("  New-Item -ItemType Directory -Force -Path $OdtWork | Out-Null".into());
        lines.push("  try {".into());
        lines.push("    $ProgressPreference = 'SilentlyContinue'".into());
        lines.push("    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12".into());
        lines.push("    $setupExe = Join-Path $OdtWork 'setup.exe'".into());
        lines.push("    try { Invoke-WebRequest -UseBasicParsing -Uri 'https://officecdn.microsoft.com/pr/wsus/setup.exe' -OutFile $setupExe } catch {}".into());
        lines.push("    if (-not ((Test-Path $setupExe) -and (Get-Item $setupExe).Length -gt 500KB)) {".into());
        lines.push("      $page = Invoke-WebRequest -UseBasicParsing -Uri 'https://www.microsoft.com/en-us/download/details.aspx?id=49117'".into());
        lines.push("      $odtUrl = ([regex]::Match($page.Content, 'https://download\\.microsoft\\.com/download/[^\"''\\s]+officedeploymenttool[^\"''\\s]+\\.exe')).Value".into());
        lines.push("      if ($odtUrl) {".into());
        lines.push("        $odtInstaller = Join-Path $OdtWork 'odt.exe'".into());
        lines.push("        Invoke-WebRequest -UseBasicParsing -Uri $odtUrl -OutFile $odtInstaller".into());
        lines.push("        Start-Process -FilePath $odtInstaller -ArgumentList \"/extract:`\"$OdtWork`\" /quiet\" -Wait".into());
        lines.push("      }".into());
        lines.push("    }".into());
        lines.push("    if ((Test-Path $setupExe) -and (Get-Item $setupExe).Length -gt 500KB) {".into());
        lines.push("      Write-Host '[WinForge] Installing Microsoft 365 Apps silently...'".into());
        lines.push("      Start-Process -FilePath $setupExe -ArgumentList \"/configure `\"$OfficeXml`\"\" -Wait".into());
        lines.push("    } else {".into());
        lines.push("      Write-Warning '[WinForge] Could not download ODT setup.exe; ensure internet access is active.'".into());
        lines.push("    }".into());
        lines.push("  } catch {".into());
        lines.push("    Write-Warning \"[WinForge] Microsoft 365 online install failed: $_\"".into());
        lines.push("  }".into());
        lines.push("}".into());
        lines.push(String::new());
    }

    let first_logon_apps: Vec<_> = cfg
        .slipstream
        .custom_apps
        .iter()
        .filter(|a| a.run_phase != "setupcomplete")
        .collect();

    if !first_logon_apps.is_empty() {
        lines.push("# Install First-Logon custom applications".into());
        for app in first_logon_apps {
            let filename = Path::new(&app.installer_path)
                .file_name()
                .and_then(|f| f.to_str())
                .unwrap_or("installer.exe");
            lines.push(format!(
                "Write-Host '[WinForge] Installing {}...'",
                ps_escape(&app.name)
            ));
            lines.push(format!(
                "$p = Join-Path $env:SystemRoot 'Setup\\Apps\\{}'",
                ps_escape(filename)
            ));
            lines.push(format!(
                "if (Test-Path $p) {{ Start-Process -FilePath $p -ArgumentList '{}' -Wait }}",
                ps_escape(app.silent_args.trim())
            ));
        }
        lines.push(String::new());
    }

    if !cfg.slipstream.winget_packages.is_empty() {
        lines.push("# Install remaining Winget applications (skips apps already installed offline during SetupComplete)".into());
        let quoted: Vec<String> = cfg
            .slipstream
            .winget_packages
            .iter()
            .map(|id| format!("'{}'", ps_escape(id)))
            .collect();
        lines.push(format!("$WingetIds = @({})", quoted.join(", ")));
        lines.push("$OfflineRoot = Join-Path $env:SystemRoot 'Setup\\WingetApps'".into());
        lines.push("$Remaining = @()".into());
        lines.push("foreach ($id in $WingetIds) {".into());
        lines.push("  $safe = ($id -replace '[^A-Za-z0-9._-]', '_')".into());
        lines.push("  if (Test-Path (Join-Path (Join-Path $OfflineRoot $safe) '.installed')) {".into());
        lines.push("    Write-Host \"[WinForge] Already installed offline from ISO: $id\"".into());
        lines.push("  } else { $Remaining += $id }".into());
        lines.push("}".into());
        lines.push("if ($Remaining.Count -gt 0) {".into());
        lines.push("  if (Get-Command winget -ErrorAction SilentlyContinue) {".into());
        lines.push("    foreach ($id in $Remaining) {".into());
        lines.push("      Write-Host \"[WinForge] winget install $id\"".into());
        lines.push("      winget install --id $id -e --silent --accept-package-agreements --accept-source-agreements".into());
        lines.push("    }".into());
        lines.push("  } else {".into());
        lines.push("    Write-Warning '[WinForge] winget not available yet; skipping remaining online winget installs.'".into());
        lines.push("  }".into());
        lines.push("}".into());
        lines.push(String::new());
    }

    if !cfg.slipstream.custom_first_logon.trim().is_empty() {
        lines.push("# User custom FirstLogon script".into());
        lines.push(cfg.slipstream.custom_first_logon.trim().to_string());
        lines.push(String::new());
    }

    lines.push("Write-Host '[WinForge] First-logon tasks complete.'".into());
    lines.push("Stop-Transcript | Out-Null".into());
    lines.join("\n")
}

/// Generates offline WIM registry hive patching script (`reg load` -> `reg add` -> `reg unload`).
pub fn generate_offline_registry_ps1(cfg: &ProjectConfig) -> String {
    let mut lines = vec![
        "param([Parameter(Mandatory=$true)][string]$MountDir)".to_string(),
        "$ErrorActionPreference = 'Stop'".to_string(),
        "Write-Host \"[WinForge] Loading offline registry hives from $MountDir...\"".to_string(),
        String::new(),
        "function Invoke-RegLoad([string]$CmdLine) {".to_string(),
        "  $p = Start-Process -FilePath 'reg.exe' -ArgumentList $CmdLine -NoNewWindow -Wait -PassThru".to_string(),
        "  if ($p.ExitCode -ne 0) { throw \"reg.exe load failed (exit $($p.ExitCode)): $CmdLine\" }".to_string(),
        "}".to_string(),
        "function Invoke-RegTweak([string]$CmdLine) {".to_string(),
        "  $p = Start-Process -FilePath 'reg.exe' -ArgumentList $CmdLine -NoNewWindow -Wait -PassThru".to_string(),
        "  if ($p.ExitCode -ne 0) { Write-Warning \"[WinForge] Skipped protected offline key (will apply at SetupComplete as SYSTEM): $CmdLine\" }".to_string(),
        "}".to_string(),
        String::new(),
        "Invoke-RegLoad \"load HKLM\\WIM_SOFTWARE `\"$MountDir\\Windows\\System32\\config\\SOFTWARE`\"\"".to_string(),
        "Invoke-RegLoad \"load HKLM\\WIM_SYSTEM `\"$MountDir\\Windows\\System32\\config\\SYSTEM`\"\"".to_string(),
        "Invoke-RegLoad \"load HKLM\\WIM_DEFAULT `\"$MountDir\\Users\\Default\\NTUSER.DAT`\"\"".to_string(),
        String::new(),
        "try {".to_string(),
    ];

    if cfg.debloat.remove_onedrive {
        lines.push("  # Remove OneDriveSetup from Default User Run key (ignore if already absent)".into());
        lines.push(
            "  Start-Process -FilePath 'reg.exe' -ArgumentList 'delete \"HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\" /v OneDriveSetup /f' -NoNewWindow -Wait | Out-Null".into(),
        );
    }

    for tweak_id in &cfg.tweaks.enabled_tweaks {
        let ops = tweak_registry_ops(tweak_id);
        if ops.is_empty() {
            continue;
        }
        lines.push(format!("  # Tweak: {}", tweak_id));
        for op in ops {
            let full_key = format!("HKLM\\WIM_{}\\{}", op.hive, op.key);
            if op.name.is_empty() {
                lines.push(format!(
                    "  Invoke-RegTweak 'add \"{}\" /ve /t {} /d \"{}\" /f'",
                    full_key, op.reg_type, op.value
                ));
            } else {
                lines.push(format!(
                    "  Invoke-RegTweak 'add \"{}\" /v \"{}\" /t {} /d \"{}\" /f'",
                    full_key, op.name, op.reg_type, op.value
                ));
            }
        }
    }

    lines.push("} finally {".into());
    lines.push("  [GC]::Collect()".into());
    lines.push("  Start-Sleep -Seconds 2".into());
    lines.push("  Start-Process -FilePath 'reg.exe' -ArgumentList 'unload HKLM\\WIM_DEFAULT'  -NoNewWindow -Wait | Out-Null".into());
    lines.push("  Start-Process -FilePath 'reg.exe' -ArgumentList 'unload HKLM\\WIM_SYSTEM'   -NoNewWindow -Wait | Out-Null".into());
    lines.push("  Start-Process -FilePath 'reg.exe' -ArgumentList 'unload HKLM\\WIM_SOFTWARE' -NoNewWindow -Wait | Out-Null".into());
    lines.push("  Write-Host '[WinForge] Offline registry hives unloaded cleanly.'".into());
    lines.push("}".into());

    lines.join("\n")
}

/// Generates a complete, self-contained Windows PowerShell ISO/WIM build script (`build-iso.ps1`).
pub fn generate_build_script_ps1(cfg: &ProjectConfig) -> String {
    let source_path = if cfg.source.source_path.trim().is_empty() {
        r"C:\ISOs\Win11_24H2_English_x64.iso"
    } else {
        cfg.source.source_path.trim()
    };
    let work_dir = if cfg.source.work_dir.trim().is_empty() {
        r"C:\WinForgeWork"
    } else {
        cfg.source.work_dir.trim()
    };
    let out_iso = if cfg.output.output_iso_path.trim().is_empty() {
        r"C:\WinForgeOutput\WinForge_Custom.iso"
    } else {
        cfg.output.output_iso_path.trim()
    };
    let vol_label = if cfg.output.volume_label.trim().is_empty() {
        "WINFORGE"
    } else {
        cfg.output.volume_label.trim()
    };
    let compress_flag = match cfg.source.export_compression.as_str() {
        "none" => "none",
        "fast" => "fast",
        "recovery" => "recovery",
        _ => "max",
    };

    let mut lines = vec![
        "#Requires -RunAsAdministrator".to_string(),
        format!(
            "# WinForge Custom Windows ISO & WIM Build Script - Project: {}",
            cfg.project_name
        ),
        "# Run in an elevated PowerShell 5.1/7+ terminal on Windows 10/11.".to_string(),
        "$ErrorActionPreference = 'Stop'".to_string(),
        String::new(),
        format!("$SourcePath  = '{}'", ps_escape(source_path)),
        format!("$WorkDir     = '{}'", ps_escape(work_dir)),
        "$IsoExtract  = Join-Path $WorkDir 'iso'".to_string(),
        "$MountDir    = Join-Path $WorkDir 'mount'".to_string(),
        "$ScratchDir  = Join-Path $WorkDir 'scratch'".to_string(),
        format!("$OutputIso   = '{}'", ps_escape(out_iso)),
        format!("$VolumeLabel = '{}'", ps_escape(vol_label)),
        format!("$ImageIndex  = {}", cfg.source.selected_index.max(1)),
        "$ScriptRoot  = Split-Path -Parent $MyInvocation.MyCommand.Path".to_string(),
        String::new(),
        "Write-Host '==> [1/8] Preparing workspace directories' -ForegroundColor Cyan".to_string(),
        "New-Item -ItemType Directory -Force -Path $IsoExtract, $MountDir, $ScratchDir, (Split-Path -Parent $OutputIso) | Out-Null".to_string(),
        String::new(),
        "Write-Host '==> [2/8] Extracting Windows ISO' -ForegroundColor Cyan".to_string(),
        "$disk = Mount-DiskImage -ImagePath $SourcePath -PassThru".to_string(),
        "try {".to_string(),
        "  $dl = ($disk | Get-Volume | Select-Object -First 1).DriveLetter".to_string(),
        "  if (-not $dl) { Start-Sleep -Milliseconds 500; $dl = ($disk | Get-Volume | Select-Object -First 1).DriveLetter }".to_string(),
        "  $drive = $dl + ':\\'".to_string(),
        "  robocopy $drive $IsoExtract /E /R:1 /W:1 /NFL /NDL | Out-Null".to_string(),
        "  if ($LASTEXITCODE -ge 8) { throw \"robocopy failed with exit code $LASTEXITCODE\" }".to_string(),
        "} finally {".to_string(),
        "  Dismount-DiskImage -ImagePath $SourcePath | Out-Null".to_string(),
        "}".to_string(),
        "Get-ChildItem -Path $IsoExtract -Recurse -File -Force | ForEach-Object { $_.IsReadOnly = $false }".to_string(),
        String::new(),
        "Write-Host '==> [3/8] Exporting selected edition index (and converting ESD -> WIM if needed)' -ForegroundColor Cyan".to_string(),
        "$SrcWim = Join-Path $IsoExtract 'sources\\install.wim'".to_string(),
        "$SrcEsd = Join-Path $IsoExtract 'sources\\install.esd'".to_string(),
        "$ActiveSource = if (Test-Path $SrcWim) { $SrcWim } else { $SrcEsd }".to_string(),
        "$WorkWim = Join-Path $WorkDir 'install_work.wim'".to_string(),
        "Remove-Item -Force -ErrorAction SilentlyContinue $WorkWim".to_string(),
        "& dism.exe /Export-Image \"/SourceImageFile:$ActiveSource\" \"/SourceIndex:$ImageIndex\" \"/DestinationImageFile:$WorkWim\" /Compress:max /CheckIntegrity".to_string(),
        "if ($LASTEXITCODE -ne 0) { throw \"DISM /Export-Image failed with exit code $LASTEXITCODE\" }".to_string(),
        "Remove-Item -Force -ErrorAction SilentlyContinue $SrcWim, $SrcEsd".to_string(),
        String::new(),
        "Write-Host '==> [4/8] Mounting WIM image via DISM' -ForegroundColor Cyan".to_string(),
        "& dism.exe /Mount-Wim \"/WimFile:$WorkWim\" /Index:1 \"/MountDir:$MountDir\"".to_string(),
        "if ($LASTEXITCODE -ne 0) { throw \"DISM /Mount-Wim failed with exit code $LASTEXITCODE\" }".to_string(),
        String::new(),
        "try {".to_string(),
        "  Write-Host '==> [5/8] Applying debloat, features, drivers, and monthly updates' -ForegroundColor Cyan".to_string(),
    ];

    if !cfg.debloat.remove_appx_packages.is_empty() {
        let quoted: Vec<String> = cfg
            .debloat
            .remove_appx_packages
            .iter()
            .map(|p| format!("'{}'", ps_escape(p)))
            .collect();
        lines.push(format!("  $RemoveAppx = @({})", quoted.join(", ")));
        lines.push("  $Provisioned = Get-AppxProvisionedPackage -Path $MountDir".into());
        lines.push("  foreach ($pattern in $RemoveAppx) {".into());
        lines.push("    $Provisioned | Where-Object { $_.DisplayName -like \"*$pattern*\" } | ForEach-Object {".into());
        lines.push("      Write-Host \"  Removing Appx: $($_.PackageName)\"".into());
        lines.push("      Remove-AppxProvisionedPackage -Path $MountDir -PackageName $_.PackageName | Out-Null".into());
        lines.push("    }".into());
        lines.push("  }".into());
    }

    for feat in &cfg.debloat.enable_features {
        if feat.eq_ignore_ascii_case("NetFx3") {
            lines.push("  $SxsDir = Join-Path $IsoExtract 'sources\\sxs'".into());
            lines.push("  if (Test-Path $SxsDir) {".into());
            lines.push("    & dism.exe \"/Image:$MountDir\" /Enable-Feature /FeatureName:NetFx3 /All /LimitAccess \"/Source:$SxsDir\" /NoRestart".into());
            lines.push("  } else {".into());
            lines.push("    & dism.exe \"/Image:$MountDir\" /Enable-Feature /FeatureName:NetFx3 /All /NoRestart".into());
            lines.push("  }".into());
        } else {
            lines.push(format!(
                "  & dism.exe \"/Image:$MountDir\" /Enable-Feature \"/FeatureName:{}\" /All /NoRestart",
                feat
            ));
        }
        lines.push(format!(
            "  if ($LASTEXITCODE -ne 0) {{ Write-Warning \"Enable-Feature {} returned exit code $LASTEXITCODE\" }}",
            feat
        ));
    }
    for feat in &cfg.debloat.disable_features {
        lines.push(format!(
            "  & dism.exe \"/Image:$MountDir\" /Disable-Feature \"/FeatureName:{}\" /Remove /NoRestart",
            feat
        ));
        lines.push(format!(
            "  if ($LASTEXITCODE -ne 0) {{ Write-Warning \"Disable-Feature {} skipped or not present (exit $LASTEXITCODE)\" }}",
            feat
        ));
    }

    for drv in &cfg.slipstream.driver_folders {
        let unsigned = if cfg.slipstream.force_unsigned_drivers {
            " /ForceUnsigned"
        } else {
            ""
        };
        lines.push(format!(
            "  & dism.exe \"/Image:$MountDir\" /Add-Driver \"/Driver:{}\" /Recurse{}",
            drv, unsigned
        ));
    }

    // Per Microsoft's checkpoint cumulative update servicing rules: if kb5043080 is queued alongside
    // a newer monthly cumulative MSU in the same list, skip calling /Add-Package directly on kb5043080
    // (DISM discovers it automatically from the folder if needed, and skips it on 25H2/26H2 images).
    let has_newer_msu = cfg
        .slipstream
        .update_packages
        .iter()
        .any(|p| !p.to_ascii_lowercase().contains("kb5043080"));

    for pkg in &cfg.slipstream.update_packages {
        if has_newer_msu && pkg.to_ascii_lowercase().contains("kb5043080") {
            lines.push(format!(
                "  Write-Host '  Skipping direct /Add-Package on checkpoint {} (auto-discovered by DISM if needed)'",
                ps_escape(pkg)
            ));
            continue;
        }
        let esc_pkg = ps_escape(pkg);
        lines.push(format!("  Unblock-File -Path '{}' -ErrorAction SilentlyContinue", esc_pkg));
        lines.push(format!(
            "  & dism.exe \"/Image:$MountDir\" \"/ScratchDir:$ScratchDir\" /Add-Package \"/PackagePath:{}\"",
            pkg
        ));
        lines.push("  if ($LASTEXITCODE -ne 0) {".into());
        lines.push(format!(
            "    Write-Warning \"Direct MSU /Add-Package returned exit $LASTEXITCODE for {}; retrying via clean TEMP + Add-WindowsPackage...\"",
            esc_pkg
        ));
        lines.push("    $env:TEMP = $ScratchDir; $env:TMP = $ScratchDir".into());
        lines.push(format!(
            "    Add-WindowsPackage -Path $MountDir -PackagePath '{}' -ScratchDirectory $ScratchDir -ErrorAction Stop | Out-Null",
            esc_pkg
        ));
        lines.push("  }".into());
    }

    lines.push(String::new());
    lines.push("  Write-Host '==> [6/8] Applying offline registry tweaks' -ForegroundColor Cyan".into());
    lines.push("  & (Join-Path $ScriptRoot 'offline-registry.ps1') -MountDir $MountDir".into());

    if cfg.debloat.cleanup_component_store {
        lines.push(
            "  & dism.exe \"/Image:$MountDir\" /Cleanup-Image /StartComponentCleanup /ResetBase"
                .into(),
        );
        lines.push(
            "  if ($LASTEXITCODE -ne 0) { Write-Warning \"StartComponentCleanup returned $LASTEXITCODE (expected if cumulative updates are pending online boot); continuing.\" }".into(),
        );
    }

    lines.push(String::new());
    lines.push("  Write-Host '==> [7/8] Committing WIM changes' -ForegroundColor Cyan".into());
    lines.push("  & dism.exe /Unmount-Wim \"/MountDir:$MountDir\" /Commit".into());
    lines.push("  if ($LASTEXITCODE -ne 0) { throw \"DISM /Unmount-Wim /Commit failed with exit code $LASTEXITCODE\" }".into());
    lines.push("} catch {".into());
    lines.push("  Write-Warning 'Build failed; discarding mounted WIM to leave host clean...'".into());
    lines.push("  & dism.exe /Unmount-Wim \"/MountDir:$MountDir\" /Discard".into());
    lines.push("  throw".into());
    lines.push("}".into());
    lines.push(String::new());

    if cfg.source.export_compression == "recovery" {
        lines.push("# Export final compressed install.esd (LZMS recovery compression)".into());
        lines.push("$FinalImage = Join-Path $IsoExtract 'sources\\install.esd'".into());
        lines.push("& dism.exe /Export-Image \"/SourceImageFile:$WorkWim\" /SourceIndex:1 \"/DestinationImageFile:$FinalImage\" /Compress:recovery /CheckIntegrity".into());
    } else {
        lines.push(format!(
            "# Optimize and export final install.wim (compress: {})",
            compress_flag
        ));
        lines.push("$FinalImage = Join-Path $IsoExtract 'sources\\install.wim'".into());
        lines.push(format!(
            "& dism.exe /Export-Image \"/SourceImageFile:$WorkWim\" /SourceIndex:1 \"/DestinationImageFile:$FinalImage\" /Compress:{} /CheckIntegrity",
            compress_flag
        ));
    }
    lines.push("if ($LASTEXITCODE -ne 0) { throw \"Final WIM/ESD export failed with exit code $LASTEXITCODE\" }".into());
    lines.push(String::new());

    lines.push("# Stage autounattend.xml, $OEM$ scripts, offline Microsoft 365, and bundled Winget apps into ISO tree".into());
    lines.push("& (Join-Path $ScriptRoot 'stage-offline-payloads.ps1') -IsoExtract $IsoExtract -WorkDir $WorkDir".into());

    lines.push(String::new());
    lines.push(
        "Write-Host '==> [8/8] Mastering bootable BIOS + UEFI ISO' -ForegroundColor Cyan".into(),
    );
    lines.push("& (Join-Path $ScriptRoot 'master-iso.ps1') -IsoExtract $IsoExtract -OutputIso $OutputIso -VolumeLabel $VolumeLabel".into());

    lines.join("\n")
}

/// Generates `install-offline-apps.ps1` (embedded inside `sources\$OEM$\$$\Setup\Scripts\`)
/// which installs every pre-downloaded Winget installer in `%SystemRoot%\Setup\WingetApps\`
/// silently and 100% OFFLINE during `SetupComplete.cmd` (before first desktop login).
pub fn generate_install_offline_apps_ps1() -> String {
    r##"# Generated by Atom IT WinForge - Offline Bundled App Installer (runs in SetupComplete as SYSTEM)
$ErrorActionPreference = 'Continue'
$LogFile = Join-Path $env:SystemRoot 'Panther\WinForge-OfflineApps.log'
Start-Transcript -Path $LogFile -Append | Out-Null

$Root = Join-Path $env:SystemRoot 'Setup\WingetApps'
if (-not (Test-Path $Root)) {
  Write-Host '[WinForge] No offline WingetApps directory found.'
  Stop-Transcript | Out-Null
  exit 0
}

foreach ($dir in Get-ChildItem -Path $Root -Directory | Sort-Object Name) {
  $marker = Join-Path $dir.FullName '.installed'
  if (Test-Path $marker) { continue }

  $installer = Get-ChildItem -Path $dir.FullName -File |
    Where-Object { $_.Extension -match '^\.(msi|exe|msix|appx|msixbundle|appxbundle)$' } |
    Sort-Object Length -Descending |
    Select-Object -First 1

  if (-not $installer) {
    Write-Warning "[WinForge] No installer binary found in $($dir.Name); skipping."
    continue
  }

  $yaml = Get-ChildItem -Path $dir.FullName -Filter '*.yaml' -File | Select-Object -First 1
  $silentArgs = ''
  $instType = ''
  if ($yaml) {
    $yamlText = Get-Content -Path $yaml.FullName -Raw -ErrorAction SilentlyContinue
    if ($yamlText -match '(?m)^\s*Silent:\s*([^\r\n]+)') {
      $silentArgs = $Matches[1].Trim().Trim('"').Trim("'")
    } elseif ($yamlText -match '(?m)^\s*SilentWithProgress:\s*([^\r\n]+)') {
      $silentArgs = $Matches[1].Trim().Trim('"').Trim("'")
    }
    if ($yamlText -match '(?m)^\s*InstallerType:\s*([^\r\n]+)') {
      $instType = $Matches[1].Trim().ToLowerInvariant()
    }
  }

  $ext = $installer.Extension.ToLowerInvariant()
  Write-Host "[WinForge] Installing offline app $($dir.Name) ($($installer.Name))..."
  $exitCode = 0

  try {
    if ($ext -eq '.msi') {
      $msiArgs = if ($silentArgs) { "/i `"$($installer.FullName)`" $silentArgs /norestart" } else { "/i `"$($installer.FullName)`" /qn /norestart ALLUSERS=1" }
      $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -NoNewWindow -Wait -PassThru
      $exitCode = $p.ExitCode
    } elseif ($ext -match '^\.(msix|appx|msixbundle|appxbundle)$') {
      Add-AppxProvisionedPackage -Online -PackagePath $installer.FullName -SkipLicense -ErrorAction Stop | Out-Null
      $exitCode = 0
    } else {
      if (-not $silentArgs) {
        if ($instType -eq 'inno') { $silentArgs = '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-' }
        elseif ($instType -eq 'burn' -or $instType -eq 'wix') { $silentArgs = '/quiet /norestart' }
        else { $silentArgs = '/S' }
      }
      $p = Start-Process -FilePath $installer.FullName -ArgumentList $silentArgs -NoNewWindow -Wait -PassThru
      $exitCode = $p.ExitCode
    }

    if ($exitCode -eq 0 -or $exitCode -eq 3010) {
      Set-Content -Path $marker -Value "OK (exit $exitCode)" -Encoding UTF8
      Write-Host "[WinForge] Installed $($dir.Name) successfully (exit $exitCode)."
    } else {
      Write-Warning "[WinForge] $($dir.Name) returned exit code $exitCode."
    }
  } catch {
    Write-Warning "[WinForge] Failed installing $($dir.Name): $_"
  }
}

Write-Host '[WinForge] Offline bundled app installation pass complete.'
Stop-Transcript | Out-Null
exit 0
"##
    .to_string()
}

/// Generates `stage-offline-payloads.ps1` (runs on the host PC during both Full Build and Master ISO Only)
/// to copy `autounattend.xml` / `$OEM$` scripts and download Microsoft 365 + selected Winget installers
/// offline directly into `<workDir>\iso\sources\$OEM$\$$\Setup\`.
pub fn generate_stage_offline_payloads_ps1(cfg: &ProjectConfig) -> String {
    let work_dir = if cfg.source.work_dir.trim().is_empty() {
        r"C:\WinForgeWork"
    } else {
        cfg.source.work_dir.trim()
    };

    let mut lines = vec![
        "param(".to_string(),
        format!("  [string]$IsoExtract = '{}\\iso',", ps_escape(work_dir)),
        format!("  [string]$WorkDir    = '{}'", ps_escape(work_dir)),
        ")".to_string(),
        "$ErrorActionPreference = 'Stop'".to_string(),
        "$ProgressPreference = 'SilentlyContinue'".to_string(),
        "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12".to_string(),
        "$ScriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path".to_string(),
        "if (-not (Test-Path $IsoExtract)) { throw \"Extracted ISO directory not found: $IsoExtract\" }".to_string(),
        String::new(),
    ];

    if cfg.unattend.enabled {
        lines.push("Copy-Item (Join-Path $ScriptRoot 'autounattend.xml') (Join-Path $IsoExtract 'autounattend.xml') -Force".into());
    } else {
        lines.push("Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $IsoExtract 'autounattend.xml')".into());
    }

    lines.push("$OemScripts = Join-Path $IsoExtract 'sources\\$OEM$\\$$\\Setup\\Scripts'".into());
    lines.push("$OemApps    = Join-Path $IsoExtract 'sources\\$OEM$\\$$\\Setup\\Apps'".into());
    lines.push("New-Item -ItemType Directory -Force -Path $OemScripts, $OemApps | Out-Null".into());
    lines.push("Copy-Item (Join-Path $ScriptRoot 'SetupComplete.cmd') $OemScripts -Force".into());
    lines.push("Copy-Item (Join-Path $ScriptRoot 'FirstLogon.ps1') $OemScripts -Force".into());
    lines.push("Copy-Item (Join-Path $ScriptRoot 'install-offline-apps.ps1') $OemScripts -Force".into());

    for app in &cfg.slipstream.custom_apps {
        if !app.installer_path.trim().is_empty() {
            lines.push(format!(
                "if (Test-Path '{}') {{ Copy-Item '{}' $OemApps -Force }}",
                ps_escape(app.installer_path.trim()),
                ps_escape(app.installer_path.trim())
            ));
        }
    }

    if cfg.office.enabled {
        lines.push(String::new());
        lines.push(format!(
            "# Stage Microsoft 365 Apps ODT configuration ({}, mode: {}, delivery: {})",
            cfg.office.product_id, cfg.office.licensing_mode, cfg.office.install_mode
        ));
        lines.push("$OemOffice = Join-Path $IsoExtract 'sources\\$OEM$\\$$\\Setup\\Office'".into());
        lines.push("New-Item -ItemType Directory -Force -Path $OemOffice | Out-Null".into());
        lines.push("Copy-Item (Join-Path $ScriptRoot 'office-config.xml') (Join-Path $OemOffice 'office-config.xml') -Force".into());

        if cfg.office.install_mode == "offline_iso" {
            lines.push("$OfficeDataDir = Join-Path $OemOffice 'Office\\Data'".into());
            lines.push("$SetupExe = Join-Path $OemOffice 'setup.exe'".into());
            lines.push("function Test-ValidPe([string]$p) { if (-not (Test-Path $p)) { return $false }; $fi = Get-Item $p; if ($fi.Length -lt 500KB) { return $false }; $fs = [System.IO.File]::OpenRead($p); try { $b1 = $fs.ReadByte(); $b2 = $fs.ReadByte(); return ($b1 -eq 0x4D -and $b2 -eq 0x5A) } finally { $fs.Dispose() } }".into());
            lines.push("$ExistingMb = 0".into());
            lines.push("if (Test-Path $OfficeDataDir) { $ExistingMb = [math]::Round(((Get-ChildItem -Path $OfficeDataDir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum / 1MB), 1) }".into());
            lines.push("if ((Test-ValidPe $SetupExe) -and ($ExistingMb -gt 100)) {".into());
            lines.push("  Write-Host \"[WinForge] Reusing cached Microsoft 365 offline payload ($ExistingMb MB) already inside ISO\" -ForegroundColor Green".into());
            lines.push("} else {".into());
            lines.push("  Write-Host '[WinForge] Downloading Microsoft Office Deployment Tool (setup.exe)...' -ForegroundColor Cyan".into());
            lines.push("  Remove-Item -Force -ErrorAction SilentlyContinue $SetupExe".into());
            lines.push("  # 1) Direct official Microsoft CDN setup.exe (signed, identical to extracted ODT)".into());
            lines.push("  try { Invoke-WebRequest -UseBasicParsing -Uri 'https://officecdn.microsoft.com/pr/wsus/setup.exe' -OutFile $SetupExe } catch {}".into());
            lines.push("  # 2) Fallback: scrape Microsoft Download Center id=49117 self-extractor".into());
            lines.push("  if (-not (Test-ValidPe $SetupExe)) {".into());
            lines.push("    Remove-Item -Force -ErrorAction SilentlyContinue $SetupExe".into());
            lines.push("    $odtExe = Join-Path $WorkDir 'odt.exe'".into());
            lines.push("    try {".into());
            lines.push("      $page = Invoke-WebRequest -UseBasicParsing -Uri 'https://www.microsoft.com/en-us/download/details.aspx?id=49117'".into());
            lines.push("      $odtUrl = ([regex]::Match($page.Content, 'https://download\\.microsoft\\.com/download/[^\"''\\s]+officedeploymenttool[^\"''\\s]+\\.exe')).Value".into());
            lines.push("      if ($odtUrl) {".into());
            lines.push("        Invoke-WebRequest -UseBasicParsing -Uri $odtUrl -OutFile $odtExe".into());
            lines.push("        if (Test-ValidPe $odtExe) { Start-Process -FilePath $odtExe -ArgumentList \"/extract:`\"$OemOffice`\" /quiet\" -Wait }".into());
            lines.push("      }".into());
            lines.push("    } catch {}".into());
            lines.push("  }".into());
            lines.push("  # 3) Fallback: winget download Microsoft.OfficeDeploymentTool".into());
            lines.push("  if (-not (Test-ValidPe $SetupExe) -and (Get-Command winget -ErrorAction SilentlyContinue)) {".into());
            lines.push("    $odtTmp = Join-Path $WorkDir 'odt_winget'".into());
            lines.push("    New-Item -ItemType Directory -Force -Path $odtTmp | Out-Null".into());
            lines.push("    & winget download --id Microsoft.OfficeDeploymentTool -e --accept-package-agreements --accept-source-agreements --disable-interactivity -d $odtTmp | Out-Null".into());
            lines.push("    $wExe = Get-ChildItem -Path $odtTmp -Filter '*.exe' -File -ErrorAction SilentlyContinue | Select-Object -First 1".into());
            lines.push("    if ($wExe) { Start-Process -FilePath $wExe.FullName -ArgumentList \"/extract:`\"$OemOffice`\" /quiet\" -Wait }".into());
            lines.push("  }".into());
            lines.push("  if (-not (Test-ValidPe $SetupExe)) { throw 'Failed to download valid Microsoft Office Deployment Tool setup.exe from Microsoft CDN or Download Center.' }".into());
            lines.push("  Write-Host '[WinForge] Pre-downloading full Microsoft 365 offline payload (~2.5 GB) into ISO - please wait...' -ForegroundColor Cyan".into());
            lines.push("  $dlProc = Start-Process -FilePath $SetupExe -ArgumentList '/download office-config.xml' -WorkingDirectory $OemOffice -NoNewWindow -PassThru".into());
            lines.push("  $null = $dlProc.Handle".into());
            lines.push("  $lastMb = -1".into());
            lines.push("  while (-not $dlProc.HasExited) {".into());
            lines.push("    Start-Sleep -Seconds 5".into());
            lines.push("    if (Test-Path $OfficeDataDir) {".into());
            lines.push("      $mb = [math]::Floor(((Get-ChildItem -Path $OfficeDataDir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum / 1MB))".into());
            lines.push("      if ($mb -gt $lastMb + 40) { $lastMb = $mb; Write-Host \"  Microsoft 365 offline payload: $mb MB downloaded...\" }".into());
            lines.push("    }".into());
            lines.push("  }".into());
            lines.push("  $dlProc.WaitForExit()".into());
            lines.push("  $dlExit = $dlProc.ExitCode".into());
            lines.push("  if ($null -ne $dlExit -and $dlExit -ne 0) { throw \"ODT setup.exe /download failed with exit code $dlExit\" }".into());
            lines.push("  $FinalMb = if (Test-Path $OfficeDataDir) { [math]::Round(((Get-ChildItem -Path $OfficeDataDir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum / 1MB), 1) } else { 0 }".into());
            lines.push("  if ($FinalMb -lt 50) { throw \"Microsoft 365 offline download appears incomplete ($FinalMb MB). Check internet connection and office-config.xml.\" }".into());
            lines.push("  Write-Host \"[WinForge] Microsoft 365 offline payload embedded in ISO ($FinalMb MB)!\" -ForegroundColor Green".into());
            lines.push("}".into());
        }
    }

    if cfg.slipstream.bundle_winget_offline && !cfg.slipstream.winget_packages.is_empty() {
        lines.push(String::new());
        lines.push("# Download selected Winget apps offline directly into ISO ($OEM$)".into());
        lines.push("$OemWinget = Join-Path $IsoExtract 'sources\\$OEM$\\$$\\Setup\\WingetApps'".into());
        lines.push("New-Item -ItemType Directory -Force -Path $OemWinget | Out-Null".into());
        let quoted: Vec<String> = cfg
            .slipstream
            .winget_packages
            .iter()
            .map(|id| format!("'{}'", ps_escape(id)))
            .collect();
        lines.push(format!("$WingetIds = @({})", quoted.join(", ")));
        lines.push("if (Get-Command winget -ErrorAction SilentlyContinue) {".into());
        lines.push("  foreach ($id in $WingetIds) {".into());
        lines.push("    $safe = ($id -replace '[^A-Za-z0-9._-]', '_')".into());
        lines.push("    $pkgDir = Join-Path $OemWinget $safe".into());
        lines.push("    New-Item -ItemType Directory -Force -Path $pkgDir | Out-Null".into());
        lines.push("    $cached = Get-ChildItem -Path $pkgDir -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\\.(msi|exe|msix|appx|msixbundle|appxbundle)$' } | Select-Object -First 1".into());
        lines.push("    if ($cached) {".into());
        lines.push("      Write-Host \"[WinForge] Reusing cached offline app: $id ($($cached.Name))\"".into());
        lines.push("      continue".into());
        lines.push("    }".into());
        lines.push("    Write-Host \"[WinForge] Downloading offline installer via winget: $id...\" -ForegroundColor Cyan".into());
        lines.push("    & winget download --id $id -e --architecture x64 --accept-package-agreements --accept-source-agreements --skip-license --disable-interactivity -d $pkgDir | Out-Null".into());
        lines.push("    $got = Get-ChildItem -Path $pkgDir -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\\.(msi|exe|msix|appx|msixbundle|appxbundle)$' } | Select-Object -First 1".into());
        lines.push("    if (-not $got) {".into());
        lines.push("      & winget download --id $id -e --accept-package-agreements --accept-source-agreements --disable-interactivity -d $pkgDir | Out-Null".into());
        lines.push("      $got = Get-ChildItem -Path $pkgDir -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\\.(msi|exe|msix|appx|msixbundle|appxbundle)$' } | Select-Object -First 1".into());
        lines.push("    }".into());
        lines.push("    if ($got) {".into());
        lines.push("      $szMb = [math]::Round($got.Length / 1MB, 1)".into());
        lines.push("      Write-Host \"[WinForge] Bundled offline app into ISO: $id -> $($got.Name) ($szMb MB)\" -ForegroundColor Green".into());
        lines.push("    } else {".into());
        lines.push("      Write-Warning \"[WinForge] Could not download offline installer for $id (will fall back to online FirstLogon install).\"".into());
        lines.push("    }".into());
        lines.push("  }".into());
        lines.push("} else {".into());
        lines.push("  Write-Warning '[WinForge] winget CLI not found on build host; selected Winget apps will install online at first boot.'".into());
        lines.push("}".into());
    }

    lines.push("Write-Host '[WinForge] Offline ISO payloads staged cleanly.' -ForegroundColor Green".into());
    lines.join("\n")
}

/// Generates a standalone `master-iso.ps1` script that masters a bootable UDF ISO from an
/// extracted Windows ISO directory using Windows ADK `oscdimg.exe` if present, OR automatically
/// falling back to Windows' built-in `IMAPI2FS.MsftFileSystemImage` COM engine (zero ADK needed!).
pub fn generate_master_iso_ps1(cfg: &ProjectConfig) -> String {
    let work_dir = if cfg.source.work_dir.trim().is_empty() {
        r"C:\WinForgeWork"
    } else {
        cfg.source.work_dir.trim()
    };
    let out_iso = if cfg.output.output_iso_path.trim().is_empty() {
        r"C:\WinForgeOutput\WinForge_Custom.iso"
    } else {
        cfg.output.output_iso_path.trim()
    };
    let vol_label = if cfg.output.volume_label.trim().is_empty() {
        "WINFORGE"
    } else {
        cfg.output.volume_label.trim()
    };
    let efi_bin = if cfg.output.no_prompt_boot {
        "efisys_noprompt.bin"
    } else {
        "efisys.bin"
    };
    let boot_mode = cfg.output.boot_mode.as_str();

    format!(
        r##"param(
  [string]$IsoExtract  = '{work}\iso',
  [string]$OutputIso   = '{out}',
  [string]$VolumeLabel = '{label}'
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path $IsoExtract)) {{
  throw "Extracted ISO directory not found: $IsoExtract"
}}
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutputIso) | Out-Null

$Etfs = Join-Path $IsoExtract 'boot\etfsboot.com'
$Efi  = Join-Path $IsoExtract 'efi\microsoft\boot\{efi_bin}'
if (-not (Test-Path $Efi)) {{ $Efi = Join-Path $IsoExtract 'efi\microsoft\boot\efisys.bin' }}
$BootMode = '{boot_mode}'

$Oscdimg = @(
  'oscdimg.exe',
  'C:\Program Files (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg\oscdimg.exe',
  'C:\Program Files (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\x86\Oscdimg\oscdimg.exe',
  'C:\Program Files (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\arm64\Oscdimg\oscdimg.exe'
) | Where-Object {{ (Test-Path $_) -or (Get-Command $_ -ErrorAction SilentlyContinue) }} | Select-Object -First 1

if ($Oscdimg) {{
  Write-Host "[WinForge] Mastering ISO with Windows ADK oscdimg.exe ($BootMode)..." -ForegroundColor Cyan
  if ($BootMode -eq 'uefi') {{
    $OscArgs = "-m -o -u2 -udfver102 -l`"$VolumeLabel`" -bootdata:1#pEF,e,b`"$Efi`" `"$IsoExtract`" `"$OutputIso`""
  }} elseif ($BootMode -eq 'bios') {{
    $OscArgs = "-m -o -u2 -udfver102 -l`"$VolumeLabel`" -bootdata:1#p0,e,b`"$Etfs`" `"$IsoExtract`" `"$OutputIso`""
  }} else {{
    $OscArgs = "-m -o -u2 -udfver102 -l`"$VolumeLabel`" -bootdata:2#p0,e,b`"$Etfs`"#pEF,e,b`"$Efi`" `"$IsoExtract`" `"$OutputIso`""
  }}
  $isoProc = Start-Process -FilePath $Oscdimg -ArgumentList $OscArgs -NoNewWindow -Wait -PassThru
  if ($isoProc.ExitCode -ne 0) {{ throw "oscdimg.exe failed with exit code $($isoProc.ExitCode)" }}
}} else {{
  Write-Host "[WinForge] oscdimg.exe not installed - mastering bootable UDF ISO with built-in Windows IMAPI2 ($BootMode)..." -ForegroundColor Cyan
  $CsCode = @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

public class WinForgeIsoWriter {{
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
    internal static extern int SHCreateStreamOnFileEx(
        string pszFile, uint grfMode, uint dwAttributes, bool fCreate, IStream pstmTemplate, out IStream ppstm);

    public static void WriteIso(string isoPath, object sourceStreamObj, int blockSize, int totalBlocks) {{
        IStream source = (IStream)sourceStreamObj;
        IStream dest = null;
        int hr = SHCreateStreamOnFileEx(isoPath, 0x1001, 0x80, true, null, out dest);
        if (hr != 0 || dest == null) {{
            throw new COMException("Failed creating output ISO stream", hr);
        }}
        try {{
            long totalBytes = (long)totalBlocks * (long)blockSize;
            long remaining = totalBytes;
            long written = 0;
            long chunk = 4L * 1024L * 1024L;
            int lastPct = -1;
            while (remaining > 0) {{
                long toCopy = remaining > chunk ? chunk : remaining;
                source.CopyTo(dest, toCopy, IntPtr.Zero, IntPtr.Zero);
                remaining -= toCopy;
                written += toCopy;
                if (totalBytes > 0) {{
                    int pct = (int)((written * 100L) / totalBytes);
                    int bucket = (pct / 10) * 10;
                    if (bucket > lastPct && bucket > 0) {{
                        lastPct = bucket;
                        Console.WriteLine("[WinForge] Writing ISO: " + bucket + "%");
                    }}
                }}
            }}
            dest.Commit(0);
        }} finally {{
            if (dest != null) Marshal.ReleaseComObject(dest);
            if (source != null) Marshal.ReleaseComObject(source);
        }}
    }}
}}
'@
  if (-not ('WinForgeIsoWriter' -as [type])) {{
    Add-Type -TypeDefinition $CsCode
  }}

  $bootList = @()
  if (($BootMode -eq 'dual' -or $BootMode -eq 'bios') -and (Test-Path $Etfs)) {{
    $biosStream = New-Object -ComObject ADODB.Stream
    $biosStream.Type = 1
    $biosStream.Open()
    $biosStream.LoadFromFile($Etfs)
    $biosOpt = New-Object -ComObject IMAPI2FS.BootOptions
    $biosOpt.AssignBootImage($biosStream.psobject.BaseObject)
    $biosOpt.PlatformId = 0
    $biosOpt.Emulation = 0
    $biosOpt.Manufacturer = 'Microsoft'
    $bootList += $biosOpt.psobject.BaseObject
  }}
  if (($BootMode -eq 'dual' -or $BootMode -eq 'uefi') -and (Test-Path $Efi)) {{
    $efiStream = New-Object -ComObject ADODB.Stream
    $efiStream.Type = 1
    $efiStream.Open()
    $efiStream.LoadFromFile($Efi)
    $efiOpt = New-Object -ComObject IMAPI2FS.BootOptions
    $efiOpt.AssignBootImage($efiStream.psobject.BaseObject)
    $efiOpt.PlatformId = 0xEF
    $efiOpt.Emulation = 0
    $efiOpt.Manufacturer = 'Microsoft'
    $bootList += $efiOpt.psobject.BaseObject
  }}

  $SafeLabel = if ($VolumeLabel.Length -gt 32) {{ $VolumeLabel.Substring(0, 32) }} else {{ $VolumeLabel }}
  $fsi = New-Object -ComObject IMAPI2FS.MsftFileSystemImage
  $fsi.FileSystemsToCreate = 4
  $fsi.UDFRevision = 0x102
  $fsi.FreeMediaBlocks = 0
  $fsi.VolumeName = $SafeLabel
  if ($bootList.Count -gt 0) {{
    $fsi.BootImageOptionsArray = $bootList
  }}
  Write-Host "[WinForge] Indexing extracted ISO tree..."
  $fsi.Root.AddTree($IsoExtract, $false)
  if (Test-Path $OutputIso) {{ Remove-Item -Force $OutputIso }}
  Write-Host "[WinForge] Writing bootable ISO to $OutputIso..."
  $result = $fsi.CreateResultImage()
  [WinForgeIsoWriter]::WriteIso($OutputIso, $result.ImageStream.psobject.BaseObject, $result.BlockSize, $result.TotalBlocks)
  [GC]::Collect()
}}

Write-Host "[WinForge] Custom ISO built successfully: $OutputIso" -ForegroundColor Green
"##,
        work = ps_escape(work_dir),
        out = ps_escape(out_iso),
        label = ps_escape(vol_label),
        efi_bin = efi_bin,
        boot_mode = boot_mode,
    )
}

pub fn generate_all_artifacts(cfg: &ProjectConfig) -> GeneratedArtifacts {
    GeneratedArtifacts {
        autounattend_xml: generate_autounattend_xml(cfg),
        office_config_xml: generate_office_config_xml_for_lang(&cfg.office, &cfg.unattend.language),
        setup_complete_cmd: generate_setup_complete_cmd(cfg),
        first_logon_ps1: generate_first_logon_ps1(cfg),
        offline_registry_ps1: generate_offline_registry_ps1(cfg),
        build_script_ps1: generate_build_script_ps1(cfg),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presets::default_project_config;

    #[test]
    fn generates_complete_artifact_bundle_with_office() {
        let mut cfg = default_project_config();
        cfg.unattend.language = "en-GB".into();
        cfg.office.enabled = true;
        cfg.office.licensing_mode = "multi_shared".into();
        cfg.office.install_mode = "offline_iso".into();
        cfg.slipstream.bundle_winget_offline = true;
        let bundle = generate_all_artifacts(&cfg);
        let stage = generate_stage_offline_payloads_ps1(&cfg);
        let master = generate_master_iso_ps1(&cfg);
        let offline_apps = generate_install_offline_apps_ps1();
        assert!(bundle.autounattend_xml.contains("<unattend"));
        assert!(bundle.office_config_xml.contains(r#"SharedComputerLicensing" Value="1""#));
        assert!(bundle.office_config_xml.contains(r#"<Language ID="en-gb" />"#));
        assert!(bundle.setup_complete_cmd.contains("office-config.xml"));
        assert!(bundle.setup_complete_cmd.contains("install-offline-apps.ps1"));
        assert!(bundle.build_script_ps1.contains("stage-offline-payloads.ps1"));
        assert!(stage.contains("/download office-config.xml"));
        assert!(stage.contains("winget download"));
        assert!(offline_apps.contains("WingetApps"));
        assert!(bundle.offline_registry_ps1.contains("HKLM\\WIM_SOFTWARE"));
        assert!(bundle.build_script_ps1.contains("master-iso.ps1"));
        assert!(master.contains("IMAPI2FS.MsftFileSystemImage"));
        assert!(master.contains("oscdimg.exe"));
    }
}

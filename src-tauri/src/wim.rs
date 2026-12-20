use std::fs;
use std::path::Path;
use std::process::Command;

use regex::Regex;

use crate::models::{SourceInspection, WimIndexInfo};

pub fn format_bytes(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.2} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.1} KB", b / KB)
    } else {
        format!("{} B", bytes)
    }
}

/// Maps a Windows build number & edition name to the human-readable Windows release label
/// used in Microsoft Update Catalog searches (e.g. "Windows 11 Version 24H2").
pub fn detect_os_release_label(version: &str, edition_name: &str) -> String {
    let lower_name = edition_name.to_ascii_lowercase();
    let is_server = lower_name.contains("server");

    let build_num: u32 = version
        .split('.')
        .nth(2)
        .and_then(|s| s.parse::<u32>().ok())
        .or_else(|| {
            // Fallback if version only contains build like "26100"
            version
                .split('.')
                .find_map(|part| part.parse::<u32>().ok().filter(|&n| n >= 10240))
        })
        .unwrap_or(0);

    if is_server {
        return match build_num {
            26100.. => "Windows Server 2025".into(),
            20348..=26099 => "Windows Server 2022".into(),
            17763..=20347 => "Windows Server 2019".into(),
            _ => "Windows Server".into(),
        };
    }

    match build_num {
        26200.. => "Windows 11 Version 25H2".into(),
        26100..=26199 => "Windows 11 Version 24H2".into(),
        22631..=26099 => "Windows 11 Version 23H2".into(),
        22621..=22630 => "Windows 11 Version 22H2".into(),
        22000..=22620 => "Windows 11 Version 21H2".into(),
        19045..=21999 => "Windows 10 Version 22H2".into(),
        19044 => "Windows 10 Version 21H2".into(),
        19043 => "Windows 10 Version 21H1".into(),
        17763 => "Windows 10 Version 1809".into(),
        _ => {
            if lower_name.contains("windows 10") {
                "Windows 10 Version 22H2".into()
            } else {
                "Windows 11 Version 24H2".into()
            }
        }
    }
}

/// Parses output from `dism /Get-WimInfo /WimFile:...` (and optional detailed `/Index:N` output)
/// into structured edition entries with version, service pack build, architecture, and languages.
pub fn parse_dism_wim_info(output: &str) -> Vec<WimIndexInfo> {
    let mut results = Vec::new();
    let mut current: Option<WimIndexInfo> = None;

    for raw_line in output.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some((key, val)) = line.split_once(':') {
            let k = key.trim().to_ascii_lowercase();
            let v = val.trim();
            match k.as_str() {
                "index" => {
                    if let Some(item) = current.take() {
                        results.push(item);
                    }
                    if let Ok(idx) = v.parse::<u32>() {
                        current = Some(WimIndexInfo {
                            index: idx,
                            name: String::new(),
                            description: String::new(),
                            architecture: "x64".into(),
                            version: String::new(),
                            size_bytes: 0,
                            size_display: String::new(),
                            languages: vec!["en-US".into()],
                        });
                    }
                }
                "name" => {
                    if let Some(ref mut item) = current {
                        item.name = v.to_string();
                    }
                }
                "description" => {
                    if let Some(ref mut item) = current {
                        item.description = v.to_string();
                    }
                }
                "size" => {
                    if let Some(ref mut item) = current {
                        let digits: String = v.chars().filter(|c| c.is_ascii_digit()).collect();
                        if let Ok(bytes) = digits.parse::<u64>() {
                            item.size_bytes = bytes;
                            item.size_display = format_bytes(bytes);
                        } else {
                            item.size_display = v.to_string();
                        }
                    }
                }
                "architecture" => {
                    if let Some(ref mut item) = current {
                        item.architecture = match v.to_ascii_lowercase().as_str() {
                            "x64" | "amd64" | "x86_64" => "x64".into(),
                            "arm64" | "aarch64" => "arm64".into(),
                            "x86" => "x86".into(),
                            _ => v.to_string(),
                        };
                    }
                }
                "version" => {
                    if let Some(ref mut item) = current {
                        item.version = v.to_string();
                    }
                }
                "servicepack build" => {
                    if let Some(ref mut item) = current {
                        if !v.is_empty() && !item.version.is_empty() {
                            // Append UBR if version only has 3 components like 10.0.26100
                            let parts: Vec<&str> = item.version.split('.').collect();
                            if parts.len() == 3 {
                                item.version = format!("{}.{}", item.version, v);
                            }
                        }
                    }
                }
                _ => {}
            }
        }
    }

    if let Some(item) = current {
        results.push(item);
    }

    results
}

/// Parses detailed `dism /Get-WimInfo /WimFile:... /Index:1` fields (Version, ServicePack Build, Architecture).
pub fn parse_dism_detail_meta(detail_output: &str) -> (String, String) {
    let mut version = String::new();
    let mut sp_build = String::new();
    let mut arch = "x64".to_string();

    for raw_line in detail_output.lines() {
        let line = raw_line.trim();
        if let Some((key, val)) = line.split_once(':') {
            let k = key.trim().to_ascii_lowercase();
            let v = val.trim();
            match k.as_str() {
                "version" => version = v.to_string(),
                "servicepack build" => sp_build = v.to_string(),
                "architecture" => {
                    arch = match v.to_ascii_lowercase().as_str() {
                        "x64" | "amd64" | "x86_64" => "x64".into(),
                        "arm64" | "aarch64" => "arm64".into(),
                        "x86" => "x86".into(),
                        _ => v.to_string(),
                    };
                }
                _ => {}
            }
        }
    }

    if !version.is_empty() && !sp_build.is_empty() && version.split('.').count() == 3 {
        version = format!("{}.{}", version, sp_build);
    }

    (version, arch)
}

/// Parses output from `wimlib-imagex info <file.wim|esd>` into structured edition entries.
pub fn parse_wimlib_info(output: &str) -> Vec<WimIndexInfo> {
    let mut results = Vec::new();
    let mut current: Option<WimIndexInfo> = None;
    let bytes_re = Regex::new(r"(\d+)\s*bytes").ok();

    for raw_line in output.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some((key, val)) = line.split_once(':') {
            let k = key.trim().to_ascii_lowercase();
            let v = val.trim();
            match k.as_str() {
                "index" => {
                    if let Some(item) = current.take() {
                        results.push(item);
                    }
                    if let Ok(idx) = v.parse::<u32>() {
                        current = Some(WimIndexInfo {
                            index: idx,
                            name: String::new(),
                            description: String::new(),
                            architecture: "x64".into(),
                            version: String::new(),
                            size_bytes: 0,
                            size_display: String::new(),
                            languages: Vec::new(),
                        });
                    }
                }
                "name" | "display name" => {
                    if let Some(ref mut item) = current {
                        if item.name.is_empty() || k == "display name" {
                            item.name = v.to_string();
                        }
                    }
                }
                "description" | "display description" => {
                    if let Some(ref mut item) = current {
                        if item.description.is_empty() || k == "display description" {
                            item.description = v.to_string();
                        }
                    }
                }
                "architecture" => {
                    if let Some(ref mut item) = current {
                        item.architecture = match v {
                            "x86_64" | "amd64" => "x64".into(),
                            "aarch64" | "arm64" => "arm64".into(),
                            other => other.to_string(),
                        };
                    }
                }
                "total bytes" => {
                    if let Some(ref mut item) = current {
                        if let Ok(bytes) = v.parse::<u64>() {
                            item.size_bytes = bytes;
                            item.size_display = format_bytes(bytes);
                        } else if let Some(ref re) = bytes_re {
                            if let Some(caps) = re.captures(v) {
                                if let Ok(bytes) = caps[1].parse::<u64>() {
                                    item.size_bytes = bytes;
                                    item.size_display = format_bytes(bytes);
                                }
                            }
                        }
                    }
                }
                "major version" => {
                    if let Some(ref mut item) = current {
                        item.version = v.to_string();
                    }
                }
                "build" => {
                    if let Some(ref mut item) = current {
                        if !item.version.is_empty() {
                            item.version = format!("{}.0.{}", item.version, v);
                        } else {
                            item.version = v.to_string();
                        }
                    }
                }
                "service pack build" => {
                    if let Some(ref mut item) = current {
                        if !v.is_empty() && !item.version.is_empty() && item.version.split('.').count() == 3 {
                            item.version = format!("{}.{}", item.version, v);
                        }
                    }
                }
                "languages" => {
                    if let Some(ref mut item) = current {
                        item.languages = v.split_whitespace().map(String::from).collect();
                    }
                }
                _ => {}
            }
        }
    }

    if let Some(item) = current {
        results.push(item);
    }

    for item in &mut results {
        if item.languages.is_empty() {
            item.languages.push("en-US".into());
        }
    }

    results
}

/// Inspects a local `.iso`, `.wim`, or `.esd` file using DISM (Windows) or wimlib/7z (Linux/macOS).
pub fn inspect_source_file(source_path: &str) -> Result<SourceInspection, String> {
    let path = Path::new(source_path);
    if !path.exists() {
        return Err(format!("Source file does not exist: {}", source_path));
    }

    let meta = fs::metadata(path).map_err(|e| format!("Unable to read metadata: {}", e))?;
    let total_size_bytes = meta.len();

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    match ext.as_str() {
        "wim" | "esd" => {
            let mut indexes = query_wim_indexes(source_path)?;
            let first_name = indexes
                .first()
                .map(|i| i.name.clone())
                .unwrap_or_else(|| "Windows 11".into());
            let detected_version = indexes
                .first()
                .map(|i| i.version.clone())
                .filter(|v| !v.is_empty())
                .unwrap_or_else(|| "10.0.26100".into());
            let detected_arch = indexes
                .first()
                .map(|i| i.architecture.clone())
                .filter(|a| !a.is_empty())
                .unwrap_or_else(|| "x64".into());
            let detected_os_label = detect_os_release_label(&detected_version, &first_name);
            for idx in &mut indexes {
                if idx.version.is_empty() {
                    idx.version = detected_version.clone();
                }
            }
            Ok(SourceInspection {
                source_path: source_path.to_string(),
                source_type: ext.clone(),
                image_file_inside: path
                    .file_name()
                    .and_then(|f| f.to_str())
                    .unwrap_or("install.wim")
                    .to_string(),
                is_esd: ext == "esd",
                has_efi_boot: false,
                has_bios_boot: false,
                total_size_bytes,
                detected_os_label,
                detected_version,
                detected_arch,
                indexes,
            })
        }
        "iso" => inspect_iso_archive(source_path, total_size_bytes),
        _ => Err(format!(
            "Unsupported file extension '.{}'. Expected .iso, .wim, or .esd.",
            ext
        )),
    }
}

fn query_wim_indexes(wim_path: &str) -> Result<Vec<WimIndexInfo>, String> {
    #[cfg(target_os = "windows")]
    {
        let out = Command::new("dism.exe")
            .args(["/Get-WimInfo", &format!("/WimFile:{}", wim_path)])
            .output()
            .map_err(|e| format!("Failed to invoke dism.exe: {}", e))?;

        if !out.status.success() {
            return Err(format!(
                "DISM /Get-WimInfo failed: {}",
                String::from_utf8_lossy(&out.stdout)
            ));
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let mut indexes = parse_dism_wim_info(&stdout);
        if indexes.is_empty() {
            return Err("DISM returned no WIM/ESD image indexes.".into());
        }

        // Also query /Index:1 for exact OS Version, ServicePack Build, and Architecture.
        if let Ok(detail) = Command::new("dism.exe")
            .args(["/Get-WimInfo", &format!("/WimFile:{}", wim_path), "/Index:1"])
            .output()
        {
            if detail.status.success() {
                let (ver, arch) = parse_dism_detail_meta(&String::from_utf8_lossy(&detail.stdout));
                for idx in &mut indexes {
                    if !ver.is_empty() {
                        idx.version = ver.clone();
                    }
                    if !arch.is_empty() {
                        idx.architecture = arch.clone();
                    }
                }
            }
        }
        return Ok(indexes);
    }

    #[cfg(not(target_os = "windows"))]
    {
        let out = Command::new("wimlib-imagex")
            .args(["info", wim_path])
            .output()
            .map_err(|e| {
                format!(
                    "Failed to invoke wimlib-imagex ({}). Install wimtools to inspect WIM/ESD natively on this OS.",
                    e
                )
            })?;

        if !out.status.success() {
            return Err(format!(
                "wimlib-imagex info failed: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let indexes = parse_wimlib_info(&stdout);
        if indexes.is_empty() {
            return Err("wimlib-imagex returned no image indexes.".into());
        }
        Ok(indexes)
    }
}

fn inspect_iso_archive(iso_path: &str, total_size_bytes: u64) -> Result<SourceInspection, String> {
    #[cfg(target_os = "windows")]
    {
        let escaped = iso_path.replace('\'', "''");
        let ps = format!(
            "$img = Mount-DiskImage -ImagePath '{}' -PassThru; \
             try {{ \
               $vol = ($img | Get-Volume).DriveLetter + ':'; \
               $wim = Join-Path $vol 'sources\\install.wim'; \
               $esd = Join-Path $vol 'sources\\install.esd'; \
               $target = if (Test-Path $wim) {{ $wim }} elseif (Test-Path $esd) {{ $esd }} else {{ '' }}; \
               $efi = Test-Path (Join-Path $vol 'efi\\microsoft\\boot\\efisys.bin'); \
               $bios = Test-Path (Join-Path $vol 'boot\\etfsboot.com'); \
               Write-Output ('TARGET=' + $target); \
               Write-Output ('EFI=' + $efi); \
               Write-Output ('BIOS=' + $bios); \
               if ($target -ne '') {{ \
                 Write-Output '---LIST_START---'; \
                 dism.exe /Get-WimInfo /WimFile:\"$target\"; \
                 Write-Output '---DETAIL_START---'; \
                 dism.exe /Get-WimInfo /WimFile:\"$target\" /Index:1 \
               }} \
             }} finally {{ Dismount-DiskImage -ImagePath '{}' | Out-Null }}",
            escaped, escaped
        );

        let out = Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps])
            .output()
            .map_err(|e| format!("PowerShell ISO inspection failed: {}", e))?;

        let stdout = String::from_utf8_lossy(&out.stdout);
        if !out.status.success() {
            return Err(format!(
                "ISO mount/inspection failed: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }

        let mut target = String::new();
        let mut has_efi = false;
        let mut has_bios = false;
        for line in stdout.lines() {
            if let Some(v) = line.strip_prefix("TARGET=") {
                target = v.trim().to_string();
            } else if let Some(v) = line.strip_prefix("EFI=") {
                has_efi = v.trim().eq_ignore_ascii_case("true");
            } else if let Some(v) = line.strip_prefix("BIOS=") {
                has_bios = v.trim().eq_ignore_ascii_case("true");
            }
        }

        let is_esd = target.to_ascii_lowercase().ends_with(".esd");
        let image_file_inside = if is_esd {
            "sources/install.esd".into()
        } else {
            "sources/install.wim".into()
        };

        let (list_part, detail_part) = stdout
            .split_once("---DETAIL_START---")
            .unwrap_or((&stdout, ""));
        let mut indexes = parse_dism_wim_info(list_part);
        let (detected_version, detected_arch) = parse_dism_detail_meta(detail_part);

        for idx in &mut indexes {
            if !detected_version.is_empty() {
                idx.version = detected_version.clone();
            }
            if !detected_arch.is_empty() {
                idx.architecture = detected_arch.clone();
            }
        }

        let first_name = indexes
            .first()
            .map(|i| i.name.clone())
            .unwrap_or_else(|| "Windows 11".into());
        let detected_os_label = detect_os_release_label(&detected_version, &first_name);

        return Ok(SourceInspection {
            source_path: iso_path.to_string(),
            source_type: "iso".into(),
            image_file_inside,
            is_esd,
            has_efi_boot: has_efi,
            has_bios_boot: has_bios,
            total_size_bytes,
            detected_os_label,
            detected_version: if detected_version.is_empty() {
                "10.0.26100".into()
            } else {
                detected_version
            },
            detected_arch,
            indexes,
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let list_out = Command::new("7z")
            .args(["l", "-slt", iso_path])
            .output()
            .map_err(|e| format!("Failed to run 7z to inspect ISO ({}). Install p7zip-full.", e))?;

        if !list_out.status.success() {
            return Err(format!(
                "7z ISO listing failed: {}",
                String::from_utf8_lossy(&list_out.stderr)
            ));
        }

        let listing = String::from_utf8_lossy(&list_out.stdout).to_ascii_lowercase();
        let has_wim = listing.contains("sources/install.wim") || listing.contains("sources\\install.wim");
        let has_esd = listing.contains("sources/install.esd") || listing.contains("sources\\install.esd");
        let has_efi = listing.contains("efisys.bin");
        let has_bios = listing.contains("etfsboot.com");

        if !has_wim && !has_esd {
            return Err("No sources/install.wim or sources/install.esd found inside ISO.".into());
        }

        let image_file_inside = if has_wim {
            "sources/install.wim".to_string()
        } else {
            "sources/install.esd".to_string()
        };

        Ok(SourceInspection {
            source_path: iso_path.to_string(),
            source_type: "iso".into(),
            image_file_inside,
            is_esd: !has_wim && has_esd,
            has_efi_boot: has_efi,
            has_bios_boot: has_bios,
            total_size_bytes,
            detected_os_label: "Windows 11 Version 24H2".into(),
            detected_version: "10.0.26100".into(),
            detected_arch: "x64".into(),
            indexes: Vec::new(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_dism_output() {
        let sample = r#"
Deployment Image Servicing and Management tool
Version: 10.0.26100.1

Details for image : D:\sources\install.wim

Index : 1
Name : Windows 11 Home
Description : Windows 11 Home
Size : 18,452,193,280 bytes

Index : 6
Name : Windows 11 Pro
Description : Windows 11 Pro
Size : 18,912,440,320 bytes

The operation completed successfully.
"#;
        let parsed = parse_dism_wim_info(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].index, 1);
        assert_eq!(parsed[0].name, "Windows 11 Home");
        assert_eq!(parsed[0].size_bytes, 18_452_193_280);
        assert_eq!(parsed[1].index, 6);
        assert_eq!(parsed[1].name, "Windows 11 Pro");
    }

    #[test]
    fn parses_dism_detail_meta_and_maps_release() {
        let detail = r#"
Architecture : x64
Version : 10.0.26100
ServicePack Build : 1742
"#;
        let (ver, arch) = parse_dism_detail_meta(detail);
        assert_eq!(ver, "10.0.26100.1742");
        assert_eq!(arch, "x64");
        assert_eq!(
            detect_os_release_label(&ver, "Windows 11 Pro"),
            "Windows 11 Version 24H2"
        );
        assert_eq!(
            detect_os_release_label("10.0.26200.500", "Windows 11 Pro"),
            "Windows 11 Version 25H2"
        );
        assert_eq!(
            detect_os_release_label("10.0.19045.4291", "Windows 10 Pro"),
            "Windows 10 Version 22H2"
        );
    }

    #[test]
    fn parses_real_wimlib_output() {
        let sample = r#"
Available Images:
-----------------
Index:                  1
Name:                   Windows 11 Home
Description:            Windows 11 Home
Display Name:           Windows 11 Home
Display Description:    Windows 11 Home
Architecture:           x86_64
Total Bytes:            18234112000
Major Version:          10
Build:                  26100
Languages:              en-US

Index:                  6
Name:                   Windows 11 Pro
Description:            Windows 11 Pro
Display Name:           Windows 11 Pro
Architecture:           x86_64
Total Bytes:            18890123000
Major Version:          10
Build:                  26100
Languages:              en-US
"#;
        let parsed = parse_wimlib_info(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].index, 1);
        assert_eq!(parsed[0].architecture, "x64");
        assert_eq!(parsed[0].version, "10.0.26100");
        assert_eq!(parsed[1].index, 6);
        assert_eq!(parsed[1].name, "Windows 11 Pro");
    }
}

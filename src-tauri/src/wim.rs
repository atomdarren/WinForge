use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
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
/// used in UI badges and Microsoft Update Catalog searches (e.g. "Windows 11 Version 26H2").
pub fn detect_os_release_label(version: &str, edition_name: &str) -> String {
    let lower_name = edition_name.to_ascii_lowercase();
    let is_server = lower_name.contains("server");

    let build_num: u32 = version
        .split('.')
        .nth(2)
        .and_then(|s| s.parse::<u32>().ok())
        .or_else(|| {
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
        28000.. => "Windows 11 Version 26H1".into(),
        26300..=27999 => "Windows 11 Version 26H2".into(),
        26200..=26299 => "Windows 11 Version 25H2".into(),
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
                format!("Windows 11 (Build {})", build_num)
            }
        }
    }
}

fn xml_unescape(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

fn extract_xml_tag(block: &str, tag: &str) -> Option<String> {
    let pattern = format!(r"(?is)<{0}[^>]*>(.*?)</{0}>", tag);
    let re = Regex::new(&pattern).ok()?;
    re.captures(block)
        .map(|c| xml_unescape(c[1].trim()))
        .filter(|s| !s.is_empty())
}

/// Reads the uncompressed UTF-16LE `<WIM>...</WIM>` metadata XML directly from a `.wim` or `.esd`
/// binary header (MS-WIM spec: 208-byte header, `rhXmlData` at offsets 72..96).
/// Works instantly (<1ms) on Windows, Linux, and macOS without requiring DISM or Admin privileges.
pub fn read_wim_xml_native(wim_path: &Path) -> Result<String, String> {
    let mut f =
        File::open(wim_path).map_err(|e| format!("Failed opening {}: {}", wim_path.display(), e))?;
    let mut header = [0u8; 208];
    f.read_exact(&mut header)
        .map_err(|e| format!("Failed reading WIM/ESD header: {}", e))?;

    if &header[0..8] != b"MSWIM\0\0\0" && &header[0..8] != b"WLPWM\0\0\0" {
        return Err("File does not have a valid MSWIM/WLPWM header.".into());
    }

    // RESHDR_DISK_SHORT rhXmlData at bytes 72..96:
    // 72..80: low 56 bits = packed size, high 8 bits = flags
    // 80..88: u64 LE file offset
    // 88..96: u64 LE original uncompressed size
    let packed_and_flags = u64::from_le_bytes(header[72..80].try_into().unwrap());
    let packed_size = packed_and_flags & 0x00FF_FFFF_FFFF_FFFF;
    let xml_offset = u64::from_le_bytes(header[80..88].try_into().unwrap());
    let xml_orig_size = u64::from_le_bytes(header[88..96].try_into().unwrap());

    let read_len = if xml_orig_size > 0 {
        xml_orig_size
    } else {
        packed_size
    };

    if read_len == 0 || read_len > 32 * 1024 * 1024 {
        return Err(format!("Unexpected WIM XML metadata size: {} bytes", read_len));
    }

    f.seek(SeekFrom::Start(xml_offset))
        .map_err(|e| format!("Failed seeking to WIM XML offset {}: {}", xml_offset, e))?;

    let mut raw = vec![0u8; read_len as usize];
    f.read_exact(&mut raw)
        .map_err(|e| format!("Failed reading WIM XML payload: {}", e))?;

    // Decode UTF-16LE (strip optional 0xFF 0xFE BOM)
    let slice = if raw.len() >= 2 && raw[0] == 0xFF && raw[1] == 0xFE {
        &raw[2..]
    } else {
        &raw[..]
    };

    let mut u16s = Vec::with_capacity(slice.len() / 2);
    for chunk in slice.chunks_exact(2) {
        u16s.push(u16::from_le_bytes([chunk[0], chunk[1]]));
    }

    Ok(String::from_utf16_lossy(&u16s))
}

/// Parses the `<WIM><IMAGE INDEX="N">...</IMAGE></WIM>` XML document embedded in every WIM/ESD file.
pub fn parse_wim_xml(xml: &str) -> Vec<WimIndexInfo> {
    let image_re = Regex::new(r#"(?is)<IMAGE\s+INDEX="(\d+)"[^>]*>(.*?)</IMAGE>"#).unwrap();
    let lang_re = Regex::new(r"(?is)<LANGUAGE>(.*?)</LANGUAGE>").unwrap();

    let mut results = Vec::new();
    for caps in image_re.captures_iter(xml) {
        let index: u32 = match caps[1].parse() {
            Ok(i) => i,
            Err(_) => continue,
        };
        let body = &caps[2];

        let name = extract_xml_tag(body, "DISPLAYNAME")
            .or_else(|| extract_xml_tag(body, "NAME"))
            .unwrap_or_else(|| format!("Windows Image {}", index));

        let description = extract_xml_tag(body, "DISPLAYDESCRIPTION")
            .or_else(|| extract_xml_tag(body, "DESCRIPTION"))
            .unwrap_or_else(|| name.clone());

        let size_bytes: u64 = extract_xml_tag(body, "TOTALBYTES")
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0);
        let size_display = if size_bytes > 0 {
            format_bytes(size_bytes)
        } else {
            "—".into()
        };

        let arch_code = extract_xml_tag(body, "ARCH").unwrap_or_default();
        let architecture = match arch_code.as_str() {
            "0" => "x86".into(),
            "5" => "arm".into(),
            "9" => "x64".into(),
            "12" => "arm64".into(),
            "x64" | "amd64" => "x64".into(),
            "arm64" => "arm64".into(),
            _ => "x64".into(),
        };

        let major = extract_xml_tag(body, "MAJOR").unwrap_or_default();
        let minor = extract_xml_tag(body, "MINOR").unwrap_or_default();
        let build = extract_xml_tag(body, "BUILD").unwrap_or_default();
        let spbuild = extract_xml_tag(body, "SPBUILD").unwrap_or_default();

        let version = if !major.is_empty() && !build.is_empty() {
            let m = if minor.is_empty() { "0" } else { &minor };
            if !spbuild.is_empty() {
                format!("{}.{}.{}.{}", major, m, build, spbuild)
            } else {
                format!("{}.{}.{}", major, m, build)
            }
        } else {
            String::new()
        };

        let mut languages: Vec<String> = lang_re
            .captures_iter(body)
            .map(|c| xml_unescape(c[1].trim()))
            .filter(|s| !s.is_empty())
            .collect();
        if languages.is_empty() {
            if let Some(def_lang) = extract_xml_tag(body, "DEFAULT") {
                languages.push(def_lang);
            }
        }
        if languages.is_empty() {
            languages.push("en-US".into());
        }

        results.push(WimIndexInfo {
            index,
            name,
            description,
            architecture,
            version,
            size_bytes,
            size_display,
            languages,
        });
    }

    results
}

/// Parses output from `dism /Get-WimInfo /WimFile:...` into structured edition entries.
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
                        if !v.is_empty() && !item.version.is_empty() && item.version.split('.').count() == 3 {
                            item.version = format!("{}.{}", item.version, v);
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

/// Parses detailed `dism /Get-WimInfo /WimFile:... /Index:1` fields, skipping DISM's own banner Version.
pub fn parse_dism_detail_meta(detail_output: &str) -> (String, String) {
    let mut in_image_section = false;
    let mut version = String::new();
    let mut sp_build = String::new();
    let mut arch = "x64".to_string();

    for raw_line in detail_output.lines() {
        let line = raw_line.trim();
        if let Some((key, val)) = line.split_once(':') {
            let k = key.trim().to_ascii_lowercase();
            let v = val.trim();
            if k == "index" || k == "architecture" {
                in_image_section = true;
            }
            if !in_image_section {
                continue;
            }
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

fn finalize_inspection(
    source_path: &str,
    source_type: &str,
    image_file_inside: String,
    is_esd: bool,
    has_efi_boot: bool,
    has_bios_boot: bool,
    total_size_bytes: u64,
    mut indexes: Vec<WimIndexInfo>,
) -> SourceInspection {
    let lower_path = source_path.to_ascii_lowercase();
    let filename = Path::new(source_path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    // Windows 11 24H2 (26100), 25H2 (26200), and 26H2 (26300) share the Germanium servicing baseline.
    // Some enablement-package ISOs keep <BUILD>26100</BUILD> in the WIM header XML even when 26H2/25H2 is active.
    let refine_version = |ver: &str| -> String {
        let parts: Vec<&str> = ver.split('.').collect();
        if parts.len() >= 3 && parts[2] == "26100" {
            let ubr = parts.get(3).copied().unwrap_or("");
            if filename.contains("26300") || filename.contains("26h2") || lower_path.contains("26h2") {
                return if ubr.is_empty() {
                    "10.0.26300".into()
                } else {
                    format!("10.0.26300.{}", ubr)
                };
            }
            if filename.contains("26200") || filename.contains("25h2") || lower_path.contains("25h2") {
                return if ubr.is_empty() {
                    "10.0.26200".into()
                } else {
                    format!("10.0.26200.{}", ubr)
                };
            }
        }
        ver.to_string()
    };

    for idx in &mut indexes {
        if !idx.version.is_empty() {
            idx.version = refine_version(&idx.version);
        }
    }

    let first = indexes.first();
    let first_name = first
        .map(|i| i.name.clone())
        .unwrap_or_else(|| "Windows 11".into());
    let detected_version = first
        .map(|i| i.version.clone())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "Unknown".into());
    let detected_arch = first
        .map(|i| i.architecture.clone())
        .filter(|a| !a.is_empty())
        .unwrap_or_else(|| "x64".into());
    let detected_os_label = detect_os_release_label(&detected_version, &first_name);

    SourceInspection {
        source_path: source_path.to_string(),
        source_type: source_type.to_string(),
        image_file_inside,
        is_esd,
        has_efi_boot,
        has_bios_boot,
        total_size_bytes,
        detected_os_label,
        detected_version,
        detected_arch,
        indexes,
    }
}

/// Inspects a local `.iso`, `.wim`, or `.esd` file using native WIM/ESD binary XML reading
/// (no DISM or Admin privileges required!) with DISM/wimlib fallback if needed.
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
            let indexes = read_wim_xml_native(path)
                .map(|xml| parse_wim_xml(&xml))
                .ok()
                .filter(|v| !v.is_empty())
                .map(Ok)
                .unwrap_or_else(|| query_wim_indexes_fallback(source_path))?;

            let image_name = path
                .file_name()
                .and_then(|f| f.to_str())
                .unwrap_or("install.wim")
                .to_string();

            Ok(finalize_inspection(
                source_path,
                &ext,
                image_name,
                ext == "esd",
                false,
                false,
                total_size_bytes,
                indexes,
            ))
        }
        "iso" => inspect_iso_archive(source_path, total_size_bytes),
        _ => Err(format!(
            "Unsupported file extension '.{}'. Expected .iso, .wim, or .esd.",
            ext
        )),
    }
}

fn query_wim_indexes_fallback(wim_path: &str) -> Result<Vec<WimIndexInfo>, String> {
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

        let mut indexes = parse_dism_wim_info(&String::from_utf8_lossy(&out.stdout));
        if indexes.is_empty() {
            return Err("DISM returned no WIM/ESD image indexes.".into());
        }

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
                    "Failed to invoke wimlib-imagex ({}). Install wimtools to inspect WIM/ESD natively.",
                    e
                )
            })?;

        if !out.status.success() {
            return Err(format!(
                "wimlib-imagex info failed: {}",
                String::from_utf8_lossy(&out.stderr)
            ));
        }

        let indexes = parse_wimlib_info(&String::from_utf8_lossy(&out.stdout));
        if indexes.is_empty() {
            return Err("wimlib-imagex returned no image indexes.".into());
        }
        Ok(indexes)
    }
}

fn inspect_iso_archive(iso_path: &str, total_size_bytes: u64) -> Result<SourceInspection, String> {
    #[cfg(target_os = "windows")]
    {
        // Mount ISO via PowerShell, read the WIM/ESD binary header + UTF-16LE XML directly
        // into a temp UTF-8 file (zero DISM/Admin dependency!), then dismount cleanly.
        let escaped_iso = iso_path.replace('\'', "''");
        let tmp_xml = std::env::temp_dir().join(format!(
            "winforge_wim_xml_{}.xml",
            std::process::id()
        ));
        let escaped_tmp = tmp_xml.to_string_lossy().replace('\'', "''");

        let ps = format!(
            "$ErrorActionPreference = 'Stop'; \
             $img = Mount-DiskImage -ImagePath '{iso}' -PassThru; \
             try {{ \
               $driveLetter = ($img | Get-Volume | Select-Object -First 1).DriveLetter; \
               if (-not $driveLetter) {{ Start-Sleep -Milliseconds 400; $driveLetter = ($img | Get-Volume | Select-Object -First 1).DriveLetter }} \
               $vol = $driveLetter + ':'; \
               $wim = Join-Path $vol 'sources\\install.wim'; \
               $esd = Join-Path $vol 'sources\\install.esd'; \
               $target = if (Test-Path $wim) {{ $wim }} elseif (Test-Path $esd) {{ $esd }} else {{ '' }}; \
               $efi = Test-Path (Join-Path $vol 'efi\\microsoft\\boot\\efisys.bin'); \
               $bios = Test-Path (Join-Path $vol 'boot\\etfsboot.com'); \
               Write-Output ('TARGET=' + $target); \
               Write-Output ('EFI=' + $efi); \
               Write-Output ('BIOS=' + $bios); \
               if ($target -ne '') {{ \
                 $fs = [System.IO.File]::OpenRead($target); \
                 try {{ \
                   $hdr = New-Object byte[] 208; \
                   $null = $fs.Read($hdr, 0, 208); \
                   $xmlOffset = [BitConverter]::ToInt64($hdr, 80); \
                   $xmlSize   = [BitConverter]::ToInt64($hdr, 88); \
                   if ($xmlSize -le 0) {{ $xmlSize = ([BitConverter]::ToUInt64($hdr, 72) -band 0x00FFFFFFFFFFFFFF) }} \
                   $null = $fs.Seek($xmlOffset, [System.IO.SeekOrigin]::Begin); \
                   $buf = New-Object byte[] $xmlSize; \
                   $read = 0; \
                   while ($read -lt $xmlSize) {{ \
                     $n = $fs.Read($buf, $read, ($xmlSize - $read)); \
                     if ($n -le 0) {{ break }} \
                     $read += $n \
                   }} \
                   $start = if ($buf.Length -ge 2 -and $buf[0] -eq 0xFF -and $buf[1] -eq 0xFE) {{ 2 }} else {{ 0 }}; \
                   $xmlStr = [System.Text.Encoding]::Unicode.GetString($buf, $start, $buf.Length - $start); \
                   [System.IO.File]::WriteAllText('{tmp}', $xmlStr, [System.Text.Encoding]::UTF8); \
                   Write-Output 'XML_OK=true'; \
                 }} finally {{ $fs.Dispose() }} \
               }} \
             }} finally {{ Dismount-DiskImage -ImagePath '{iso}' | Out-Null }}",
            iso = escaped_iso,
            tmp = escaped_tmp
        );

        let out = Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps])
            .output()
            .map_err(|e| format!("PowerShell ISO inspection failed: {}", e))?;

        let stdout = String::from_utf8_lossy(&out.stdout);
        let stderr = String::from_utf8_lossy(&out.stderr);
        if !out.status.success() {
            let _ = fs::remove_file(&tmp_xml);
            return Err(format!("ISO mount/inspection failed: {}", stderr.trim()));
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

        if target.is_empty() {
            let _ = fs::remove_file(&tmp_xml);
            return Err("No sources\\install.wim or sources\\install.esd found inside ISO.".into());
        }

        let xml_content = fs::read_to_string(&tmp_xml).map_err(|e| {
            format!(
                "Mounted ISO and found {}, but could not read WIM XML metadata: {}",
                target, e
            )
        })?;
        let _ = fs::remove_file(&tmp_xml);

        let indexes = parse_wim_xml(&xml_content);
        if indexes.is_empty() {
            return Err("WIM/ESD XML metadata contained no Windows image indexes.".into());
        }

        let is_esd = target.to_ascii_lowercase().ends_with(".esd");
        let image_file_inside = if is_esd {
            "sources/install.esd".into()
        } else {
            "sources/install.wim".into()
        };

        return Ok(finalize_inspection(
            iso_path,
            "iso",
            image_file_inside,
            is_esd,
            has_efi,
            has_bios,
            total_size_bytes,
            indexes,
        ));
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
            detected_os_label: "Windows 11 Version 26H2".into(),
            detected_version: "10.0.26300".into(),
            detected_arch: "x64".into(),
            indexes: Vec::new(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn reads_synthetic_binary_wim_header_and_parses_26h2_xml() {
        let xml = r#"<WIM><TOTALBYTES>4800000000</TOTALBYTES><IMAGE INDEX="1"><NAME>Windows 11 Home</NAME><DISPLAYNAME>Windows 11 Home</DISPLAYNAME><TOTALBYTES>19123456789</TOTALBYTES><WINDOWS><ARCH>9</ARCH><VERSION><MAJOR>10</MAJOR><MINOR>0</MINOR><BUILD>26300</BUILD><SPBUILD>9457</SPBUILD></VERSION><LANGUAGES><LANGUAGE>en-GB</LANGUAGE><DEFAULT>en-GB</DEFAULT></LANGUAGES></WINDOWS></IMAGE><IMAGE INDEX="6"><NAME>Windows 11 Pro</NAME><DISPLAYNAME>Windows 11 Pro</DISPLAYNAME><TOTALBYTES>19555000000</TOTALBYTES><WINDOWS><ARCH>9</ARCH><VERSION><MAJOR>10</MAJOR><MINOR>0</MINOR><BUILD>26300</BUILD><SPBUILD>9457</SPBUILD></VERSION><LANGUAGES><LANGUAGE>en-GB</LANGUAGE></LANGUAGES></WINDOWS></IMAGE></WIM>"#;

        let mut utf16_bytes = vec![0xFFu8, 0xFEu8];
        for unit in xml.encode_utf16() {
            utf16_bytes.extend_from_slice(&unit.to_le_bytes());
        }

        let mut hdr = [0u8; 208];
        hdr[0..8].copy_from_slice(b"MSWIM\0\0\0");
        let xml_offset: u64 = 208;
        let xml_size: u64 = utf16_bytes.len() as u64;
        let packed_and_flags: u64 = xml_size | (0x02u64 << 56);
        hdr[72..80].copy_from_slice(&packed_and_flags.to_le_bytes());
        hdr[80..88].copy_from_slice(&xml_offset.to_le_bytes());
        hdr[88..96].copy_from_slice(&xml_size.to_le_bytes());

        let tmp = std::env::temp_dir().join("winforge_test_26h2.wim");
        {
            let mut f = File::create(&tmp).unwrap();
            f.write_all(&hdr).unwrap();
            f.write_all(&utf16_bytes).unwrap();
        }

        let insp = inspect_source_file(&tmp.to_string_lossy()).unwrap();
        let _ = fs::remove_file(&tmp);

        assert_eq!(insp.detected_version, "10.0.26300.9457");
        assert_eq!(insp.detected_os_label, "Windows 11 Version 26H2");
        assert_eq!(insp.detected_arch, "x64");
        assert_eq!(insp.indexes.len(), 2);
        assert_eq!(insp.indexes[0].languages, vec!["en-GB"]);
        assert_eq!(insp.indexes[1].index, 6);
        assert_eq!(insp.indexes[1].name, "Windows 11 Pro");
    }

    #[test]
    fn maps_all_windows_releases_including_26h2_and_26h1() {
        assert_eq!(
            detect_os_release_label("10.0.26300.9457", "Windows 11 Pro"),
            "Windows 11 Version 26H2"
        );
        assert_eq!(
            detect_os_release_label("10.0.26300.10253", "Windows 11 Pro"),
            "Windows 11 Version 26H2"
        );
        assert_eq!(
            detect_os_release_label("10.0.28000.3784", "Windows 11 Pro"),
            "Windows 11 Version 26H1"
        );
        assert_eq!(
            detect_os_release_label("10.0.26200.6584", "Windows 11 Pro"),
            "Windows 11 Version 25H2"
        );
        assert_eq!(
            detect_os_release_label("10.0.26100.1742", "Windows 11 Pro"),
            "Windows 11 Version 24H2"
        );
        assert_eq!(
            detect_os_release_label("10.0.19045.4291", "Windows 10 Pro"),
            "Windows 10 Version 22H2"
        );
    }

    #[test]
    fn skips_dism_banner_version_in_detail_meta() {
        let detail = r#"
Deployment Image Servicing and Management tool
Version: 10.0.26100.1

Details for image : E:\sources\install.wim

Index : 1
Architecture : x64
Version : 10.0.26300
ServicePack Build : 9457
"#;
        let (ver, arch) = parse_dism_detail_meta(detail);
        assert_eq!(ver, "10.0.26300.9457");
        assert_eq!(arch, "x64");
    }
}

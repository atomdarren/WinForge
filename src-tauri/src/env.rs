use std::path::PathBuf;
use std::process::Command;

use crate::models::{HostEnvironment, ToolStatus};

fn which_tool(candidates: &[&str]) -> Option<PathBuf> {
    for candidate in candidates {
        let p = PathBuf::from(candidate);
        if p.is_absolute() && p.exists() {
            return Some(p);
        }
        #[cfg(target_os = "windows")]
        let lookup_cmd = ("where", *candidate);
        #[cfg(not(target_os = "windows"))]
        let lookup_cmd = ("which", *candidate);

        if let Ok(out) = Command::new(lookup_cmd.0).arg(lookup_cmd.1).output() {
            if out.status.success() {
                let stdout = String::from_utf8_lossy(&out.stdout);
                if let Some(first) = stdout.lines().find(|l| !l.trim().is_empty()) {
                    return Some(PathBuf::from(first.trim()));
                }
            }
        }
    }
    None
}

fn check_version(path: &PathBuf, args: &[&str]) -> Option<String> {
    let out = Command::new(path).args(args).output().ok()?;
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    combined
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(|s| s.chars().take(80).collect())
}

#[cfg(target_os = "windows")]
fn check_is_elevated() -> bool {
    // `net session` succeeds only when running with Administrator privileges on Windows.
    Command::new("net")
        .arg("session")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn check_is_elevated() -> bool {
    Command::new("id")
        .arg("-u")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim() == "0")
        .unwrap_or(false)
}

pub fn detect_host_environment() -> HostEnvironment {
    let os = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let is_windows = cfg!(target_os = "windows");
    let is_elevated = check_is_elevated();

    let dism_path = which_tool(&["dism.exe", r"C:\Windows\System32\dism.exe"]);
    let oscdimg_path = which_tool(&[
        "oscdimg.exe",
        r"C:\Program Files (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg\oscdimg.exe",
        r"C:\Program Files (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\x86\Oscdimg\oscdimg.exe",
        r"C:\Program Files (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\arm64\Oscdimg\oscdimg.exe",
    ]);
    let wimlib_path = which_tool(&["wimlib-imagex", "wimlib-imagex.exe"]);
    let xorriso_path = which_tool(&["xorriso", "xorriso.exe"]);
    let sevenzip_path = which_tool(&[
        "7z",
        "7z.exe",
        r"C:\Program Files\7-Zip\7z.exe",
        r"C:\Program Files (x86)\7-Zip\7z.exe",
    ]);
    let pwsh_path = which_tool(&["pwsh", "powershell.exe", "powershell"]);

    let tools = vec![
        ToolStatus {
            name: "DISM".into(),
            available: dism_path.is_some(),
            version: dism_path.as_ref().and_then(|p| check_version(p, &["/?"])),
            path: dism_path.as_ref().map(|p| p.display().to_string()),
            required_on_platform: is_windows,
            notes: if is_windows {
                "Built-in Windows Deployment Image Servicing and Management".into()
            } else {
                "Windows-only; use wimlib-imagex or export PowerShell build bundle".into()
            },
        },
        ToolStatus {
            name: "oscdimg".into(),
            available: oscdimg_path.is_some(),
            version: None,
            path: oscdimg_path.as_ref().map(|p| p.display().to_string()),
            required_on_platform: false,
            notes: "Optional Windows ADK ISO tool (WinForge falls back to built-in Windows IMAPI2 automatically)".into(),
        },
        ToolStatus {
            name: "Windows IMAPI2".into(),
            available: is_windows,
            version: if is_windows { Some("Built-in".into()) } else { None },
            path: if is_windows { Some("IMAPI2FS.MsftFileSystemImage".into()) } else { None },
            required_on_platform: is_windows,
            notes: "Built-in Windows dual-boot BIOS + UEFI UDF ISO writer (zero ADK required)".into(),
        },
        ToolStatus {
            name: "wimlib-imagex".into(),
            available: wimlib_path.is_some(),
            version: wimlib_path
                .as_ref()
                .and_then(|p| check_version(p, &["--version"])),
            path: wimlib_path.as_ref().map(|p| p.display().to_string()),
            required_on_platform: !is_windows,
            notes: "Cross-platform WIM/ESD inspection, export, and LZMS/LZX compression".into(),
        },
        ToolStatus {
            name: "xorriso".into(),
            available: xorriso_path.is_some(),
            version: xorriso_path
                .as_ref()
                .and_then(|p| check_version(p, &["-version"])),
            path: xorriso_path.as_ref().map(|p| p.display().to_string()),
            required_on_platform: !is_windows,
            notes: "Cross-platform bootable ISO-9660/UDF builder (alternative to oscdimg)".into(),
        },
        ToolStatus {
            name: "7-Zip".into(),
            available: sevenzip_path.is_some(),
            version: sevenzip_path
                .as_ref()
                .and_then(|p| check_version(p, &["i"])),
            path: sevenzip_path.as_ref().map(|p| p.display().to_string()),
            required_on_platform: !is_windows,
            notes: "Fast ISO extraction without mounting loopback devices".into(),
        },
        ToolStatus {
            name: "PowerShell".into(),
            available: pwsh_path.is_some(),
            version: pwsh_path
                .as_ref()
                .and_then(|p| check_version(p, &["-NoProfile", "-Command", "$PSVersionTable.PSVersion.ToString()"])),
            path: pwsh_path.as_ref().map(|p| p.display().to_string()),
            required_on_platform: is_windows,
            notes: "Used for ISO mounting and registry/script automation on Windows".into(),
        },
    ];

    let can_run_native_build = if is_windows {
        dism_path.is_some()
    } else {
        wimlib_path.is_some() && xorriso_path.is_some() && sevenzip_path.is_some()
    };

    HostEnvironment {
        os,
        arch,
        is_elevated,
        can_run_native_build,
        tools,
    }
}

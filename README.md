# WinForge — Custom Windows ISO & WIM Creator

A modern **Tauri v2 + React + TypeScript + Rust** desktop application for creating customized, debloated, and unattended Windows 10 / 11 ISO and WIM/ESD images.

## Features

- **Source ISO / WIM / ESD Engine**: Inspect Windows ISO, `install.wim`, and `install.esd` edition indexes via `DISM` (Windows) or `wimlib-imagex` + `7z` (Linux/macOS), export a single edition, convert ESD ↔ WIM, and choose LZX (`max`), XPRESS (`fast`), `none`, or LZMS solid (`recovery` `.esd`) compression.
- **Unattended Setup (`autounattend.xml`)**: Full Windows 10/11 answer file generator with live XML preview — Windows 11 TPM/Secure Boot/RAM/CPU/Storage bypasses (`LabConfig`), `OOBE\BypassNRO`, local Administrator account creation, AutoLogon, timezone/locale/keyboard, product key presets, BitLocker auto-encryption opt-out, and automatic `FirstLogon.ps1` execution.
- **Debloat & Optional Features**: Curated & searchable Appx removal list (Copilot, Recall, Bing, Clipchamp, Solitaire, Teams, etc.), custom Appx patterns, OneDrive & Edge shortcut cleanup, WinSxS `/StartComponentCleanup /ResetBase`, and DISM Optional Features (WSL, Hyper-V, Virtual Machine Platform, Sandbox, .NET 3.5).
- **Offline Registry Tweaks**: Patches mounted WIM `SOFTWARE`, `SYSTEM`, and `Default\NTUSER.DAT` hives directly (telemetry, Bing search, classic right-click menu, file extensions, hidden files, dark mode, left taskbar, Win32 long paths, RDP, Game DVR).
- **Slipstream Drivers, Updates & Apps**: Queue `.inf` driver folders (`/Add-Driver /Recurse` + optional `/ForceUnsigned`), `.msu`/`.cab` updates, staged offline `.exe`/`.msi`/`.ps1` installers (`sources\$OEM$\$$\Setup\Apps`), Winget first-boot packages, and custom `SetupComplete.cmd` / `FirstLogon.ps1` hooks.
- **Bootable ISO Mastering & Bundle Export**: Builds dual-boot BIOS + UEFI UDF 1.02 ISOs via Windows ADK `oscdimg.exe` (with `efisys_noprompt.bin` option) or `xorriso`, plus exports a complete standalone Windows PowerShell build bundle (`build-iso.ps1`, `autounattend.xml`, `offline-registry.ps1`, `SetupComplete.cmd`, `FirstLogon.ps1`, `profile.json`).
- **Presets & JSON Profiles**: Includes Clean Pro, Gaming / Low-Latency, Developer & VM Lab, and Enterprise IT Golden Image presets with JSON save/load.

## Running Locally

### Prerequisites
- Node.js 20+ & Rust 1.77+
- **Windows (for full native DISM servicing & ISO mastering)**:
  - Run WinForge as **Administrator**
  - Built-in `dism.exe` + PowerShell
  - [Windows ADK Deployment Tools](https://learn.microsoft.com/en-us/windows-hardware/get-started/adk-install) (provides `oscdimg.exe`)
- **Linux / macOS (for cross-platform WIM export, unattend injection & ISO mastering)**:
  - `wimtools` (`wimlib-imagex`), `p7zip-full` (`7z`), and `xorriso`

### Development
```bash
npm install
npm run tauri dev
```

### Production Desktop Installer Build
```bash
npm run tauri build
```

### Tests
```bash
npm run build
cd src-tauri && cargo test
```

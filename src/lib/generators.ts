import type { GeneratedArtifacts, ProjectConfig } from '../types';

function xmlEscape(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function psEscape(input: string): string {
  return input.replaceAll("'", "''");
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || 'installer.exe';
}

interface RegOp {
  hive: 'SOFTWARE' | 'SYSTEM' | 'DEFAULT';
  key: string;
  name: string;
  regType: 'REG_DWORD' | 'REG_SZ';
  value: string;
}

const TWEAK_REG_OPS: Record<string, RegOp[]> = {
  disable_telemetry: [
    { hive: 'SOFTWARE', key: 'Policies\\Microsoft\\Windows\\DataCollection', name: 'AllowTelemetry', regType: 'REG_DWORD', value: '0' },
    { hive: 'SOFTWARE', key: 'Policies\\Microsoft\\Windows\\DataCollection', name: 'DoNotShowFeedbackNotifications', regType: 'REG_DWORD', value: '1' },
  ],
  disable_advertising_id: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', name: 'Enabled', regType: 'REG_DWORD', value: '0' },
  ],
  disable_consumer_features: [
    { hive: 'SOFTWARE', key: 'Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', regType: 'REG_DWORD', value: '1' },
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SilentInstalledAppsEnabled', regType: 'REG_DWORD', value: '0' },
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338389Enabled', regType: 'REG_DWORD', value: '0' },
  ],
  disable_bing_search: [
    { hive: 'DEFAULT', key: 'Software\\Policies\\Microsoft\\Windows\\Explorer', name: 'DisableSearchBoxSuggestions', regType: 'REG_DWORD', value: '1' },
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Search', name: 'BingSearchEnabled', regType: 'REG_DWORD', value: '0' },
  ],
  disable_copilot: [
    { hive: 'SOFTWARE', key: 'Policies\\Microsoft\\Windows\\WindowsCopilot', name: 'TurnOffWindowsCopilot', regType: 'REG_DWORD', value: '1' },
    { hive: 'DEFAULT', key: 'Software\\Policies\\Microsoft\\Windows\\WindowsCopilot', name: 'TurnOffWindowsCopilot', regType: 'REG_DWORD', value: '1' },
  ],
  disable_recall: [
    { hive: 'SOFTWARE', key: 'Policies\\Microsoft\\Windows\\WindowsAI', name: 'DisableAIDataAnalysis', regType: 'REG_DWORD', value: '1' },
  ],
  disable_widgets: [
    { hive: 'SOFTWARE', key: 'Policies\\Microsoft\\Dsh', name: 'AllowNewsAndInterests', regType: 'REG_DWORD', value: '0' },
  ],
  disable_chat_icon: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'TaskbarMn', regType: 'REG_DWORD', value: '0' },
  ],
  taskbar_left_align: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'TaskbarAl', regType: 'REG_DWORD', value: '0' },
  ],
  hide_task_view: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'ShowTaskViewButton', regType: 'REG_DWORD', value: '0' },
  ],
  classic_context_menu: [
    { hive: 'DEFAULT', key: 'Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32', name: '', regType: 'REG_SZ', value: '' },
  ],
  show_file_extensions: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'HideFileExt', regType: 'REG_DWORD', value: '0' },
  ],
  show_hidden_files: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'Hidden', regType: 'REG_DWORD', value: '1' },
  ],
  explorer_open_this_pc: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'LaunchTo', regType: 'REG_DWORD', value: '1' },
  ],
  dark_mode: [
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'AppsUseLightTheme', regType: 'REG_DWORD', value: '0' },
    { hive: 'DEFAULT', key: 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'SystemUsesLightTheme', regType: 'REG_DWORD', value: '0' },
  ],
  disable_fast_startup: [
    { hive: 'SYSTEM', key: 'ControlSet001\\Control\\Session Manager\\Power', name: 'HiberbootEnabled', regType: 'REG_DWORD', value: '0' },
  ],
  disable_game_dvr: [
    { hive: 'DEFAULT', key: 'System\\GameConfigStore', name: 'GameDVR_Enabled', regType: 'REG_DWORD', value: '0' },
  ],
  enable_long_paths: [
    { hive: 'SYSTEM', key: 'ControlSet001\\Control\\FileSystem', name: 'LongPathsEnabled', regType: 'REG_DWORD', value: '1' },
  ],
  disable_sticky_keys: [
    { hive: 'DEFAULT', key: 'Control Panel\\Accessibility\\StickyKeys', name: 'Flags', regType: 'REG_SZ', value: '506' },
  ],
  enable_rdp: [
    { hive: 'SYSTEM', key: 'ControlSet001\\Control\\Terminal Server', name: 'fDenyTSConnections', regType: 'REG_DWORD', value: '0' },
  ],
};

export function generateAutounattendXmlLocal(cfg: ProjectConfig): string {
  const u = cfg.unattend;
  const lang = u.language.trim() || 'en-US';
  const kbd = u.keyboardLayout.trim() || '0409:00000409';
  const tz = u.timezone.trim() || 'UTC';

  const peCmds: Array<{ order: number; desc: string; cmd: string }> = [];
  let ord = 1;
  if (u.bypassTpm) peCmds.push({ order: ord++, desc: 'Bypass TPM 2.0 check', cmd: 'reg add "HKLM\\SYSTEM\\Setup\\LabConfig" /v BypassTPMCheck /t REG_DWORD /d 1 /f' });
  if (u.bypassSecureBoot) peCmds.push({ order: ord++, desc: 'Bypass Secure Boot check', cmd: 'reg add "HKLM\\SYSTEM\\Setup\\LabConfig" /v BypassSecureBootCheck /t REG_DWORD /d 1 /f' });
  if (u.bypassRam) peCmds.push({ order: ord++, desc: 'Bypass RAM check', cmd: 'reg add "HKLM\\SYSTEM\\Setup\\LabConfig" /v BypassRAMCheck /t REG_DWORD /d 1 /f' });
  if (u.bypassCpu) peCmds.push({ order: ord++, desc: 'Bypass CPU check', cmd: 'reg add "HKLM\\SYSTEM\\Setup\\LabConfig" /v BypassCPUCheck /t REG_DWORD /d 1 /f' });
  if (u.bypassStorage) peCmds.push({ order: ord++, desc: 'Bypass Storage check', cmd: 'reg add "HKLM\\SYSTEM\\Setup\\LabConfig" /v BypassStorageCheck /t REG_DWORD /d 1 /f' });
  if (u.disableBitlocker) peCmds.push({ order: ord++, desc: 'Prevent automatic BitLocker Device Encryption', cmd: 'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\BitLocker" /v PreventDeviceEncryption /t REG_DWORD /d 1 /f' });

  const peRunSync = peCmds.length
    ? `      <RunSynchronous>\n${peCmds
        .map(
          (c) => `        <RunSynchronousCommand wcm:action="add">
          <Order>${c.order}</Order>
          <Description>${xmlEscape(c.desc)}</Description>
          <Path>${xmlEscape(c.cmd)}</Path>
        </RunSynchronousCommand>`
        )
        .join('\n')}\n      </RunSynchronous>\n`
    : '';

  const imageInstall = u.autoSelectEdition
    ? `      <ImageInstall>
        <OSImage>
          <InstallFrom>
            <MetaData wcm:action="add">
              <Key>/IMAGE/INDEX</Key>
              <Value>${Math.max(1, cfg.source.selectedIndex)}</Value>
            </MetaData>
          </InstallFrom>
          <WillShowUI>OnError</WillShowUI>
        </OSImage>
      </ImageInstall>\n`
    : '';

  const specCmds: Array<{ order: number; desc: string; cmd: string }> = [];
  let sOrd = 1;
  if (u.bypassNro) specCmds.push({ order: sOrd++, desc: 'Enable BypassNRO for offline local accounts', cmd: 'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\OOBE" /v BypassNRO /t REG_DWORD /d 1 /f' });
  if (u.disableBitlocker) specCmds.push({ order: sOrd++, desc: 'Disable automatic BitLocker encryption', cmd: 'reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\BitLocker" /v PreventDeviceEncryption /t REG_DWORD /d 1 /f' });

  const specBlock = specCmds.length
    ? `    <component name="Microsoft-Windows-Deployment" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
      <RunSynchronous>
${specCmds
  .map(
    (c) => `        <RunSynchronousCommand wcm:action="add">
          <Order>${c.order}</Order>
          <Description>${xmlEscape(c.desc)}</Description>
          <Path>${xmlEscape(c.cmd)}</Path>
        </RunSynchronousCommand>`
  )
  .join('\n')}
      </RunSynchronous>
    </component>\n`
    : '';

  const userAccounts =
    u.createLocalUser && u.username.trim()
      ? `      <UserAccounts>
        <LocalAccounts>
          <LocalAccount wcm:action="add">
            <Name>${xmlEscape(u.username.trim())}</Name>
            <DisplayName>${xmlEscape(u.username.trim())}</DisplayName>
            <Group>Administrators</Group>
            <Password>
              <Value>${xmlEscape(u.password)}</Value>
              <PlainText>true</PlainText>
            </Password>
          </LocalAccount>
        </LocalAccounts>
      </UserAccounts>\n`
      : '';

  const autoLogon =
    u.createLocalUser && u.autoLogon && u.username.trim()
      ? `      <AutoLogon>
        <Enabled>true</Enabled>
        <Username>${xmlEscape(u.username.trim())}</Username>
        <LogonCount>1</LogonCount>
        <Password>
          <Value>${xmlEscape(u.password)}</Value>
          <PlainText>true</PlainText>
        </Password>
      </AutoLogon>\n`
      : '';

  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by WinForge Custom Windows ISO & WIM Creator -->
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <settings pass="windowsPE">
    <component name="Microsoft-Windows-International-Core-WinPE" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <SetupUILanguage>
        <UILanguage>${xmlEscape(lang)}</UILanguage>
      </SetupUILanguage>
      <InputLocale>${xmlEscape(kbd)}</InputLocale>
      <SystemLocale>${xmlEscape(lang)}</SystemLocale>
      <UILanguage>${xmlEscape(lang)}</UILanguage>
      <UserLocale>${xmlEscape(lang)}</UserLocale>
    </component>
    <component name="Microsoft-Windows-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
${peRunSync}${imageInstall}      <UserData>
        <AcceptEula>${u.skipEula ? 'true' : 'false'}</AcceptEula>
        <ProductKey>
          <Key>${xmlEscape(u.productKey.trim())}</Key>
          <WillShowUI>Never</WillShowUI>
        </ProductKey>
      </UserData>
    </component>
  </settings>

  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <ComputerName>${xmlEscape(u.computerName.trim() || '*')}</ComputerName>
      <TimeZone>${xmlEscape(tz)}</TimeZone>
    </component>
${specBlock}  </settings>

  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <InputLocale>${xmlEscape(kbd)}</InputLocale>
      <SystemLocale>${xmlEscape(lang)}</SystemLocale>
      <UILanguage>${xmlEscape(lang)}</UILanguage>
      <UserLocale>${xmlEscape(lang)}</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideEULAPage>${u.skipEula ? 'true' : 'false'}</HideEULAPage>
        <HideLocalAccountScreen>${u.createLocalUser ? 'true' : 'false'}</HideLocalAccountScreen>
        <HideOEMRegistrationScreen>true</HideOEMRegistrationScreen>
        <HideOnlineAccountScreens>${u.bypassNro ? 'true' : 'false'}</HideOnlineAccountScreens>
        <HideWirelessSetupInOOBE>${u.skipOobeNetwork ? 'true' : 'false'}</HideWirelessSetupInOOBE>
        <ProtectYourPC>${u.skipOobePrivacy ? '3' : '1'}</ProtectYourPC>
      </OOBE>
${userAccounts}${autoLogon}      <FirstLogonCommands>
        <SynchronousCommand wcm:action="add">
          <Order>1</Order>
          <Description>Run WinForge FirstLogon post-setup script</Description>
          <CommandLine>powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SystemRoot%\\Setup\\Scripts\\FirstLogon.ps1"</CommandLine>
          <RequiresUserInput>false</RequiresUserInput>
        </SynchronousCommand>
      </FirstLogonCommands>
    </component>
  </settings>
</unattend>
`;
}

export function generateArtifactsLocal(cfg: ProjectConfig): GeneratedArtifacts {
  const autounattendXml = generateAutounattendXmlLocal(cfg);

  // SetupComplete.cmd
  const scLines: string[] = [
    '@echo off',
    'setlocal EnableDelayedExpansion',
    'echo [WinForge] Running SetupComplete.cmd >> "%SystemRoot%\\Panther\\WinForge.log"',
    '',
  ];
  if (cfg.debloat.removeOnedrive) {
    scLines.push('rem Remove OneDrive setup stub');
    scLines.push('if exist "%SystemRoot%\\SysWOW64\\OneDriveSetup.exe" del /f /q "%SystemRoot%\\SysWOW64\\OneDriveSetup.exe"');
    scLines.push('if exist "%SystemRoot%\\System32\\OneDriveSetup.exe" del /f /q "%SystemRoot%\\System32\\OneDriveSetup.exe"');
    scLines.push('');
  }
  if (cfg.debloat.removeEdgeShortcuts) {
    scLines.push('rem Remove Public Desktop Edge shortcuts');
    scLines.push('del /f /q "%Public%\\Desktop\\Microsoft Edge.lnk" 2>nul');
    scLines.push('');
  }
  const setupApps = cfg.slipstream.customApps.filter((a) => a.runPhase === 'setupcomplete');
  if (setupApps.length) {
    scLines.push('rem Install staged silent applications');
    for (const app of setupApps) {
      const file = basename(app.installerPath);
      scLines.push(`echo [WinForge] Installing ${app.name} >> "%SystemRoot%\\Panther\\WinForge.log"`);
      if (file.toLowerCase().endsWith('.msi')) {
        scLines.push(`msiexec.exe /i "%SystemRoot%\\Setup\\Apps\\${file}" ${app.silentArgs.trim() || '/qn /norestart'}`);
      } else if (file.toLowerCase().endsWith('.ps1')) {
        scLines.push(`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SystemRoot%\\Setup\\Apps\\${file}"`);
      } else {
        scLines.push(`start /wait "" "%SystemRoot%\\Setup\\Apps\\${file}" ${app.silentArgs.trim()}`);
      }
    }
    scLines.push('');
  }
  if (cfg.slipstream.customSetupComplete.trim()) {
    scLines.push('rem User custom SetupComplete commands');
    scLines.push(cfg.slipstream.customSetupComplete.trim());
    scLines.push('');
  }
  scLines.push('echo [WinForge] SetupComplete finished. >> "%SystemRoot%\\Panther\\WinForge.log"');
  scLines.push('exit /b 0');

  // FirstLogon.ps1
  const flLines: string[] = [
    '# Generated by WinForge Custom Windows ISO & WIM Creator',
    "$ErrorActionPreference = 'Continue'",
    "$Log = Join-Path $env:LOCALAPPDATA 'WinForge-FirstLogon.log'",
    'Start-Transcript -Path $Log -Append | Out-Null',
    "Write-Host '[WinForge] Starting first-logon customization...'",
    '',
  ];
  if (cfg.debloat.removeAppxPackages.length) {
    flLines.push('# Safety pass: remove residual user-scoped Appx packages');
    flLines.push(`$BloatPackages = @(\n  ${cfg.debloat.removeAppxPackages.map((p) => `'${psEscape(p)}'`).join(',\n  ')}\n)`);
    flLines.push('foreach ($pkg in $BloatPackages) {');
    flLines.push('  Get-AppxPackage -Name "*$pkg*" | Remove-AppxPackage -ErrorAction SilentlyContinue');
    flLines.push('}');
    flLines.push('');
  }
  const firstApps = cfg.slipstream.customApps.filter((a) => a.runPhase !== 'setupcomplete');
  if (firstApps.length) {
    flLines.push('# Install First-Logon custom applications');
    for (const app of firstApps) {
      const file = basename(app.installerPath);
      flLines.push(`Write-Host '[WinForge] Installing ${psEscape(app.name)}...'`);
      flLines.push(`$p = Join-Path $env:SystemRoot 'Setup\\Apps\\${psEscape(file)}'`);
      flLines.push(`if (Test-Path $p) { Start-Process -FilePath $p -ArgumentList '${psEscape(app.silentArgs.trim())}' -Wait }`);
    }
    flLines.push('');
  }
  if (cfg.slipstream.wingetPackages.length) {
    flLines.push('# Install Winget applications when online');
    flLines.push(`$WingetIds = @(${cfg.slipstream.wingetPackages.map((id) => `'${psEscape(id)}'`).join(', ')})`);
    flLines.push('if (Get-Command winget -ErrorAction SilentlyContinue) {');
    flLines.push('  foreach ($id in $WingetIds) {');
    flLines.push('    Write-Host "[WinForge] winget install $id"');
    flLines.push('    winget install --id $id -e --silent --accept-package-agreements --accept-source-agreements');
    flLines.push('  }');
    flLines.push('} else {');
    flLines.push("  Write-Warning '[WinForge] winget not available yet; skipping winget installs.'");
    flLines.push('}');
    flLines.push('');
  }
  if (cfg.slipstream.customFirstLogon.trim()) {
    flLines.push('# User custom FirstLogon script');
    flLines.push(cfg.slipstream.customFirstLogon.trim());
    flLines.push('');
  }
  flLines.push("Write-Host '[WinForge] First-logon tasks complete.'");
  flLines.push('Stop-Transcript | Out-Null');

  // offline-registry.ps1
  const regLines: string[] = [
    'param([Parameter(Mandatory=$true)][string]$MountDir)',
    "$ErrorActionPreference = 'Stop'",
    'Write-Host "[WinForge] Loading offline registry hives from $MountDir..."',
    '',
    'reg load HKLM\\WIM_SOFTWARE "$MountDir\\Windows\\System32\\config\\SOFTWARE" | Out-Null',
    'reg load HKLM\\WIM_SYSTEM   "$MountDir\\Windows\\System32\\config\\SYSTEM" | Out-Null',
    'reg load HKLM\\WIM_DEFAULT  "$MountDir\\Users\\Default\\NTUSER.DAT" | Out-Null',
    '',
    'try {',
  ];
  if (cfg.debloat.removeOnedrive) {
    regLines.push('  # Remove OneDriveSetup from Default User Run key');
    regLines.push('  reg delete "HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" /v OneDriveSetup /f 2>$null | Out-Null');
  }
  for (const tid of cfg.tweaks.enabledTweaks) {
    const ops = TWEAK_REG_OPS[tid];
    if (!ops?.length) continue;
    regLines.push(`  # Tweak: ${tid}`);
    for (const op of ops) {
      const fullKey = `HKLM\\WIM_${op.hive}\\${op.key}`;
      if (!op.name) {
        regLines.push(`  reg add "${fullKey}" /ve /t ${op.regType} /d "${op.value}" /f | Out-Null`);
      } else {
        regLines.push(`  reg add "${fullKey}" /v "${op.name}" /t ${op.regType} /d "${op.value}" /f | Out-Null`);
      }
    }
  }
  regLines.push('} finally {');
  regLines.push('  [GC]::Collect()');
  regLines.push('  Start-Sleep -Seconds 1');
  regLines.push('  reg unload HKLM\\WIM_DEFAULT  | Out-Null');
  regLines.push('  reg unload HKLM\\WIM_SYSTEM   | Out-Null');
  regLines.push('  reg unload HKLM\\WIM_SOFTWARE | Out-Null');
  regLines.push("  Write-Host '[WinForge] Offline registry hives unloaded cleanly.'");
  regLines.push('}');

  // build-iso.ps1
  const srcPath = cfg.source.sourcePath.trim() || 'C:\\ISOs\\Win11_24H2_English_x64.iso';
  const workDir = cfg.source.workDir.trim() || 'C:\\WinForgeWork';
  const outIso = cfg.output.outputIsoPath.trim() || 'C:\\WinForgeOutput\\WinForge_Custom.iso';
  const volLabel = cfg.output.volumeLabel.trim() || 'WINFORGE';
  const efiBin = cfg.output.noPromptBoot ? 'efisys_noprompt.bin' : 'efisys.bin';
  const bLines: string[] = [
    '#Requires -RunAsAdministrator',
    `# WinForge Custom Windows ISO & WIM Build Script — Project: ${cfg.projectName}`,
    '# Run in an elevated PowerShell 5.1/7+ terminal on Windows 10/11.',
    "$ErrorActionPreference = 'Stop'",
    '',
    `$SourcePath  = '${psEscape(srcPath)}'`,
    `$WorkDir     = '${psEscape(workDir)}'`,
    "$IsoExtract  = Join-Path $WorkDir 'iso'",
    "$MountDir    = Join-Path $WorkDir 'mount'",
    `$OutputIso   = '${psEscape(outIso)}'`,
    `$VolumeLabel = '${psEscape(volLabel)}'`,
    `$ImageIndex  = ${Math.max(1, cfg.source.selectedIndex)}`,
    '$ScriptRoot  = Split-Path -Parent $MyInvocation.MyCommand.Path',
    '',
    "Write-Host '==> [1/8] Preparing workspace directories' -ForegroundColor Cyan",
    'New-Item -ItemType Directory -Force -Path $IsoExtract, $MountDir, (Split-Path -Parent $OutputIso) | Out-Null',
    '',
    "Write-Host '==> [2/8] Extracting Windows ISO' -ForegroundColor Cyan",
    '$disk = Mount-DiskImage -ImagePath $SourcePath -PassThru',
    'try {',
    "  $drive = ($disk | Get-Volume).DriveLetter + ':\\'",
    '  robocopy $drive $IsoExtract /E /R:1 /W:1 /NFL /NDL | Out-Null',
    '} finally {',
    '  Dismount-DiskImage -ImagePath $SourcePath | Out-Null',
    '}',
    'Get-ChildItem -Path $IsoExtract -Recurse | ForEach-Object { $_.IsReadOnly = $false }',
    '',
    "Write-Host '==> [3/8] Exporting selected edition index (and converting ESD -> WIM if needed)' -ForegroundColor Cyan",
    "$SrcWim = Join-Path $IsoExtract 'sources\\install.wim'",
    "$SrcEsd = Join-Path $IsoExtract 'sources\\install.esd'",
    '$ActiveSource = if (Test-Path $SrcWim) { $SrcWim } else { $SrcEsd }',
    "$WorkWim = Join-Path $WorkDir 'install_work.wim'",
    'dism.exe /Export-Image /SourceImageFile:"$ActiveSource" /SourceIndex:$ImageIndex /DestinationImageFile:"$WorkWim" /Compress:max /CheckIntegrity',
    'Remove-Item -Force -ErrorAction SilentlyContinue $SrcWim, $SrcEsd',
    '',
    "Write-Host '==> [4/8] Mounting WIM image via DISM' -ForegroundColor Cyan",
    'dism.exe /Mount-Wim /WimFile:"$WorkWim" /Index:1 /MountDir:"$MountDir"',
    '',
    'try {',
    "  Write-Host '==> [5/8] Applying debloat, features, drivers, and updates' -ForegroundColor Cyan",
  ];
  if (cfg.debloat.removeAppxPackages.length) {
    bLines.push(`  $RemoveAppx = @(${cfg.debloat.removeAppxPackages.map((p) => `'${psEscape(p)}'`).join(', ')})`);
    bLines.push('  $Provisioned = Get-AppxProvisionedPackage -Path $MountDir');
    bLines.push('  foreach ($pattern in $RemoveAppx) {');
    bLines.push('    $Provisioned | Where-Object { $_.DisplayName -like "*$pattern*" } | ForEach-Object {');
    bLines.push('      Remove-AppxProvisionedPackage -Path $MountDir -PackageName $_.PackageName | Out-Null');
    bLines.push('    }');
    bLines.push('  }');
  }
  for (const f of cfg.debloat.enableFeatures) {
    bLines.push(`  dism.exe /Image:"$MountDir" /Enable-Feature /FeatureName:"${f}" /All /NoRestart`);
  }
  for (const f of cfg.debloat.disableFeatures) {
    bLines.push(`  dism.exe /Image:"$MountDir" /Disable-Feature /FeatureName:"${f}" /Remove /NoRestart`);
  }
  for (const d of cfg.slipstream.driverFolders) {
    bLines.push(`  dism.exe /Image:"$MountDir" /Add-Driver /Driver:"${d}" /Recurse${cfg.slipstream.forceUnsignedDrivers ? ' /ForceUnsigned' : ''}`);
  }
  for (const u of cfg.slipstream.updatePackages) {
    bLines.push(`  dism.exe /Image:"$MountDir" /Add-Package /PackagePath:"${u}"`);
  }
  bLines.push('');
  bLines.push("  Write-Host '==> [6/8] Applying offline registry tweaks' -ForegroundColor Cyan");
  bLines.push("  & (Join-Path $ScriptRoot 'offline-registry.ps1') -MountDir $MountDir");
  if (cfg.debloat.cleanupComponentStore) {
    bLines.push('  dism.exe /Image:"$MountDir" /Cleanup-Image /StartComponentCleanup /ResetBase');
  }
  bLines.push('');
  bLines.push("  Write-Host '==> [7/8] Committing WIM changes' -ForegroundColor Cyan");
  bLines.push('  dism.exe /Unmount-Wim /MountDir:"$MountDir" /Commit');
  bLines.push('} catch {');
  bLines.push('  dism.exe /Unmount-Wim /MountDir:"$MountDir" /Discard');
  bLines.push('  throw');
  bLines.push('}');
  bLines.push('');
  if (cfg.source.exportCompression === 'recovery') {
    bLines.push('dism.exe /Export-Image /SourceImageFile:"$WorkWim" /SourceIndex:1 /DestinationImageFile:(Join-Path $IsoExtract \'sources\\install.esd\') /Compress:recovery /CheckIntegrity');
  } else {
    bLines.push(`dism.exe /Export-Image /SourceImageFile:"$WorkWim" /SourceIndex:1 /DestinationImageFile:(Join-Path $IsoExtract 'sources\\install.wim') /Compress:${cfg.source.exportCompression} /CheckIntegrity`);
  }
  if (cfg.unattend.enabled) {
    bLines.push("Copy-Item (Join-Path $ScriptRoot 'autounattend.xml') (Join-Path $IsoExtract 'autounattend.xml') -Force");
  }
  bLines.push("$OemScripts = Join-Path $IsoExtract 'sources\\$OEM$\\$$\\Setup\\Scripts'");
  bLines.push("$OemApps    = Join-Path $IsoExtract 'sources\\$OEM$\\$$\\Setup\\Apps'");
  bLines.push('New-Item -ItemType Directory -Force -Path $OemScripts, $OemApps | Out-Null');
  bLines.push("Copy-Item (Join-Path $ScriptRoot 'SetupComplete.cmd') $OemScripts -Force");
  bLines.push("Copy-Item (Join-Path $ScriptRoot 'FirstLogon.ps1') $OemScripts -Force");
  bLines.push('');
  bLines.push("Write-Host '==> [8/8] Mastering bootable BIOS + UEFI ISO via oscdimg' -ForegroundColor Cyan");
  bLines.push("$Etfs = Join-Path $IsoExtract 'boot\\etfsboot.com'");
  bLines.push(`$Efi  = Join-Path $IsoExtract 'efi\\microsoft\\boot\\${efiBin}'`);
  bLines.push('if (-not (Test-Path $Efi)) { $Efi = Join-Path $IsoExtract \'efi\\microsoft\\boot\\efisys.bin\' }');
  bLines.push('$BootData = "2#p0,e,b`"$Etfs`"#pEF,e,b`"$Efi`""');
  bLines.push('& oscdimg.exe -m -o -u2 -udfver102 -l"$VolumeLabel" "-bootdata:$BootData" "$IsoExtract" "$OutputIso"');
  bLines.push('Write-Host "[WinForge] Custom ISO built successfully: $OutputIso" -ForegroundColor Green');

  return {
    autounattendXml,
    setupCompleteCmd: scLines.join('\r\n'),
    firstLogonPs1: flLines.join('\n'),
    offlineRegistryPs1: regLines.join('\n'),
    buildScriptPs1: bLines.join('\n'),
  };
}

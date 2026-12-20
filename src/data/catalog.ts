import type { ProjectConfig, WimIndexInfo } from '../types';

export interface AppxCatalogItem {
  id: string;
  label: string;
  category: 'AI & Search' | 'Productivity' | 'Media & Entertainment' | 'Gaming & Xbox' | 'System & Utility';
  recommended: boolean;
  description: string;
}

export interface FeatureCatalogItem {
  id: string;
  label: string;
  mode: 'enable' | 'disable';
  description: string;
}

export interface TweakCatalogItem {
  id: string;
  label: string;
  category: 'Privacy & Telemetry' | 'Taskbar & Start' | 'File Explorer & UX' | 'System & Performance';
  description: string;
  regPath: string;
}

export interface WingetCatalogItem {
  id: string;
  name: string;
  category: string;
  description: string;
}

export interface PresetDefinition {
  id: string;
  name: string;
  tagline: string;
  apply: (base: ProjectConfig) => ProjectConfig;
}

export const APPX_CATALOG: AppxCatalogItem[] = [
  { id: 'Microsoft.Copilot', label: 'Windows Copilot', category: 'AI & Search', recommended: true, description: 'Built-in Copilot shell and web sidebar wrapper' },
  { id: 'Microsoft.549981C3F5F10', label: 'Cortana', category: 'AI & Search', recommended: true, description: 'Legacy Cortana voice assistant package' },
  { id: 'Microsoft.BingNews', label: 'Microsoft News', category: 'AI & Search', recommended: true, description: 'Bing News feed and lock-screen widget source' },
  { id: 'Microsoft.BingWeather', label: 'MSN Weather', category: 'AI & Search', recommended: true, description: 'Bing Weather app and taskbar feed' },
  { id: 'Microsoft.BingSearch', label: 'Bing Search Provider', category: 'AI & Search', recommended: true, description: 'Web search integration plugin for Windows Search' },
  { id: 'Clipchamp.Clipchamp', label: 'Clipchamp Video Editor', category: 'Media & Entertainment', recommended: true, description: 'Cloud-connected consumer video editor' },
  { id: 'Microsoft.ZuneMusic', label: 'Media Player / Groove', category: 'Media & Entertainment', recommended: true, description: 'Inbox audio player package' },
  { id: 'Microsoft.ZuneVideo', label: 'Movies & TV', category: 'Media & Entertainment', recommended: true, description: 'Microsoft Store video rental storefront' },
  { id: 'Microsoft.MicrosoftSolitaireCollection', label: 'Solitaire Collection', category: 'Media & Entertainment', recommended: true, description: 'Ad-supported Microsoft card games bundle' },
  { id: 'Microsoft.MicrosoftOfficeHub', label: 'Microsoft 365 (Office Hub)', category: 'Productivity', recommended: true, description: 'Web launcher for Office 365 subscription' },
  { id: 'Microsoft.OutlookForWindows', label: 'New Outlook for Windows', category: 'Productivity', recommended: false, description: 'WebView2 Outlook replacement for Mail & Calendar' },
  { id: 'Microsoft.Todos', label: 'Microsoft To Do', category: 'Productivity', recommended: true, description: 'Cloud task list client' },
  { id: 'Microsoft.PowerAutomateDesktop', label: 'Power Automate Desktop', category: 'Productivity', recommended: true, description: 'RPA automation client' },
  { id: 'Microsoft.People', label: 'Microsoft People', category: 'Productivity', recommended: true, description: 'Legacy contacts hub' },
  { id: 'Microsoft.MicrosoftStickyNotes', label: 'Sticky Notes', category: 'Productivity', recommended: false, description: 'Desktop sticky notes app' },
  { id: 'MicrosoftTeams', label: 'Microsoft Teams (Personal)', category: 'Productivity', recommended: true, description: 'Consumer Teams chat integration' },
  { id: 'Microsoft.YourPhone', label: 'Phone Link', category: 'System & Utility', recommended: true, description: 'Android/iOS companion sync daemon' },
  { id: 'Microsoft.GetHelp', label: 'Get Help', category: 'System & Utility', recommended: true, description: 'Microsoft support troubleshooter portal' },
  { id: 'Microsoft.Getstarted', label: 'Tips / Get Started', category: 'System & Utility', recommended: true, description: 'First-run Windows onboarding tips' },
  { id: 'Microsoft.WindowsFeedbackHub', label: 'Feedback Hub', category: 'System & Utility', recommended: true, description: 'Diagnostic feedback reporting tool' },
  { id: 'MicrosoftCorporationII.QuickAssist', label: 'Quick Assist', category: 'System & Utility', recommended: true, description: 'Remote assistance client' },
  { id: 'Microsoft.WindowsMaps', label: 'Windows Maps', category: 'System & Utility', recommended: true, description: 'Offline/online maps viewer' },
  { id: 'Microsoft.XboxApp', label: 'Xbox Console Companion', category: 'Gaming & Xbox', recommended: false, description: 'Legacy Xbox social companion' },
  { id: 'Microsoft.GamingApp', label: 'Xbox App', category: 'Gaming & Xbox', recommended: false, description: 'PC Game Pass & Xbox storefront' },
  { id: 'Microsoft.XboxGamingOverlay', label: 'Xbox Game Bar', category: 'Gaming & Xbox', recommended: false, description: 'Win+G gaming overlay and capture bar' },
  { id: 'Microsoft.XboxSpeechToTextOverlay', label: 'Xbox Speech-to-Text', category: 'Gaming & Xbox', recommended: false, description: 'Xbox accessibility overlay component' },
];

export const OPTIONAL_FEATURES: FeatureCatalogItem[] = [
  { id: 'Microsoft-Windows-Subsystem-Linux', label: 'Windows Subsystem for Linux (WSL)', mode: 'enable', description: 'Run native Linux environments directly on Windows' },
  { id: 'VirtualMachinePlatform', label: 'Virtual Machine Platform', mode: 'enable', description: 'Lightweight hypervisor layer required for WSL 2' },
  { id: 'Microsoft-Hyper-V-All', label: 'Hyper-V Platform & Management', mode: 'enable', description: 'Full Type-1 virtualization stack (Pro/Enterprise)' },
  { id: 'Containers-DisposableClientVM', label: 'Windows Sandbox', mode: 'enable', description: 'Isolated ephemeral desktop environment' },
  { id: 'NetFx3', label: '.NET Framework 3.5 (incl. 2.0/3.0)', mode: 'enable', description: 'Legacy .NET runtime compatibility' },
  { id: 'TelnetClient', label: 'Telnet Client', mode: 'enable', description: 'Command-line TCP diagnostic client' },
  { id: 'Recall', label: 'Windows Recall AI Snapshots', mode: 'disable', description: 'Removes Recall optional feature from 24H2+ WIM' },
  { id: 'Internet-Explorer-Optional-amd64', label: 'Internet Explorer Mode', mode: 'disable', description: 'Disables legacy IE optional component' },
  { id: 'WorkFolders-Client', label: 'Work Folders Client', mode: 'disable', description: 'Removes enterprise Work Folders sync agent' },
  { id: 'WindowsMediaPlayer', label: 'Legacy Windows Media Player', mode: 'disable', description: 'Removes classic WMP optional feature' },
];

export const TWEAKS_CATALOG: TweakCatalogItem[] = [
  { id: 'disable_telemetry', label: 'Disable Diagnostic Telemetry', category: 'Privacy & Telemetry', description: 'Sets AllowTelemetry=0 and suppresses feedback prompts.', regPath: 'HKLM\\WIM_SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection' },
  { id: 'disable_advertising_id', label: 'Disable Advertising ID', category: 'Privacy & Telemetry', description: 'Prevents apps from using per-user advertising tracking ID.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo' },
  { id: 'disable_consumer_features', label: 'Block Auto-Installed Sponsored Apps', category: 'Privacy & Telemetry', description: 'Stops silent Store promo installs and suggested Start items.', regPath: 'HKLM\\WIM_SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent' },
  { id: 'disable_bing_search', label: 'Disable Bing Web Search in Start', category: 'Privacy & Telemetry', description: 'Keeps Start Menu search strictly local with zero web latency.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Policies\\Microsoft\\Windows\\Explorer' },
  { id: 'disable_copilot', label: 'Turn Off Windows Copilot Policy', category: 'Privacy & Telemetry', description: 'Disables Copilot via machine & default user Group Policy.', regPath: 'HKLM\\WIM_SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsCopilot' },
  { id: 'disable_recall', label: 'Disable AI Recall Data Analysis', category: 'Privacy & Telemetry', description: 'Sets DisableAIDataAnalysis=1 across the offline image.', regPath: 'HKLM\\WIM_SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI' },
  { id: 'disable_widgets', label: 'Disable News & Widgets Feed', category: 'Taskbar & Start', description: 'Removes Widgets button and background WebView host.', regPath: 'HKLM\\WIM_SOFTWARE\\Policies\\Microsoft\\Dsh' },
  { id: 'disable_chat_icon', label: 'Hide Taskbar Chat Icon', category: 'Taskbar & Start', description: 'Removes consumer Teams Chat icon from the taskbar.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' },
  { id: 'taskbar_left_align', label: 'Align Taskbar Icons Left', category: 'Taskbar & Start', description: 'Sets classic left-aligned Windows 11 taskbar layout.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' },
  { id: 'hide_task_view', label: 'Hide Task View Button', category: 'Taskbar & Start', description: 'Cleans up taskbar by hiding the Task View switcher icon.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' },
  { id: 'classic_context_menu', label: 'Restore Classic Right-Click Menu', category: 'File Explorer & UX', description: 'Shows full Win10-style Explorer context menu without "Show more options".', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}' },
  { id: 'show_file_extensions', label: 'Always Show File Extensions', category: 'File Explorer & UX', description: 'Disables HideFileExt in File Explorer for all new users.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' },
  { id: 'show_hidden_files', label: 'Show Hidden Files & Folders', category: 'File Explorer & UX', description: 'Displays hidden files by default in File Explorer.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' },
  { id: 'explorer_open_this_pc', label: 'Open Explorer to "This PC"', category: 'File Explorer & UX', description: 'Changes default File Explorer start view from Home to This PC.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' },
  { id: 'dark_mode', label: 'Enable System & App Dark Mode', category: 'File Explorer & UX', description: 'Configures both Windows shell and UWP/Win32 apps to dark theme.', regPath: 'HKLM\\WIM_DEFAULT\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' },
  { id: 'disable_fast_startup', label: 'Disable Fast Startup (Hiberboot)', category: 'System & Performance', description: 'Ensures clean kernel shutdowns (recommended for dual-boot & VMs).', regPath: 'HKLM\\WIM_SYSTEM\\ControlSet001\\Control\\Session Manager\\Power' },
  { id: 'disable_game_dvr', label: 'Disable Xbox Game DVR Capture', category: 'System & Performance', description: 'Eliminates background frame capture overhead in fullscreen games.', regPath: 'HKLM\\WIM_DEFAULT\\System\\GameConfigStore' },
  { id: 'enable_long_paths', label: 'Enable Win32 Long Paths (>260 chars)', category: 'System & Performance', description: 'Removes legacy MAX_PATH limit for dev & build toolchains.', regPath: 'HKLM\\WIM_SYSTEM\\ControlSet001\\Control\\FileSystem' },
  { id: 'disable_sticky_keys', label: 'Disable Sticky Keys Prompt', category: 'System & Performance', description: 'Prevents Shift-5x popup dialog while gaming or coding.', regPath: 'HKLM\\WIM_DEFAULT\\Control Panel\\Accessibility\\StickyKeys' },
  { id: 'enable_rdp', label: 'Enable Remote Desktop (RDP)', category: 'System & Performance', description: 'Pre-enables Terminal Server connections for headless deployments.', regPath: 'HKLM\\WIM_SYSTEM\\ControlSet001\\Control\\Terminal Server' },
];

export const WINGET_CATALOG: WingetCatalogItem[] = [
  { id: '7zip.7zip', name: '7-Zip', category: 'Utilities', description: 'High-compression archive manager' },
  { id: 'Notepad++.Notepad++', name: 'Notepad++', category: 'Utilities', description: 'Fast native code & text editor' },
  { id: 'Microsoft.PowerToys', name: 'Microsoft PowerToys', category: 'Utilities', description: 'FancyZones, Command Palette, Image Resizer' },
  { id: 'voidtools.Everything', name: 'Everything Search', category: 'Utilities', description: 'Instant NTFS filename search engine' },
  { id: 'Mozilla.Firefox', name: 'Mozilla Firefox', category: 'Browsers', description: 'Privacy-focused open-source web browser' },
  { id: 'Google.Chrome', name: 'Google Chrome', category: 'Browsers', description: 'Chromium web browser' },
  { id: 'Brave.Brave', name: 'Brave Browser', category: 'Browsers', description: 'Built-in ad & tracker blocking browser' },
  { id: 'VideoLAN.VLC', name: 'VLC Media Player', category: 'Media', description: 'Plays virtually any video/audio codec' },
  { id: 'Microsoft.VisualStudioCode', name: 'Visual Studio Code', category: 'Developer', description: 'Extensible code editor' },
  { id: 'Git.Git', name: 'Git for Windows', category: 'Developer', description: 'Git CLI & Git Bash environment' },
  { id: 'Microsoft.WindowsTerminal', name: 'Windows Terminal', category: 'Developer', description: 'Tabbed GPU-accelerated terminal' },
  { id: 'Docker.DockerDesktop', name: 'Docker Desktop', category: 'Developer', description: 'Container runtime & Compose' },
];

export const SAMPLE_WIM_INDEXES: WimIndexInfo[] = [
  { index: 1, name: 'Windows 11 Home', description: 'Windows 11 Home', architecture: 'x64', version: '10.0.26100', sizeBytes: 18452193280, sizeDisplay: '17.18 GB', languages: ['en-US'] },
  { index: 2, name: 'Windows 11 Home N', description: 'Windows 11 Home N', architecture: 'x64', version: '10.0.26100', sizeBytes: 17910321152, sizeDisplay: '16.68 GB', languages: ['en-US'] },
  { index: 3, name: 'Windows 11 Home Single Language', description: 'Windows 11 Home Single Language', architecture: 'x64', version: '10.0.26100', sizeBytes: 18440912896, sizeDisplay: '17.17 GB', languages: ['en-US'] },
  { index: 4, name: 'Windows 11 Education', description: 'Windows 11 Education', architecture: 'x64', version: '10.0.26100', sizeBytes: 18874368000, sizeDisplay: '17.58 GB', languages: ['en-US'] },
  { index: 5, name: 'Windows 11 Education N', description: 'Windows 11 Education N', architecture: 'x64', version: '10.0.26100', sizeBytes: 18290412544, sizeDisplay: '17.03 GB', languages: ['en-US'] },
  { index: 6, name: 'Windows 11 Pro', description: 'Windows 11 Pro', architecture: 'x64', version: '10.0.26100', sizeBytes: 18912440320, sizeDisplay: '17.61 GB', languages: ['en-US'] },
  { index: 7, name: 'Windows 11 Pro N', description: 'Windows 11 Pro N', architecture: 'x64', version: '10.0.26100', sizeBytes: 18332194816, sizeDisplay: '17.07 GB', languages: ['en-US'] },
  { index: 8, name: 'Windows 11 Pro for Workstations', description: 'Windows 11 Pro for Workstations', architecture: 'x64', version: '10.0.26100', sizeBytes: 18928115712, sizeDisplay: '17.63 GB', languages: ['en-US'] },
];

export const WINDOWS_TIMEZONES = [
  'UTC',
  'GMT Standard Time',
  'Pacific Standard Time',
  'Mountain Standard Time',
  'Central Standard Time',
  'Eastern Standard Time',
  'W. Europe Standard Time',
  'Central Europe Standard Time',
  'E. Europe Standard Time',
  'India Standard Time',
  'China Standard Time',
  'Tokyo Standard Time',
  'AUS Eastern Standard Time',
];

export const WINDOWS_LOCALES = [
  { code: 'en-US', label: 'English (United States)', kbd: '0409:00000409' },
  { code: 'en-GB', label: 'English (United Kingdom)', kbd: '0809:00000809' },
  { code: 'de-DE', label: 'German (Germany)', kbd: '0407:00000407' },
  { code: 'fr-FR', label: 'French (France)', kbd: '040c:0000040c' },
  { code: 'es-ES', label: 'Spanish (Spain)', kbd: '0c0a:0000040a' },
  { code: 'ja-JP', label: 'Japanese (Japan)', kbd: '0411:00000411' },
  { code: 'zh-CN', label: 'Chinese (Simplified)', kbd: '0804:00000804' },
];

export const GENERIC_INSTALL_KEYS = [
  { label: 'None (Prompt or Digital License)', key: '' },
  { label: 'Windows 11 / 10 Pro (Generic)', key: 'VK7JG-NPHTM-C97JM-9MPGT-3V66T' },
  { label: 'Windows 11 / 10 Home (Generic)', key: 'YTMG3-N6DKC-DKB77-7M9GH-8HVX7' },
  { label: 'Windows 11 / 10 Pro Workstations', key: 'DXG7C-N36C4-C4HTG-X4T3X-2YV77' },
  { label: 'Windows 11 / 10 Enterprise (KMS)', key: 'NPPR9-FWDCX-D2C8J-H872K-2YT43' },
];

export const OFFICE_EXCLUDABLE_APPS = [
  { id: 'Access', label: 'Access' },
  { id: 'Bing', label: 'Bing Search Extension' },
  { id: 'Groove', label: 'OneDrive for Business (Legacy Groove)' },
  { id: 'Lync', label: 'Skype for Business (Lync)' },
  { id: 'OneDrive', label: 'OneDrive Sync' },
  { id: 'OneNote', label: 'OneNote' },
  { id: 'Outlook', label: 'Outlook' },
  { id: 'Publisher', label: 'Publisher' },
  { id: 'Teams', label: 'Microsoft Teams' },
];

export const OFFICE_PRODUCTS = [
  { id: 'O365ProPlusRetail', label: 'Microsoft 365 Apps for Enterprise (O365ProPlusRetail)' },
  { id: 'O365BusinessRetail', label: 'Microsoft 365 Apps for Business (O365BusinessRetail)' },
  { id: 'ProPlus2024Volume', label: 'Office LTSC 2024 Professional Plus (Volume)' },
] as const;

export const OFFICE_CHANNELS = [
  { id: 'Current', label: 'Current Channel (Monthly features)' },
  { id: 'MonthlyEnterprise', label: 'Monthly Enterprise Channel (Predictable monthly)' },
  { id: 'SemiAnnual', label: 'Semi-Annual Enterprise Channel (Stability)' },
  { id: 'PerpetualVL2024', label: 'PerpetualVL2024 (Office LTSC 2024 only)' },
] as const;

export const OS_RELEASE_TARGETS = [
  { version: '10.0.26300', label: 'Windows 11 Version 26H2', edition: 'Windows 11 Pro' },
  { version: '10.0.28000', label: 'Windows 11 Version 26H1', edition: 'Windows 11 Pro' },
  { version: '10.0.26200', label: 'Windows 11 Version 25H2', edition: 'Windows 11 Pro' },
  { version: '10.0.26100', label: 'Windows 11 Version 24H2', edition: 'Windows 11 Pro' },
  { version: '10.0.22631', label: 'Windows 11 Version 23H2', edition: 'Windows 11 Pro' },
  { version: '10.0.19045', label: 'Windows 10 Version 22H2', edition: 'Windows 10 Pro' },
  { version: '10.0.26100', label: 'Windows Server 2025', edition: 'Windows Server 2025' },
  { version: '10.0.20348', label: 'Windows Server 2022', edition: 'Windows Server 2022' },
];

export function createDefaultOfficeConfig(): ProjectConfig['office'] {
  return {
    enabled: false,
    licensingMode: 'single',
    productId: 'O365ProPlusRetail',
    channel: 'Current',
    architecture: '64',
    language: 'MatchOS',
    installMode: 'offline_iso',
    excludeApps: ['Groove', 'Lync', 'Bing', 'Publisher'],
    removeMsi: true,
    acceptEula: true,
    autoUpdates: true,
  };
}

export function createDefaultProjectConfig(): ProjectConfig {
  return {
    projectName: 'Win11_Clean_Pro',
    presetId: 'win11-clean',
    source: {
      sourcePath: '',
      sourceType: 'iso',
      selectedIndex: 6,
      selectedEditionName: 'Windows 11 Pro',
      workDir: 'C:\\WinForgeWork',
      exportCompression: 'max',
      convertEsdToWim: true,
    },
    unattend: {
      enabled: true,
      bypassTpm: true,
      bypassSecureBoot: true,
      bypassRam: true,
      bypassCpu: true,
      bypassStorage: false,
      bypassNro: true,
      skipEula: true,
      skipOobePrivacy: true,
      skipOobeNetwork: true,
      createLocalUser: true,
      username: 'Admin',
      password: '',
      autoLogon: false,
      computerName: 'WINFORGE-PC',
      language: 'en-US',
      keyboardLayout: '0409:00000409',
      timezone: 'UTC',
      productKey: '',
      autoSelectEdition: true,
      disableBitlocker: true,
    },
    debloat: {
      removeAppxPackages: APPX_CATALOG.filter((a) => a.recommended).map((a) => a.id),
      enableFeatures: [],
      disableFeatures: ['Recall'],
      removeOnedrive: true,
      removeEdgeShortcuts: true,
      cleanupComponentStore: true,
    },
    tweaks: {
      enabledTweaks: [
        'disable_telemetry',
        'disable_advertising_id',
        'disable_consumer_features',
        'disable_bing_search',
        'disable_copilot',
        'disable_recall',
        'disable_widgets',
        'disable_chat_icon',
        'classic_context_menu',
        'show_file_extensions',
        'show_hidden_files',
        'dark_mode',
        'taskbar_left_align',
      ],
    },
    office: createDefaultOfficeConfig(),
    slipstream: {
      driverFolders: [],
      forceUnsignedDrivers: false,
      updatePackages: [],
      customApps: [],
      wingetPackages: ['7zip.7zip', 'Notepad++.Notepad++'],
      bundleWingetOffline: true,
      customSetupComplete: '',
      customFirstLogon: '',
    },
    output: {
      outputIsoPath: 'C:\\WinForgeOutput\\Win11_Clean_Pro.iso',
      volumeLabel: 'WIN11_FORGE',
      bootMode: 'dual',
      noPromptBoot: true,
      isoEngine: 'auto',
      keepWorkDir: false,
    },
  };
}

export const PRESETS: PresetDefinition[] = [
  {
    id: 'win11-clean',
    name: 'Clean Pro Workstation',
    tagline: 'Balanced debloat, Win11 bypasses, local account, privacy policies',
    apply: (base) => {
      const def = createDefaultProjectConfig();
      return {
        ...def,
        source: { ...base.source },
        output: { ...base.output, volumeLabel: 'WIN11_CLEAN' },
      };
    },
  },
  {
    id: 'gaming-minimal',
    name: 'Gaming / Low-Latency',
    tagline: 'Strips background telemetry, DVR, Copilot, Widgets, & Sticky Keys',
    apply: (base) => ({
      ...base,
      projectName: 'Win11_Gaming_Lite',
      presetId: 'gaming-minimal',
      debloat: {
        ...base.debloat,
        removeAppxPackages: APPX_CATALOG.filter((a) => a.category !== 'Gaming & Xbox').map((a) => a.id),
        disableFeatures: ['Recall', 'WorkFolders-Client'],
        removeOnedrive: true,
        removeEdgeShortcuts: true,
        cleanupComponentStore: true,
      },
      tweaks: {
        enabledTweaks: [
          'disable_telemetry',
          'disable_advertising_id',
          'disable_consumer_features',
          'disable_bing_search',
          'disable_copilot',
          'disable_recall',
          'disable_widgets',
          'disable_chat_icon',
          'classic_context_menu',
          'show_file_extensions',
          'dark_mode',
          'disable_game_dvr',
          'disable_sticky_keys',
          'disable_fast_startup',
        ],
      },
      slipstream: {
        ...base.slipstream,
        wingetPackages: ['7zip.7zip', 'Mozilla.Firefox', 'VideoLAN.VLC'],
      },
      output: {
        ...base.output,
        volumeLabel: 'WIN11_GAME',
        outputIsoPath: 'C:\\WinForgeOutput\\Win11_Gaming_Lite.iso',
      },
    }),
  },
  {
    id: 'dev-workstation',
    name: 'Developer & VM Lab',
    tagline: 'WSL2, Virtual Machine Platform, Long Paths, Git, VS Code, Terminal',
    apply: (base) => ({
      ...base,
      projectName: 'Win11_Dev_Lab',
      presetId: 'dev-workstation',
      unattend: {
        ...base.unattend,
        autoLogon: true,
        computerName: 'DEV-WORKSTATION',
      },
      debloat: {
        ...base.debloat,
        removeAppxPackages: APPX_CATALOG.filter((a) => a.recommended).map((a) => a.id),
        enableFeatures: ['Microsoft-Windows-Subsystem-Linux', 'VirtualMachinePlatform'],
        disableFeatures: ['Recall'],
        removeOnedrive: true,
        removeEdgeShortcuts: true,
        cleanupComponentStore: true,
      },
      tweaks: {
        enabledTweaks: [
          'disable_telemetry',
          'disable_consumer_features',
          'disable_bing_search',
          'disable_copilot',
          'disable_widgets',
          'classic_context_menu',
          'show_file_extensions',
          'show_hidden_files',
          'explorer_open_this_pc',
          'dark_mode',
          'enable_long_paths',
          'disable_fast_startup',
          'enable_rdp',
        ],
      },
      slipstream: {
        ...base.slipstream,
        wingetPackages: ['7zip.7zip', 'Git.Git', 'Microsoft.VisualStudioCode', 'Microsoft.WindowsTerminal', 'Microsoft.PowerToys'],
      },
      output: {
        ...base.output,
        volumeLabel: 'WIN11_DEV',
        outputIsoPath: 'C:\\WinForgeOutput\\Win11_Dev_Lab.iso',
      },
    }),
  },
  {
    id: 'enterprise-golden',
    name: 'Enterprise IT Golden Image',
    tagline: 'Conservative debloat, BitLocker kept, RDP ready, clean ESD export',
    apply: (base) => ({
      ...base,
      projectName: 'Win11_Enterprise_Gold',
      presetId: 'enterprise-golden',
      source: {
        ...base.source,
        exportCompression: 'recovery',
      },
      unattend: {
        ...base.unattend,
        bypassTpm: false,
        bypassSecureBoot: false,
        bypassRam: false,
        bypassCpu: false,
        bypassNro: true,
        disableBitlocker: false,
        computerName: 'CORP-WIN11',
      },
      debloat: {
        ...base.debloat,
        removeAppxPackages: [
          'Microsoft.BingNews',
          'Microsoft.BingWeather',
          'Clipchamp.Clipchamp',
          'Microsoft.MicrosoftSolitaireCollection',
          'Microsoft.ZuneVideo',
          'Microsoft.XboxApp',
          'Microsoft.GamingApp',
          'Microsoft.XboxGamingOverlay',
        ],
        enableFeatures: ['NetFx3'],
        disableFeatures: ['Recall'],
        removeOnedrive: false,
        removeEdgeShortcuts: false,
        cleanupComponentStore: true,
      },
      tweaks: {
        enabledTweaks: [
          'disable_telemetry',
          'disable_advertising_id',
          'disable_consumer_features',
          'disable_bing_search',
          'disable_widgets',
          'show_file_extensions',
          'enable_long_paths',
          'enable_rdp',
        ],
      },
      output: {
        ...base.output,
        volumeLabel: 'WIN11_CORP',
        outputIsoPath: 'C:\\WinForgeOutput\\Win11_Enterprise_Gold.iso',
      },
    }),
  },
];

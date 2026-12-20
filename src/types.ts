export interface ToolStatus {
  name: string;
  available: boolean;
  path: string | null;
  version: string | null;
  requiredOnPlatform: boolean;
  notes: string;
}

export interface HostEnvironment {
  os: string;
  arch: string;
  isElevated: boolean;
  canRunNativeBuild: boolean;
  tools: ToolStatus[];
}

export interface WimIndexInfo {
  index: number;
  name: string;
  description: string;
  architecture: string;
  version: string;
  sizeBytes: number;
  sizeDisplay: string;
  languages: string[];
}

export interface SourceInspection {
  sourcePath: string;
  sourceType: 'iso' | 'wim' | 'esd';
  imageFileInside: string;
  isEsd: boolean;
  hasEfiBoot: boolean;
  hasBiosBoot: boolean;
  totalSizeBytes: number;
  detectedOsLabel: string;
  detectedVersion: string;
  detectedArch: string;
  indexes: WimIndexInfo[];
}

export interface SourceConfig {
  sourcePath: string;
  sourceType: 'iso' | 'wim' | 'esd';
  selectedIndex: number;
  selectedEditionName: string;
  workDir: string;
  exportCompression: 'max' | 'fast' | 'none' | 'recovery';
  convertEsdToWim: boolean;
}

export interface UnattendConfig {
  enabled: boolean;
  bypassTpm: boolean;
  bypassSecureBoot: boolean;
  bypassRam: boolean;
  bypassCpu: boolean;
  bypassStorage: boolean;
  bypassNro: boolean;
  skipEula: boolean;
  skipOobePrivacy: boolean;
  skipOobeNetwork: boolean;
  createLocalUser: boolean;
  username: string;
  password: string;
  autoLogon: boolean;
  computerName: string;
  language: string;
  keyboardLayout: string;
  timezone: string;
  productKey: string;
  autoSelectEdition: boolean;
  disableBitlocker: boolean;
}

export interface DebloatConfig {
  removeAppxPackages: string[];
  enableFeatures: string[];
  disableFeatures: string[];
  removeOnedrive: boolean;
  removeEdgeShortcuts: boolean;
  cleanupComponentStore: boolean;
}

export interface TweaksConfig {
  enabledTweaks: string[];
}

export interface OfficeConfig {
  enabled: boolean;
  licensingMode: 'single' | 'multi_shared' | 'device';
  productId: 'O365ProPlusRetail' | 'O365BusinessRetail' | 'ProPlus2024Volume';
  channel: 'Current' | 'MonthlyEnterprise' | 'SemiAnnual' | 'PerpetualVL2024';
  architecture: '64' | '32';
  language: string;
  installMode: 'online_firstboot' | 'offline_iso';
  excludeApps: string[];
  removeMsi: boolean;
  acceptEula: boolean;
  autoUpdates: boolean;
}

export interface CustomAppEntry {
  id: string;
  name: string;
  installerPath: string;
  silentArgs: string;
  runPhase: 'setupcomplete' | 'firstlogon';
}

export interface SlipstreamConfig {
  driverFolders: string[];
  forceUnsignedDrivers: boolean;
  updatePackages: string[];
  customApps: CustomAppEntry[];
  wingetPackages: string[];
  bundleWingetOffline: boolean;
  customSetupComplete: string;
  customFirstLogon: string;
}

export interface IsoOutputConfig {
  outputIsoPath: string;
  volumeLabel: string;
  bootMode: 'dual' | 'uefi' | 'bios';
  noPromptBoot: boolean;
  isoEngine: 'auto' | 'oscdimg' | 'xorriso';
  keepWorkDir: boolean;
}

export interface ProjectConfig {
  projectName: string;
  presetId: string | null;
  source: SourceConfig;
  unattend: UnattendConfig;
  debloat: DebloatConfig;
  tweaks: TweaksConfig;
  office: OfficeConfig;
  slipstream: SlipstreamConfig;
  output: IsoOutputConfig;
}

export interface GeneratedArtifacts {
  autounattendXml: string;
  officeConfigXml: string;
  setupCompleteCmd: string;
  firstLogonPs1: string;
  offlineRegistryPs1: string;
  buildScriptPs1: string;
}

export interface CatalogUpdate {
  updateId: string;
  kbNumber: string;
  title: string;
  products: string;
  classification: string;
  lastUpdated: string;
  sizeDisplay: string;
  isCumulativeOs: boolean;
  isPreview: boolean;
  catalogUrl: string;
}

export interface UpdateScanResult {
  detectedOsLabel: string;
  detectedVersion: string;
  detectedArch: string;
  searchQuery: string;
  updates: CatalogUpdate[];
}

export interface UpdateDownloadProgress {
  updateId: string;
  fileName: string;
  fileIndex: number;
  totalFiles: number;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  status: 'idle' | 'resolving' | 'downloading' | 'completed' | 'failed';
}

export interface UpdateDownloadResult {
  updateId: string;
  downloadedFiles: string[];
}

export interface BuildProgressEvent {
  stepIndex: number;
  totalSteps: number;
  stepId: string;
  stepLabel: string;
  percent: number;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
}

export interface BuildLogEvent {
  timestamp: string;
  level: 'info' | 'cmd' | 'success' | 'warn' | 'error';
  message: string;
}

export interface ExportBundleResult {
  outputDir: string;
  files: string[];
}

export type WorkflowTab =
  | 'source'
  | 'unattend'
  | 'debloat'
  | 'tweaks'
  | 'slipstream'
  | 'output'
  | 'build';

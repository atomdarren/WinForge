import { SAMPLE_WIM_INDEXES } from '../data/catalog';
import type {
  BuildLogEvent,
  BuildProgressEvent,
  ExportBundleResult,
  GeneratedArtifacts,
  HostEnvironment,
  ProjectConfig,
  SourceInspection,
  UpdateDownloadProgress,
  UpdateDownloadResult,
  UpdateScanResult,
} from '../types';
import { generateArtifactsLocal } from './generators';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

export async function detectEnvironment(): Promise<HostEnvironment> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<HostEnvironment>('detect_environment');
  }
  return {
    os: 'win-preview',
    arch: 'x86_64',
    isElevated: true,
    canRunNativeBuild: false,
    tools: [
      { name: 'DISM', available: true, path: 'C:\\Windows\\System32\\dism.exe', version: '10.0.26100.1', requiredOnPlatform: true, notes: 'Built-in Windows Deployment Image Servicing and Management' },
      { name: 'Windows IMAPI2', available: true, path: 'IMAPI2FS.MsftFileSystemImage', version: 'Built-in', requiredOnPlatform: true, notes: 'Built-in Windows UDF bootable ISO mastering engine (no ADK needed)' },
      { name: 'oscdimg', available: false, path: null, version: null, requiredOnPlatform: false, notes: 'Optional Windows ADK Deployment Tools ISO utility (auto-used if installed)' },
      { name: 'PowerShell', available: true, path: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', version: '5.1.26100', requiredOnPlatform: true, notes: 'Used for ISO mounting and registry/script automation' },
      { name: 'wimlib-imagex', available: false, path: null, version: null, requiredOnPlatform: false, notes: 'Optional cross-platform WIM/ESD inspection & LZMS compression' },
      { name: 'xorriso', available: false, path: null, version: null, requiredOnPlatform: false, notes: 'Optional cross-platform bootable ISO-9660/UDF builder' },
      { name: '7-Zip', available: true, path: 'C:\\Program Files\\7-Zip\\7z.exe', version: '24.09', requiredOnPlatform: false, notes: 'Fast ISO extraction without mounting loopback devices' },
    ],
  };
}

export async function inspectSource(sourcePath: string): Promise<SourceInspection> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<SourceInspection>('inspect_source', { sourcePath });
  }
  const lower = sourcePath.toLowerCase();
  const isEsd = lower.endsWith('.esd');
  const sourceType = lower.endsWith('.wim') ? 'wim' : isEsd ? 'esd' : 'iso';
  return {
    sourcePath: sourcePath || 'C:\\ISOs\\Win11_24H2_English_x64.iso',
    sourceType,
    imageFileInside: isEsd ? 'sources/install.esd' : 'sources/install.wim',
    isEsd,
    hasEfiBoot: sourceType === 'iso',
    hasBiosBoot: sourceType === 'iso',
    totalSizeBytes: 5_812_453_376,
    detectedOsLabel: 'Windows 11 Version 24H2',
    detectedVersion: '10.0.26100.1742',
    detectedArch: 'x64',
    indexes: SAMPLE_WIM_INDEXES,
  };
}

export async function scanMonthlyUpdates(params: {
  osVersion: string;
  arch: string;
  editionName: string;
  includePreview: boolean;
}): Promise<UpdateScanResult> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<UpdateScanResult>('scan_monthly_updates', params);
  }
  const label = params.osVersion.includes('28000')
    ? 'Windows 11 Version 26H1'
    : params.osVersion.includes('26300')
      ? 'Windows 11 Version 26H2'
      : params.osVersion.includes('26200')
        ? 'Windows 11 Version 25H2'
        : params.osVersion.includes('19045')
          ? 'Windows 10 Version 22H2'
          : 'Windows 11 Version 24H2';

  return {
    detectedOsLabel: label,
    detectedVersion: params.osVersion || '10.0.26100.1742',
    detectedArch: params.arch || 'x64',
    searchQuery: `Cumulative Update for ${label} for ${params.arch || 'x64'}-based Systems`,
    updates: [
      {
        updateId: 'preview-monthly-lcu-01',
        kbNumber: 'KB5072033',
        title: `2026-12 Cumulative Update for ${label} for ${params.arch || 'x64'}-based Systems (KB5072033)`,
        products: label,
        classification: 'Security Updates',
        lastUpdated: '12/08/2026',
        sizeDisplay: '3.48 GB',
        isCumulativeOs: true,
        isPreview: false,
        catalogUrl: 'https://www.catalog.update.microsoft.com/Search.aspx?q=KB5072033',
      },
      {
        updateId: 'preview-dotnet-cu-02',
        kbNumber: 'KB5071449',
        title: `2026-12 Cumulative Update for .NET Framework 3.5 and 4.8.1 for ${label} for ${params.arch || 'x64'} (KB5071449)`,
        products: label,
        classification: 'Security Updates',
        lastUpdated: '12/08/2026',
        sizeDisplay: '74.2 MB',
        isCumulativeOs: false,
        isPreview: false,
        catalogUrl: 'https://www.catalog.update.microsoft.com/Search.aspx?q=KB5071449',
      },
    ],
  };
}

export async function downloadCatalogUpdate(
  updateId: string,
  destDir: string
): Promise<UpdateDownloadResult> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<UpdateDownloadResult>('download_catalog_update', { updateId, destDir });
  }
  await new Promise((r) => setTimeout(r, 450));
  return {
    updateId,
    downloadedFiles: [
      `${destDir}\\windows11.0-kb5043080-x64_checkpoint.msu`,
      `${destDir}\\windows11.0-kb5072033-x64_monthly.msu`,
    ],
  };
}

export async function subscribeUpdateDownloadProgress(
  onProgress: (evt: UpdateDownloadProgress) => void
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<UpdateDownloadProgress>('update://progress', (e) =>
    onProgress(e.payload)
  );
  return () => unlisten();
}

export async function generateArtifacts(config: ProjectConfig): Promise<GeneratedArtifacts> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<GeneratedArtifacts>('generate_artifacts', { config });
  }
  return generateArtifactsLocal(config);
}

export async function exportBuildBundle(
  config: ProjectConfig,
  targetDir: string
): Promise<ExportBundleResult> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<ExportBundleResult>('export_build_bundle', { config, targetDir });
  }
  const artifacts = generateArtifactsLocal(config);
  downloadTextFile('build-iso.ps1', artifacts.buildScriptPs1);
  downloadTextFile('autounattend.xml', artifacts.autounattendXml);
  if (config.office.enabled) {
    downloadTextFile('office-config.xml', artifacts.officeConfigXml);
  }
  return {
    outputDir: targetDir || 'Browser Downloads',
    files: config.office.enabled
      ? ['build-iso.ps1', 'autounattend.xml', 'office-config.xml']
      : ['build-iso.ps1', 'autounattend.xml'],
  };
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function pickFileDialog(options: {
  title: string;
  filters?: Array<{ name: string; extensions: string[] }>;
  directory?: boolean;
  multiple?: boolean;
}): Promise<string | string[] | null> {
  if (isTauriRuntime()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    return open({
      title: options.title,
      directory: options.directory ?? false,
      multiple: options.multiple ?? false,
      filters: options.filters,
    }) as Promise<string | string[] | null>;
  }
  return null;
}

export async function saveFileDialog(options: {
  title: string;
  defaultPath?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}): Promise<string | null> {
  if (isTauriRuntime()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    return save({
      title: options.title,
      defaultPath: options.defaultPath,
      filters: options.filters,
    });
  }
  return null;
}

export async function saveProfileFile(config: ProjectConfig, filePath?: string): Promise<string> {
  if (isTauriRuntime() && filePath) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string>('save_profile', { config, filePath });
  }
  downloadTextFile(`${config.projectName || 'winforge-profile'}.json`, JSON.stringify(config, null, 2));
  return `${config.projectName || 'winforge-profile'}.json`;
}

export async function loadProfileFile(filePath: string): Promise<ProjectConfig> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<ProjectConfig>('load_profile', { filePath });
  }
  throw new Error('Use file input in browser mode');
}

export async function startNativeBuild(config: ProjectConfig): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('start_build', { config });
}

export async function masterIsoOnly(config: ProjectConfig): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('master_iso_only', { config });
}

export async function synthesizeSpeechWav(text: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('synthesize_speech_wav', { text });
  } catch {
    return null;
  }
}

export async function restartAsAdmin(): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Restart as Admin runs natively on Windows desktop.');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke<void>('restart_as_admin');
}

export async function cancelNativeBuild(): Promise<boolean> {
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<boolean>('cancel_build');
  }
  return true;
}

export async function subscribeBuildEvents(
  onLog: (evt: BuildLogEvent) => void,
  onProgress: (evt: BuildProgressEvent) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const { listen } = await import('@tauri-apps/api/event');
  const unlistenLog = await listen<BuildLogEvent>('build://log', (e) => onLog(e.payload));
  const unlistenProg = await listen<BuildProgressEvent>('build://progress', (e) => onProgress(e.payload));
  return () => {
    unlistenLog();
    unlistenProg();
  };
}

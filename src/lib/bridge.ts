import { SAMPLE_WIM_INDEXES } from '../data/catalog';
import type {
  BuildLogEvent,
  BuildProgressEvent,
  ExportBundleResult,
  GeneratedArtifacts,
  HostEnvironment,
  ProjectConfig,
  SourceInspection,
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
      { name: 'oscdimg', available: true, path: 'C:\\Program Files (x86)\\Windows Kits\\10\\...\\oscdimg.exe', version: '2.56', requiredOnPlatform: true, notes: 'Windows ADK Deployment Tools ISO mastering utility (UEFI + BIOS)' },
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
    indexes: SAMPLE_WIM_INDEXES,
  };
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
  // Browser fallback: download individual key scripts or combined JSON/PS1
  const artifacts = generateArtifactsLocal(config);
  downloadTextFile('build-iso.ps1', artifacts.buildScriptPs1);
  downloadTextFile('autounattend.xml', artifacts.autounattendXml);
  return {
    outputDir: targetDir || 'Browser Downloads',
    files: ['build-iso.ps1', 'autounattend.xml'],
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

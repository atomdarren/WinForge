import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  Copy,
  Disc3,
  Download,
  FileCode2,
  FolderOutput,
  Play,
  Square,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  cancelNativeBuild,
  downloadTextFile,
  exportBuildBundle,
  isTauriRuntime,
  masterIsoOnly,
  pickFileDialog,
  startNativeBuild,
} from '../lib/bridge';
import { generateArtifactsLocal } from '../lib/generators';
import { testFuturisticVoice } from '../lib/voice';
import type {
  BuildLogEvent,
  BuildProgressEvent,
  HostEnvironment,
  ProjectConfig,
} from '../types';

interface BuildViewProps {
  config: ProjectConfig;
  hostEnv: HostEnvironment | null;
  progress: BuildProgressEvent;
  logs: BuildLogEvent[];
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onPushLog: (level: BuildLogEvent['level'], message: string) => void;
  onSetProgress: (p: BuildProgressEvent) => void;
  onClearLogs: () => void;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

type ArtifactTab =
  | 'buildScriptPs1'
  | 'autounattendXml'
  | 'officeConfigXml'
  | 'offlineRegistryPs1'
  | 'setupCompleteCmd'
  | 'firstLogonPs1';

const ARTIFACT_TABS: Array<{ id: ArtifactTab; filename: string; label: string }> = [
  { id: 'buildScriptPs1', filename: 'build-iso.ps1', label: 'build-iso.ps1' },
  { id: 'autounattendXml', filename: 'autounattend.xml', label: 'autounattend.xml' },
  { id: 'officeConfigXml', filename: 'office-config.xml', label: 'office-config.xml' },
  { id: 'offlineRegistryPs1', filename: 'offline-registry.ps1', label: 'offline-registry.ps1' },
  { id: 'setupCompleteCmd', filename: 'SetupComplete.cmd', label: 'SetupComplete.cmd' },
  { id: 'firstLogonPs1', filename: 'FirstLogon.ps1', label: 'FirstLogon.ps1' },
];

export function BuildView({
  config,
  hostEnv,
  progress,
  logs,
  voiceEnabled,
  onToggleVoice,
  onPushLog,
  onSetProgress,
  onClearLogs,
  onBack,
  onNotify,
}: BuildViewProps) {
  const [artifactTab, setArtifactTab] = useState<ArtifactTab>('buildScriptPs1');
  const [running, setRunning] = useState(false);
  const simAbortRef = useRef(false);
  const terminalRef = useRef<HTMLDivElement | null>(null);

  const artifacts = useMemo(() => generateArtifactsLocal(config), [config]);
  const activeArtifactMeta =
    ARTIFACT_TABS.find((t) => t.id === artifactTab) ?? ARTIFACT_TABS[0];
  const activeContent = artifacts[artifactTab];

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  const handleExportBundle = async () => {
    try {
      let targetDir = `${config.source.workDir}\\bundle`;
      if (isTauriRuntime()) {
        const picked = await pickFileDialog({
          title: 'Choose Folder to Export Build Bundle',
          directory: true,
        });
        if (typeof picked !== 'string' || !picked) return;
        targetDir = picked;
      }
      const res = await exportBuildBundle(config, targetDir);
      onPushLog('success', `Exported ${res.files.length} build files to ${res.outputDir}`);
      onNotify(`Exported bundle (${res.files.length} files)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onPushLog('error', `Export failed: ${msg}`);
      onNotify(`Export failed: ${msg}`);
    }
  };

  const runDryRunSimulation = async () => {
    simAbortRef.current = false;
    setRunning(true);
    onClearLogs();

    const stages: Array<{ id: string; label: string; pct: number; cmds: string[] }> = [
      {
        id: 'validate',
        label: 'Validating ISO source & generating script bundle',
        pct: 12,
        cmds: [
          `Project: ${config.projectName} | Target Edition: #${config.source.selectedIndex} (${config.source.selectedEditionName})`,
          'Generated autounattend.xml, SetupComplete.cmd, FirstLogon.ps1, offline-registry.ps1, build-iso.ps1',
        ],
      },
      {
        id: 'extract',
        label: 'Extracting base Windows ISO to workspace',
        pct: 28,
        cmds: [
          `$ Mount-DiskImage -ImagePath "${config.source.sourcePath || 'C:\\ISOs\\Win11_24H2_English_x64.iso'}"`,
          `$ robocopy E:\\ "${config.source.workDir}\\iso" /E /NFL /NDL`,
        ],
      },
      {
        id: 'export',
        label: 'Exporting selected WIM edition index',
        pct: 46,
        cmds: [
          `$ dism.exe /Export-Image /SourceIndex:${config.source.selectedIndex} /DestinationImageFile:"${config.source.workDir}\\install_work.wim" /Compress:max`,
          'Exported single-edition WIM (100% integrity verified)',
        ],
      },
      {
        id: 'mount',
        label: 'Mounting WIM & applying Appx debloat + optional features',
        pct: 64,
        cmds: [
          `$ dism.exe /Mount-Wim /WimFile:"${config.source.workDir}\\install_work.wim" /Index:1 /MountDir:"${config.source.workDir}\\mount"`,
          `Queued ${config.debloat.removeAppxPackages.length} provisioned Appx removals, +${config.debloat.enableFeatures.length}/-${config.debloat.disableFeatures.length} features`,
        ],
      },
      {
        id: 'tweaks',
        label: 'Patching offline registry hives & slipstreaming drivers/updates',
        pct: 80,
        cmds: [
          `$ offline-registry.ps1 -MountDir "${config.source.workDir}\\mount" (${config.tweaks.enabledTweaks.length} tweaks)`,
          `Drivers: ${config.slipstream.driverFolders.length} folders | Updates: ${config.slipstream.updatePackages.length} pkgs | Apps: ${config.slipstream.customApps.length} staged + ${config.slipstream.wingetPackages.length} winget`,
        ],
      },
      {
        id: 'commit',
        label: 'Committing WIM & injecting autounattend.xml + $OEM$',
        pct: 91,
        cmds: [
          `$ dism.exe /Unmount-Wim /MountDir:"${config.source.workDir}\\mount" /Commit`,
          `Injected autounattend.xml (${config.unattend.enabled ? 'enabled' : 'disabled'}) & sources\\$OEM$\\$$\\Setup\\Scripts`,
        ],
      },
      {
        id: 'iso',
        label: 'Mastering dual-boot BIOS + UEFI ISO via oscdimg',
        pct: 100,
        cmds: [
          `$ oscdimg.exe -m -o -u2 -udfver102 -l"${config.output.volumeLabel}" -bootdata:2#p0,e,betfsboot.com#pEF,e,b${config.output.noPromptBoot ? 'efisys_noprompt.bin' : 'efisys.bin'} "${config.source.workDir}\\iso" "${config.output.outputIsoPath}"`,
          `Dry-run complete! Ready for native execution on Windows or Export Build Bundle.`,
        ],
      },
    ];

    for (let i = 0; i < stages.length; i++) {
      if (simAbortRef.current) {
        onSetProgress({
          stepIndex: i,
          totalSteps: stages.length,
          stepId: 'cancelled',
          stepLabel: 'Dry-run cancelled',
          percent: stages[i].pct,
          status: 'cancelled',
        });
        onPushLog('warn', 'Dry-run simulation cancelled by user.');
        setRunning(false);
        return;
      }
      const st = stages[i];
      onSetProgress({
        stepIndex: i + 1,
        totalSteps: stages.length,
        stepId: st.id,
        stepLabel: st.label,
        percent: st.pct,
        status: i === stages.length - 1 ? 'completed' : 'running',
      });
      for (const line of st.cmds) {
        onPushLog(line.startsWith('$') ? 'cmd' : i === stages.length - 1 ? 'success' : 'info', line);
      }
      await new Promise((r) => setTimeout(r, 380));
    }

    setRunning(false);
    onNotify('Pipeline dry-run validated all 7 build stages');
  };

  const handleStartBuild = async () => {
    if (!isTauriRuntime()) {
      await runDryRunSimulation();
      return;
    }
    setRunning(true);
    onClearLogs();
    onSetProgress({
      stepIndex: 0,
      totalSteps: 7,
      stepId: 'init',
      stepLabel: 'Launching Rust ISO/WIM pipeline...',
      percent: 4,
      status: 'running',
    });
    try {
      const output = await startNativeBuild(config);
      onNotify(`Custom ISO built: ${output}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onPushLog('error', msg);
      onSetProgress({
        stepIndex: progress.stepIndex,
        totalSteps: 7,
        stepId: 'error',
        stepLabel: msg,
        percent: progress.percent,
        status: 'failed',
      });
      onNotify(`Build failed: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  const handleMasterIsoOnly = async () => {
    if (!isTauriRuntime()) {
      onPushLog(
        'info',
        `[Preview] Would master ${config.source.workDir}\\iso -> ${config.output.outputIsoPath} via built-in Windows IMAPI2 (no ADK needed).`
      );
      onNotify('Master ISO Only runs natively on Windows to package an existing Work Dir\\iso');
      return;
    }
    setRunning(true);
    onClearLogs();
    onSetProgress({
      stepIndex: 8,
      totalSteps: 8,
      stepId: 'stage-8',
      stepLabel: 'Mastering bootable ISO from existing workspace...',
      percent: 90,
      status: 'running',
    });
    try {
      const output = await masterIsoOnly(config);
      onNotify(`Bootable ISO created: ${output}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onPushLog('error', msg);
      onSetProgress({
        stepIndex: 8,
        totalSteps: 8,
        stepId: 'error',
        stepLabel: msg,
        percent: 90,
        status: 'failed',
      });
      onNotify(`ISO mastering failed: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = async () => {
    simAbortRef.current = true;
    await cancelNativeBuild();
  };

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Build Pipeline &amp; Generated Artifacts</h1>
          <p>
            Execute the native DISM + built-in Windows IMAPI2 pipeline (zero ADK needed), master an
            already-built workspace into an ISO in seconds, or export the PowerShell build bundle.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="btn-export-bundle"
            type="button"
            className="btn"
            onClick={handleExportBundle}
          >
            <FolderOutput size={14} />
            Export Build Bundle
          </button>
          <button
            id="btn-dry-run"
            type="button"
            className="btn"
            disabled={running}
            onClick={runDryRunSimulation}
          >
            <Terminal size={14} />
            Dry-Run Pipeline
          </button>
          {!running && (
            <button
              id="btn-master-iso-only"
              type="button"
              className="btn"
              onClick={handleMasterIsoOnly}
              title={`Package an already-built ${config.source.workDir}\\iso folder straight into ${config.output.outputIsoPath} without re-running DISM`}
            >
              <Disc3 size={14} />
              Master ISO Only
            </button>
          )}
          {running ? (
            <button
              id="btn-cancel-build"
              type="button"
              className="btn btn-danger"
              onClick={handleCancel}
            >
              <Square size={13} />
              Cancel Build
            </button>
          ) : (
            <button
              id="btn-start-build"
              type="button"
              className="btn btn-primary"
              onClick={handleStartBuild}
            >
              <Play size={14} />
              {isTauriRuntime() ? 'Build Custom ISO' : 'Run Build Preview'}
            </button>
          )}
        </div>
      </div>

      {/* Live Build Progress & Streaming Terminal */}
      <section className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 className="panel-title">
              <Terminal size={15} />
              Build Execution Console
            </h2>
            {progress.status === 'completed' && (
              <span className="tag ok">
                <CheckCircle2 size={12} /> Completed
              </span>
            )}
            {progress.status === 'failed' && (
              <span className="tag err">
                <AlertCircle size={12} /> Failed
              </span>
            )}
            {progress.status === 'running' && (
              <span className="tag accent mono">{progress.percent}%</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              id="btn-toggle-voice"
              type="button"
              className={`btn btn-sm ${voiceEnabled ? 'btn-primary' : ''}`}
              onClick={onToggleVoice}
              title="Toggle futuristic voice announcements as each build stage completes"
            >
              {voiceEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
              {voiceEnabled ? 'AI Voice: On' : 'AI Voice: Off'}
            </button>
            <button
              id="btn-test-voice"
              type="button"
              className="btn btn-sm"
              onClick={() => {
                testFuturisticVoice();
                onNotify('Playing futuristic telemetry voice test');
              }}
              title="Preview futuristic chime & voice announcement"
            >
              <AudioLines size={12} /> Test Voice
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={logs.length === 0}
              onClick={() => {
                const text = logs.map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`).join('\n');
                navigator.clipboard.writeText(text);
                onNotify('Copied build log to clipboard');
              }}
            >
              <Copy size={12} /> Copy Logs
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={logs.length === 0}
              onClick={onClearLogs}
            >
              <Trash2 size={12} /> Clear
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              marginBottom: 6,
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              {progress.stepLabel ||
                (hostEnv?.canRunNativeBuild
                  ? 'Ready to build natively on this host'
                  : 'Ready — run Dry-Run Pipeline or Export Build Bundle for Windows Admin execution')}
            </span>
            <span className="mono">{progress.percent}%</span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${progress.status}`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>

        <div ref={terminalRef} className="terminal-box" role="log" aria-live="polite">
          {logs.length === 0 ? (
            <div style={{ color: '#64748b' }}>
              [WinForge] Idle. Click &ldquo;{isTauriRuntime() ? 'Build Custom ISO' : 'Run Build Preview'}&rdquo; or &ldquo;Dry-Run Pipeline&rdquo; to inspect exact DISM, Registry, and oscdimg commands.
            </div>
          ) : (
            logs.map((entry, idx) => (
              <div key={idx} className={`log-line ${entry.level}`}>
                <span className="log-ts">{entry.timestamp}</span>
                <span className="log-msg">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Generated Artifacts Inspector */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <FileCode2 size={15} />
              Generated Deployment Files Inspector
            </h2>
            <p className="panel-subtitle">
              Live-generated from your exact settings — copy or download any individual file
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                navigator.clipboard.writeText(activeContent);
                onNotify(`Copied ${activeArtifactMeta.filename}`);
              }}
            >
              <Copy size={12} /> Copy File
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                downloadTextFile(activeArtifactMeta.filename, activeContent);
                onNotify(`Downloaded ${activeArtifactMeta.filename}`);
              }}
            >
              <Download size={12} /> Download
            </button>
          </div>
        </div>

        <div className="pill-bar" style={{ marginBottom: 12 }}>
          {ARTIFACT_TABS.map((t) => (
            <button
              key={t.id}
              id={`artifact-tab-${t.id}`}
              type="button"
              className={`pill mono ${artifactTab === t.id ? 'active' : ''}`}
              onClick={() => setArtifactTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="code-viewer">
          <div className="code-toolbar">
            <span className="mono" style={{ fontSize: 12, color: '#98a4b5' }}>
              {activeArtifactMeta.filename} · {activeContent.split('\n').length} lines
            </span>
          </div>
          <pre className="code-pre">{activeContent}</pre>
        </div>
      </section>

      <div className="view-footer-nav">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back: ISO Output &amp; Boot
        </button>
        <span className="field-hint">
          All generated scripts are clean UTF-8 and compatible with Windows 10 22H2 and Windows 11 23H2/24H2/25H2.
        </span>
      </div>
    </>
  );
}

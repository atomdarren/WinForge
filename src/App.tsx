import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
} from 'lucide-react';
import atomItLogo from './assets/atom-it-logo.png';
import atomWinforgeIcon from './assets/atom-winforge-icon.png';
import { BuildView } from './components/BuildView';
import { DebloatView } from './components/DebloatView';
import { OutputView } from './components/OutputView';
import { SlipstreamView } from './components/SlipstreamView';
import { SourceView } from './components/SourceView';
import { TweaksView } from './components/TweaksView';
import { UnattendView } from './components/UnattendView';
import { createDefaultOfficeConfig, createDefaultProjectConfig, PRESETS } from './data/catalog';
import {
  detectEnvironment,
  inspectSource,
  isTauriRuntime,
  loadProfileFile,
  pickFileDialog,
  restartAsAdmin,
  saveFileDialog,
  saveProfileFile,
  subscribeBuildEvents,
} from './lib/bridge';
import { announceBuildProgress } from './lib/voice';
import type {
  BuildLogEvent,
  BuildProgressEvent,
  HostEnvironment,
  ProjectConfig,
  SourceInspection,
  WorkflowTab,
} from './types';

const TAB_ORDER: WorkflowTab[] = [
  'source',
  'unattend',
  'debloat',
  'tweaks',
  'slipstream',
  'output',
  'build',
];

const SHORT_PRESET_LABELS: Record<string, string> = {
  'win11-clean': 'Clean Pro',
  'gaming-minimal': 'Gaming',
  'dev-workstation': 'Dev Lab',
  'enterprise-golden': 'Enterprise Gold',
};

function nowTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkflowTab>('source');
  const [config, setConfig] = useState<ProjectConfig>(() => createDefaultProjectConfig());
  const [hostEnv, setHostEnv] = useState<HostEnvironment | null>(null);
  const [inspection, setInspection] = useState<SourceInspection | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [logs, setLogs] = useState<BuildLogEvent[]>([]);
  const [progress, setProgress] = useState<BuildProgressEvent>({
    stepIndex: 0,
    totalSteps: 8,
    stepId: 'idle',
    stepLabel: '',
    percent: 0,
    status: 'idle',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const voiceEnabledRef = useRef(voiceEnabled);
  const lastAnnouncedKeyRef = useRef<string>('');

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  const handleProgressUpdate = useCallback((evt: BuildProgressEvent) => {
    setProgress(evt);
    const key = `${evt.stepId}:${evt.status}`;
    if (voiceEnabledRef.current && evt.status !== 'idle' && key !== lastAnnouncedKeyRef.current) {
      lastAnnouncedKeyRef.current = key;
      announceBuildProgress(evt);
    }
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const pushLog = useCallback((level: BuildLogEvent['level'], message: string) => {
    setLogs((prev) => [...prev, { timestamp: nowTime(), level, message }]);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const refreshEnv = useCallback(async () => {
    try {
      const env = await detectEnvironment();
      setHostEnv(env);
    } catch (err) {
      console.error('Host env detection error:', err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void detectEnvironment()
      .then((env) => {
        if (active) setHostEnv(env);
      })
      .catch((err) => console.error('Host env detection error:', err));

    let unlisten = () => {};
    void subscribeBuildEvents(
      (evt) => setLogs((prev) => [...prev, evt]),
      (evt) => handleProgressUpdate(evt)
    ).then((fn) => {
      unlisten = fn;
    });
    return () => {
      active = false;
      unlisten();
    };
  }, [handleProgressUpdate]);

  const handleInspectSource = async (path: string) => {
    if (!path.trim()) return;
    setInspecting(true);
    try {
      const result = await inspectSource(path);
      setInspection(result);
      if (result.indexes.length > 0) {
        const preferred =
          result.indexes.find((i) => i.name.toLowerCase().includes('pro') && !i.name.endsWith(' N')) ??
          result.indexes[0];
        const lowerPath = result.sourcePath.toLowerCase();
        const detectedLocale =
          lowerPath.includes('en-gb') || lowerPath.includes('en_gb')
            ? { lang: 'en-GB', kbd: '0809:00000809', tz: 'GMT Standard Time' }
            : lowerPath.includes('de-de') || lowerPath.includes('de_de')
              ? { lang: 'de-DE', kbd: '0407:00000407', tz: 'W. Europe Standard Time' }
              : lowerPath.includes('fr-fr') || lowerPath.includes('fr_fr')
                ? { lang: 'fr-FR', kbd: '040c:0000040c', tz: 'Romance Standard Time' }
                : lowerPath.includes('es-es') || lowerPath.includes('es_es')
                  ? { lang: 'es-ES', kbd: '0c0a:0000040a', tz: 'Romance Standard Time' }
                  : null;
        setConfig((prev) => ({
          ...prev,
          source: {
            ...prev.source,
            sourcePath: result.sourcePath,
            sourceType: result.sourceType,
            selectedIndex: preferred.index,
            selectedEditionName: preferred.name,
            convertEsdToWim: result.isEsd,
          },
          unattend: detectedLocale
            ? {
                ...prev.unattend,
                language: detectedLocale.lang,
                keyboardLayout: detectedLocale.kbd,
                timezone: detectedLocale.tz,
              }
            : prev.unattend,
        }));
      }
      notify(`Inspected ${result.imageFileInside} (${result.indexes.length} editions)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(`Inspection error: ${msg}`);
    } finally {
      setInspecting(false);
    }
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => preset.apply(prev));
    notify(`Applied preset: ${preset.name}`);
  };

  const handleSaveProfile = async () => {
    try {
      let path: string | undefined;
      if (isTauriRuntime()) {
        const picked = await saveFileDialog({
          title: 'Save WinForge Profile',
          defaultPath: `${config.projectName || 'winforge-profile'}.json`,
          filters: [{ name: 'WinForge Profile JSON', extensions: ['json'] }],
        });
        if (!picked) return;
        path = picked;
      }
      const saved = await saveProfileFile(config, path);
      notify(`Saved profile: ${saved}`);
    } catch (err) {
      notify(`Failed saving profile: ${String(err)}`);
    }
  };

  const handleLoadProfile = async () => {
    if (isTauriRuntime()) {
      const picked = await pickFileDialog({
        title: 'Load WinForge Profile JSON',
        filters: [{ name: 'WinForge Profile JSON', extensions: ['json'] }],
      });
      if (typeof picked === 'string' && picked) {
        try {
          const loaded = await loadProfileFile(picked);
          setConfig({ ...loaded, office: loaded.office ?? createDefaultOfficeConfig() });
          notify(`Loaded profile: ${loaded.projectName}`);
        } catch (err) {
          notify(`Invalid profile: ${String(err)}`);
        }
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleRestartAsAdmin = async () => {
    try {
      await restartAsAdmin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(msg);
    }
  };

  const activeIdx = TAB_ORDER.indexOf(activeTab);
  const goStep = (delta: number) => {
    const next = TAB_ORDER[Math.max(0, Math.min(TAB_ORDER.length - 1, activeIdx + delta))];
    setActiveTab(next);
  };

  // KPI metrics matching Atom Scanner's 4-card top summary
  const slipstreamCount =
    config.slipstream.driverFolders.length +
    config.slipstream.updatePackages.length +
    config.slipstream.customApps.length +
    config.slipstream.wingetPackages.length +
    (config.office.enabled ? 1 : 0);

  const totalCustomizations =
    config.debloat.removeAppxPackages.length + config.tweaks.enabledTweaks.length + slipstreamCount;

  const buildEngineValue =
    progress.status === 'running'
      ? `PHASE ${Math.max(1, progress.stepIndex)}/8`
      : progress.status === 'completed'
        ? 'COMPLETE'
        : progress.status === 'failed'
          ? 'FAILED'
          : 'READY';

  const buildEngineTone =
    progress.status === 'running'
      ? 'accent'
      : progress.status === 'failed'
        ? 'err'
        : 'ok';

  const buildEngineSub =
    progress.status === 'running'
      ? `${progress.percent}% — ${progress.stepLabel}`
      : progress.status === 'completed'
        ? `Built ${config.output.outputIsoPath}`
        : progress.status === 'failed'
          ? 'Check Activity Log for details'
          : 'Ready to forge custom Windows ISO';

  const stepTabs: Array<{ id: WorkflowTab; num: number; label: string; badge?: string }> = [
    { id: 'source', num: 1, label: 'Source & ISO', badge: config.source.sourcePath ? `#${config.source.selectedIndex}` : undefined },
    { id: 'unattend', num: 2, label: 'Unattended', badge: config.unattend.enabled ? 'On' : 'Off' },
    { id: 'debloat', num: 3, label: 'Debloat', badge: `${config.debloat.removeAppxPackages.length}` },
    { id: 'tweaks', num: 4, label: 'Registry', badge: `${config.tweaks.enabledTweaks.length}` },
    { id: 'slipstream', num: 5, label: 'Slipstream & Office', badge: `${slipstreamCount}` },
    { id: 'output', num: 6, label: 'Output & Boot', badge: config.output.bootMode.toUpperCase() },
    { id: 'build', num: 7, label: 'Build & Export' },
  ];

  const isElevated = hostEnv?.isElevated ?? false;
  const dismReady = hostEnv?.tools.find((t) => t.name === 'DISM')?.available ?? false;
  const imapiReady = hostEnv?.tools.find((t) => t.name === 'Windows IMAPI2')?.available ?? false;

  return (
    <div className="atom-shell">
      {/* Hidden browser file picker for Load Profile */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          f.text()
            .then((txt) => {
              const parsed = JSON.parse(txt) as ProjectConfig;
              setConfig({ ...parsed, office: parsed.office ?? createDefaultOfficeConfig() });
              notify(`Loaded profile: ${parsed.projectName || f.name}`);
            })
            .catch(() => notify('Invalid WinForge JSON profile'));
          e.target.value = '';
        }}
      />

      {/* 1. Atom IT Top Brand Header (mirrors Atom Scanner) */}
      <header className="atom-header">
        <div className="atom-brand">
          <img src={atomWinforgeIcon} alt="Atom IT WinForge" className="atom-app-icon" />
          <div className="atom-brand-copy">
            <div className="atom-brand-line">
              <img src={atomItLogo} alt="Atom IT" className="atom-wordmark" />
              <span className="atom-divider" />
              <span className="atom-product-name">WinForge</span>
            </div>
            <span className="atom-subtitle">
              Windows ISO &amp; WIM Image Creator &nbsp;&bull;&nbsp; DISM, Unattend, Debloat, Updates &amp; Office 365
            </span>
          </div>
        </div>

        <div className="atom-header-actions">
          {!isElevated ? (
            <button
              id="btn-restart-admin"
              type="button"
              className="btn-admin-warn"
              onClick={handleRestartAsAdmin}
              title="Relaunch WinForge with Administrator privileges for native DISM servicing"
            >
              <ShieldAlert size={14} />
              Standard User — Restart as Admin
            </button>
          ) : (
            <span className="admin-ok-pill" title="Running with Administrator privileges">
              <ShieldCheck size={14} />
              Administrator
            </span>
          )}

          <button type="button" className="btn btn-sm" onClick={handleLoadProfile}>
            <FolderOpen size={13} /> Load Profile
          </button>
          <button type="button" className="btn btn-sm" onClick={handleSaveProfile}>
            <Save size={13} /> Save Profile
          </button>
          <button
            type="button"
            className="btn btn-sm"
            title="Reset to default Clean Pro configuration"
            onClick={() => {
              setConfig(createDefaultProjectConfig());
              notify('Reset to Clean Pro defaults');
            }}
          >
            <RotateCcw size={13} /> Reset
          </button>
          <button
            id="btn-theme-toggle"
            type="button"
            className="btn btn-sm"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>
      </header>

      {/* 2. Target Project & Preset Command Strip (mirrors Atom Scanner target bar) */}
      <div className="atom-command-bar">
        <div className="atom-cmd-group">
          <span className="atom-cmd-label">Project:</span>
          <input
            id="project-name-input"
            aria-label="Project Name"
            className="project-name-input mono"
            value={config.projectName}
            onChange={(e) =>
              setConfig((prev) => ({ ...prev, projectName: e.target.value, presetId: null }))
            }
          />
          <span className="atom-cmd-label" style={{ marginLeft: 6 }}>Presets:</span>
          <div className="preset-seg-group">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`preset-seg-btn ${config.presetId === p.id ? 'active' : ''}`}
                onClick={() => handleApplyPreset(p.id)}
                title={p.tagline}
              >
                {SHORT_PRESET_LABELS[p.id] ?? p.name}
              </button>
            ))}
          </div>
        </div>

        <button
          id="btn-quick-build"
          type="button"
          className="btn btn-primary"
          onClick={() => setActiveTab('build')}
        >
          <Play size={13} />
          {activeTab === 'build' ? 'Build Console' : 'Go to Build ISO'}
        </button>
      </div>

      {/* 3. 4-Card KPI Summary Strip (mirrors Atom Scanner's 4 metric cards) */}
      <div className="atom-kpi-grid">
        <div className="atom-kpi-card">
          <span className="atom-kpi-label">Source Image</span>
          <span className="atom-kpi-value">
            {inspection?.detectedOsLabel
              ? inspection.detectedOsLabel.replace('Windows 11 Version ', 'Win11 ')
              : config.source.sourcePath
                ? `Index #${config.source.selectedIndex}`
                : 'No ISO Loaded'}
          </span>
          <span className="atom-kpi-sub">
            {config.source.sourcePath
              ? `${config.source.selectedEditionName} (${config.source.exportCompression.toUpperCase()})`
              : "Pick an ISO/WIM in Step 1 to inspect"}
          </span>
        </div>

        <div className="atom-kpi-card">
          <span className="atom-kpi-label">Customizations</span>
          <span className="atom-kpi-value">{totalCustomizations}</span>
          <span className="atom-kpi-sub">
            {config.debloat.removeAppxPackages.length} Appx &bull; {config.tweaks.enabledTweaks.length} Tweaks &bull; Office 365:{' '}
            {config.office.enabled ? (config.office.licensingMode === 'multi_shared' ? 'Multi-User' : 'Single') : 'Off'}
          </span>
        </div>

        <div className="atom-kpi-card">
          <span className="atom-kpi-label">This PC — Privileges &amp; Tools</span>
          <span className={`atom-kpi-value ${isElevated ? 'ok' : 'warn'}`}>
            {isElevated ? 'Admin Ready' : 'Admin Needed'}
          </span>
          <span className="atom-kpi-sub">
            {isElevated
              ? 'DISM + Built-in IMAPI2 active (zero ADK)'
              : 'Click Restart as Admin above for DISM'}
          </span>
        </div>

        <div className="atom-kpi-card">
          <span className="atom-kpi-label">Build Engine</span>
          <span className={`atom-kpi-value ${buildEngineTone}`}>{buildEngineValue}</span>
          <span className="atom-kpi-sub">{buildEngineSub}</span>
        </div>
      </div>

      {/* 4. Horizontal Workflow Pill Navigation (mirrors Atom Scanner's pill filter bar) */}
      <nav className="atom-nav-bar" aria-label="WinForge Workflow Steps">
        <div className="atom-step-pills">
          {stepTabs.map((tab) => (
            <button
              key={tab.id}
              id={`nav-step-${tab.id}`}
              type="button"
              className={`atom-step-pill ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="atom-step-num">{tab.num}.</span>
              <span>{tab.label}</span>
              {tab.badge && <span className="atom-step-count">{tab.badge}</span>}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`atom-voice-switch ${voiceEnabled ? 'on' : ''}`}
          onClick={() => {
            setVoiceEnabled((v) => {
              notify(!v ? 'Protoss (Karass) voice enabled' : 'Protoss voice muted');
              return !v;
            });
          }}
          title="Toggle StarCraft 2 Karass Protoss phase voice announcements"
        >
          <span className="atom-voice-dot" />
          <span>Protoss Voice</span>
        </button>
      </nav>

      {/* 5. Main Workspace Scroll Content */}
      <main className="workspace-scroll">
        <div className="workspace-inner">
          {activeTab === 'source' && (
            <SourceView
              config={config}
              onChange={setConfig}
              inspection={inspection}
              inspecting={inspecting}
              onInspect={handleInspectSource}
              hostEnv={hostEnv}
              onRefreshEnv={refreshEnv}
              onNext={() => goStep(1)}
            />
          )}

          {activeTab === 'unattend' && (
            <UnattendView
              config={config}
              onChange={setConfig}
              onBack={() => goStep(-1)}
              onNext={() => goStep(1)}
              onNotify={notify}
            />
          )}

          {activeTab === 'debloat' && (
            <DebloatView
              config={config}
              onChange={setConfig}
              onBack={() => goStep(-1)}
              onNext={() => goStep(1)}
            />
          )}

          {activeTab === 'tweaks' && (
            <TweaksView
              config={config}
              onChange={setConfig}
              onBack={() => goStep(-1)}
              onNext={() => goStep(1)}
            />
          )}

          {activeTab === 'slipstream' && (
            <SlipstreamView
              config={config}
              inspection={inspection}
              onChange={setConfig}
              onBack={() => goStep(-1)}
              onNext={() => goStep(1)}
              onNotify={notify}
            />
          )}

          {activeTab === 'output' && (
            <OutputView
              config={config}
              onChange={setConfig}
              onBack={() => goStep(-1)}
              onNext={() => goStep(1)}
            />
          )}

          {activeTab === 'build' && (
            <BuildView
              config={config}
              hostEnv={hostEnv}
              progress={progress}
              logs={logs}
              voiceEnabled={voiceEnabled}
              onToggleVoice={() => {
                setVoiceEnabled((v) => {
                  notify(!v ? 'Protoss (Karass) voice enabled' : 'Protoss voice muted');
                  return !v;
                });
              }}
              onPushLog={pushLog}
              onSetProgress={handleProgressUpdate}
              onClearLogs={() => {
                lastAnnouncedKeyRef.current = '';
                setLogs([]);
              }}
              onBack={() => goStep(-1)}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {/* 6. Bottom Status & Action Footer (mirrors Atom Scanner bottom bar) */}
      <footer className="atom-footer">
        <div className="atom-footer-left">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void refreshEnv();
              notify('Refreshed host DISM & IMAPI2 environment');
            }}
          >
            <RefreshCw size={12} /> Refresh Host Tools
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setActiveTab('build')}
          >
            <Terminal size={12} /> Activity Log ({logs.length})
          </button>
          <span className="atom-tool-chip">
            <span className={`status-dot ${dismReady ? 'ok' : 'warn'}`} /> DISM
          </span>
          <span className="atom-tool-chip">
            <span className={`status-dot ${imapiReady ? 'ok' : 'warn'}`} /> IMAPI2
          </span>
          <span className="atom-version-label">Atom IT WinForge v0.3.0</span>
        </div>

        <div className="atom-footer-right">
          <button
            type="button"
            className="btn btn-sm"
            disabled={activeIdx <= 0}
            onClick={() => goStep(-1)}
          >
            <ArrowLeft size={13} /> Back
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={activeIdx >= TAB_ORDER.length - 1}
            onClick={() => goStep(1)}
          >
            Next Step <ArrowRight size={13} />
          </button>
        </div>
      </footer>

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={15} color="var(--success)" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;

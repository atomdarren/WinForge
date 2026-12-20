import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  Moon,
  Save,
  Sun,
  RotateCcw,
} from 'lucide-react';
import { BuildView } from './components/BuildView';
import { DebloatView } from './components/DebloatView';
import { OutputView } from './components/OutputView';
import { Sidebar } from './components/Sidebar';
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

  const goStep = (delta: number) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    const next = TAB_ORDER[Math.max(0, Math.min(TAB_ORDER.length - 1, idx + delta))];
    setActiveTab(next);
  };

  const tauriMode = isTauriRuntime();

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        config={config}
        onApplyPreset={handleApplyPreset}
        hostEnv={hostEnv}
      />

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <input
              id="project-name-input"
              aria-label="Project Name"
              className="project-name-input"
              value={config.projectName}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, projectName: e.target.value, presetId: null }))
              }
            />
            <span className={`runtime-chip ${tauriMode ? 'tauri' : ''}`}>
              {tauriMode ? 'Tauri Desktop Runtime' : 'Browser Preview Mode'}
            </span>
          </div>

          <div className="topbar-actions">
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
                    setConfig(parsed);
                    notify(`Loaded profile: ${parsed.projectName || f.name}`);
                  })
                  .catch(() => notify('Invalid WinForge JSON profile'));
                e.target.value = '';
              }}
            />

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
              className="btn btn-icon"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </header>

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
                    notify(!v ? 'Futuristic AI voice announcements enabled' : 'AI voice muted');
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
      </div>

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

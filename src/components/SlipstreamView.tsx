import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  Download,
  FolderPlus,
  PackagePlus,
  Plus,
  Terminal,
  Trash2,
} from 'lucide-react';
import { WINGET_CATALOG } from '../data/catalog';
import { pickFileDialog } from '../lib/bridge';
import type { CustomAppEntry, ProjectConfig } from '../types';

interface SlipstreamViewProps {
  config: ProjectConfig;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  onBack: () => void;
  onNext: () => void;
}

export function SlipstreamView({ config, onChange, onBack, onNext }: SlipstreamViewProps) {
  const s = config.slipstream;
  const [driverInput, setDriverInput] = useState('');
  const [updateInput, setUpdateInput] = useState('');
  const [wingetInput, setWingetInput] = useState('');
  const [appName, setAppName] = useState('');
  const [appPath, setAppPath] = useState('');
  const [appArgs, setAppArgs] = useState('/S');
  const [appPhase, setAppPhase] = useState<'setupcomplete' | 'firstlogon'>('setupcomplete');

  const setS = (patch: Partial<ProjectConfig['slipstream']>) =>
    onChange((prev) => ({ ...prev, slipstream: { ...prev.slipstream, ...patch } }));

  const addDriverFolder = async () => {
    const picked = await pickFileDialog({
      title: 'Select Extracted Driver Folder (.inf)',
      directory: true,
    });
    if (typeof picked === 'string' && picked && !s.driverFolders.includes(picked)) {
      setS({ driverFolders: [...s.driverFolders, picked] });
    }
  };

  const addUpdateFiles = async () => {
    const picked = await pickFileDialog({
      title: 'Select Windows Update Packages (.msu / .cab)',
      multiple: true,
      filters: [{ name: 'Windows Updates', extensions: ['msu', 'cab'] }],
    });
    const list = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (list.length) {
      const merged = Array.from(new Set([...s.updatePackages, ...list]));
      setS({ updatePackages: merged });
    }
  };

  const browseAppInstaller = async () => {
    const picked = await pickFileDialog({
      title: 'Select Custom Application Installer',
      filters: [{ name: 'Installers & Scripts', extensions: ['exe', 'msi', 'ps1', 'msix'] }],
    });
    if (typeof picked === 'string' && picked) {
      setAppPath(picked);
      if (!appName.trim()) {
        const parts = picked.split(/[\\/]/);
        const fname = parts[parts.length - 1] || 'App';
        setAppName(fname.replace(/\.[^.]+$/, ''));
      }
      if (picked.toLowerCase().endsWith('.msi')) {
        setAppArgs('/qn /norestart');
      }
    }
  };

  const addCustomApp = () => {
    if (!appPath.trim()) return;
    const entry: CustomAppEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: appName.trim() || appPath.split(/[\\/]/).pop() || 'Custom App',
      installerPath: appPath.trim(),
      silentArgs: appArgs.trim(),
      runPhase: appPhase,
    };
    setS({ customApps: [...s.customApps, entry] });
    setAppName('');
    setAppPath('');
    setAppArgs('/S');
  };

  const toggleWinget = (id: string) => {
    const has = s.wingetPackages.includes(id);
    setS({
      wingetPackages: has
        ? s.wingetPackages.filter((x) => x !== id)
        : [...s.wingetPackages, id],
    });
  };

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Slipstream Drivers, Updates &amp; Custom Apps</h1>
          <p>
            Integrate .inf hardware drivers and .msu/.cab updates directly into the WIM, and
            bundle silent installers or Winget packages into `$OEM$`.
          </p>
        </div>
      </div>

      {/* Drivers & Updates */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Cpu size={15} />
                Offline Driver Folders (`/Add-Driver /Recurse`)
              </h2>
              <p className="panel-subtitle">NVMe, Wi-Fi, VirtIO, chipset .inf directories</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={addDriverFolder}>
              <FolderPlus size={13} /> Browse
            </button>
          </div>

          <div className="input-row" style={{ marginBottom: 10 }}>
            <input
              className="input mono"
              placeholder="C:\Drivers\VirtIO-Win"
              value={driverInput}
              onChange={(e) => setDriverInput(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              onClick={() => {
                const v = driverInput.trim();
                if (v && !s.driverFolders.includes(v)) {
                  setS({ driverFolders: [...s.driverFolders, v] });
                  setDriverInput('');
                }
              }}
            >
              <Plus size={14} /> Add
            </button>
          </div>

          <div className="item-list" style={{ marginBottom: 12 }}>
            {s.driverFolders.length === 0 ? (
              <div className="empty-state">No driver folders queued</div>
            ) : (
              s.driverFolders.map((dir) => (
                <div key={dir} className="item-row">
                  <span className="mono" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {dir}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setS({ driverFolders: s.driverFolders.filter((x) => x !== dir) })}
                    title="Remove driver folder"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div
            className={`toggle-row ${s.forceUnsignedDrivers ? 'checked' : ''}`}
            onClick={() => setS({ forceUnsignedDrivers: !s.forceUnsignedDrivers })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Allow Unsigned Drivers (`/ForceUnsigned`)</span>
              <span className="toggle-desc">Permits injecting custom or legacy .inf drivers</span>
            </div>
            <span className="switch" />
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Download size={15} />
                Windows Updates (`.msu` / `.cab`)
              </h2>
              <p className="panel-subtitle">Cumulative updates, servicing stack, language packs</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={addUpdateFiles}>
              <Plus size={13} /> Browse
            </button>
          </div>

          <div className="input-row" style={{ marginBottom: 10 }}>
            <input
              className="input mono"
              placeholder="C:\Updates\windows11.0-kb5050009-x64.msu"
              value={updateInput}
              onChange={(e) => setUpdateInput(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              onClick={() => {
                const v = updateInput.trim();
                if (v && !s.updatePackages.includes(v)) {
                  setS({ updatePackages: [...s.updatePackages, v] });
                  setUpdateInput('');
                }
              }}
            >
              <Plus size={14} /> Add
            </button>
          </div>

          <div className="item-list">
            {s.updatePackages.length === 0 ? (
              <div className="empty-state">No .msu or .cab update packages queued</div>
            ) : (
              s.updatePackages.map((pkg) => (
                <div key={pkg} className="item-row">
                  <span className="mono" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {pkg}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setS({ updatePackages: s.updatePackages.filter((x) => x !== pkg) })}
                    title="Remove update package"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Offline Staged Custom Installers ($OEM$) */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <PackagePlus size={16} />
              Bundled Silent Installers (`sources\$OEM$\$$\Setup\Apps`)
            </h2>
            <p className="panel-subtitle">
              Copied inside the ISO and executed automatically offline during SetupComplete.cmd or FirstLogon.ps1
            </p>
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 10 }}>
          <div className="field">
            <label htmlFor="app-name-input">App Name</label>
            <input
              id="app-name-input"
              className="input"
              placeholder="7-Zip 24.09"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="app-path-input">Installer Path (`.exe`, `.msi`, `.ps1`)</label>
            <div className="input-row">
              <input
                id="app-path-input"
                className="input mono"
                placeholder="C:\Apps\7z2409-x64.exe"
                value={appPath}
                onChange={(e) => setAppPath(e.target.value)}
              />
              <button type="button" className="btn" onClick={browseAppInstaller}>
                Browse
              </button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="app-args-input">Silent Flags &amp; Phase</label>
            <div className="input-row">
              <input
                id="app-args-input"
                className="input mono"
                placeholder="/S or /qn /norestart"
                value={appArgs}
                onChange={(e) => setAppArgs(e.target.value)}
              />
              <select
                className="select"
                style={{ width: 132 }}
                value={appPhase}
                onChange={(e) => setAppPhase(e.target.value as 'setupcomplete' | 'firstlogon')}
              >
                <option value="setupcomplete">SetupComplete</option>
                <option value="firstlogon">FirstLogon</option>
              </select>
              <button id="btn-add-custom-app" type="button" className="btn btn-primary" onClick={addCustomApp}>
                Add
              </button>
            </div>
          </div>
        </div>

        <div className="item-list">
          {s.customApps.length === 0 ? (
            <div className="empty-state">
              No bundled offline installers yet — add .exe / .msi installers above to embed directly in the ISO
            </div>
          ) : (
            s.customApps.map((app) => (
              <div key={app.id} className="item-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong>{app.name}</strong>
                    <span className="tag accent mono">{app.runPhase}</span>
                    {app.silentArgs && <span className="tag mono">{app.silentArgs}</span>}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {app.installerPath}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => setS({ customApps: s.customApps.filter((a) => a.id !== app.id) })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Winget First-Boot Catalog */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Winget First-Boot Applications ({s.wingetPackages.length} selected)</h2>
            <p className="panel-subtitle">
              Silently installed via winget install --silent on first desktop logon when online
            </p>
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 14 }}>
          {WINGET_CATALOG.map((pkg) => {
            const on = s.wingetPackages.includes(pkg.id);
            return (
              <div
                key={pkg.id}
                className={`toggle-row ${on ? 'checked' : ''}`}
                onClick={() => toggleWinget(pkg.id)}
              >
                <div className="toggle-copy">
                  <span className="toggle-title">{pkg.name}</span>
                  <span className="toggle-desc">{pkg.description}</span>
                  <span className="toggle-code">{pkg.id}</span>
                </div>
                <span className="switch" />
              </div>
            );
          })}
        </div>

        <div className="input-row">
          <input
            className="input mono"
            placeholder="Add any Winget ID (e.g. Rufus.Rufus, WinSCP.WinSCP, Valve.Steam)"
            value={wingetInput}
            onChange={(e) => setWingetInput(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              const v = wingetInput.trim();
              if (v && !s.wingetPackages.includes(v)) {
                setS({ wingetPackages: [...s.wingetPackages, v] });
                setWingetInput('');
              }
            }}
          >
            <Plus size={14} /> Add Winget ID
          </button>
        </div>
      </section>

      {/* Custom Script Hooks */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Terminal size={15} />
            Custom Post-Install Script Hooks
          </h2>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="custom-setupcomplete-ta">Append to SetupComplete.cmd (runs as SYSTEM)</label>
            <textarea
              id="custom-setupcomplete-ta"
              className="textarea"
              placeholder="rem Example: powercfg /h off"
              value={s.customSetupComplete}
              onChange={(e) => setS({ customSetupComplete: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="custom-firstlogon-ta">Append to FirstLogon.ps1 (runs as User)</label>
            <textarea
              id="custom-firstlogon-ta"
              className="textarea"
              placeholder="# Example: Set-ExecutionPolicy RemoteSigned -Scope CurrentUser -Force"
              value={s.customFirstLogon}
              onChange={(e) => setS({ customFirstLogon: e.target.value })}
            />
          </div>
        </div>
      </section>

      <div className="view-footer-nav">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back: Registry &amp; Tweaks
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Next: ISO Output &amp; Boot <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
}

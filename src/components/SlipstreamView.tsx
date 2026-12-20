import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CloudDownload,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FolderPlus,
  MonitorSmartphone,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import {
  OFFICE_CHANNELS,
  OFFICE_EXCLUDABLE_APPS,
  OFFICE_PRODUCTS,
  OS_RELEASE_TARGETS,
  WINGET_CATALOG,
} from '../data/catalog';
import {
  downloadCatalogUpdate,
  downloadTextFile,
  pickFileDialog,
  scanMonthlyUpdates,
  subscribeUpdateDownloadProgress,
} from '../lib/bridge';
import { generateOfficeConfigXmlLocal } from '../lib/generators';
import type {
  CatalogUpdate,
  CustomAppEntry,
  OfficeConfig,
  ProjectConfig,
  SourceInspection,
  UpdateDownloadProgress,
  UpdateScanResult,
} from '../types';

interface SlipstreamViewProps {
  config: ProjectConfig;
  inspection: SourceInspection | null;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  onBack: () => void;
  onNext: () => void;
  onNotify: (msg: string) => void;
}

export function SlipstreamView({
  config,
  inspection,
  onChange,
  onBack,
  onNext,
  onNotify,
}: SlipstreamViewProps) {
  const s = config.slipstream;
  const o365 = config.office;

  const [driverInput, setDriverInput] = useState('');
  const [updateInput, setUpdateInput] = useState('');
  const [wingetInput, setWingetInput] = useState('');
  const [appName, setAppName] = useState('');
  const [appPath, setAppPath] = useState('');
  const [appArgs, setAppArgs] = useState('/S');
  const [appPhase, setAppPhase] = useState<'setupcomplete' | 'firstlogon'>('setupcomplete');
  const [showOfficeXml, setShowOfficeXml] = useState(false);

  // Monthly Cumulative Update scanner state
  const detectedTargetIdx = inspection
    ? Math.max(
        0,
        OS_RELEASE_TARGETS.findIndex(
          (t) => t.label.toLowerCase() === inspection.detectedOsLabel.toLowerCase()
        )
      )
    : 0;
  const [overrideOsIdx, setOverrideOsIdx] = useState<number | null>(null);
  const [overrideArch, setOverrideArch] = useState<'x64' | 'arm64' | null>(null);
  const activeOsIdx = overrideOsIdx ?? detectedTargetIdx;
  const activeArch: 'x64' | 'arm64' =
    overrideArch ?? (inspection?.detectedArch?.toLowerCase() === 'arm64' ? 'arm64' : 'x64');
  const [includePreview, setIncludePreview] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<UpdateScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [dlProgress, setDlProgress] = useState<UpdateDownloadProgress | null>(null);

  useEffect(() => {
    let unlisten = () => {};
    void subscribeUpdateDownloadProgress((evt) => {
      setDlProgress(evt);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten();
  }, []);

  const setS = (patch: Partial<ProjectConfig['slipstream']>) =>
    onChange((prev) => ({ ...prev, slipstream: { ...prev.slipstream, ...patch } }));

  const setOffice = (patch: Partial<OfficeConfig>) =>
    onChange((prev) => ({ ...prev, office: { ...prev.office, ...patch } }));

  const handleScanMonthlyUpdates = async () => {
    setScanning(true);
    setScanError(null);
    try {
      const selectedTarget = OS_RELEASE_TARGETS[activeOsIdx] ?? OS_RELEASE_TARGETS[0];
      const osVersion =
        overrideOsIdx !== null
          ? selectedTarget.version
          : inspection?.detectedVersion || selectedTarget.version;
      const arch = activeArch;
      const editionName =
        overrideOsIdx !== null
          ? selectedTarget.edition
          : inspection?.indexes.find((i) => i.index === config.source.selectedIndex)?.name ||
            config.source.selectedEditionName ||
            selectedTarget.edition;

      const res = await scanMonthlyUpdates({
        osVersion,
        arch,
        editionName,
        includePreview,
      });
      setScanResult(res);
      onNotify(`Found ${res.updates.length} updates for ${res.detectedOsLabel} (${res.detectedArch})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setScanError(msg);
      onNotify(`Update scan failed: ${msg}`);
    } finally {
      setScanning(false);
    }
  };

  const handleDownloadUpdate = async (upd: CatalogUpdate) => {
    setDownloadingId(upd.updateId);
    setDlProgress({
      updateId: upd.updateId,
      fileName: `Resolving ${upd.kbNumber || 'update'} links...`,
      fileIndex: 0,
      totalFiles: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      status: 'resolving',
    });
    try {
      const destDir = `${config.source.workDir || 'C:\\WinForgeWork'}\\updates`;
      const res = await downloadCatalogUpdate(upd.updateId, destDir);
      if (res.downloadedFiles.length > 0) {
        onChange((prev) => ({
          ...prev,
          slipstream: {
            ...prev.slipstream,
            updatePackages: Array.from(
              new Set([...prev.slipstream.updatePackages, ...res.downloadedFiles])
            ),
          },
        }));
        onNotify(
          `Downloaded & queued ${res.downloadedFiles.length} package(s) for ${upd.kbNumber || upd.title}`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onNotify(`Download failed: ${msg}`);
    } finally {
      setDownloadingId(null);
      setDlProgress(null);
    }
  };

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

  const toggleOfficeExclude = (appId: string) => {
    const has = o365.excludeApps.includes(appId);
    setOffice({
      excludeApps: has
        ? o365.excludeApps.filter((x) => x !== appId)
        : [...o365.excludeApps, appId],
    });
  };

  const officeXmlPreview = showOfficeXml ? generateOfficeConfigXmlLocal(o365) : '';

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Updates, Office 365, Drivers &amp; Custom Apps</h1>
          <p>
            Scan your ISO to fetch Microsoft&apos;s latest monthly cumulative update (.msu), configure
            Microsoft 365 (Single-User or Multi-User Shared Computer Activation), and slipstream drivers &amp; apps.
          </p>
        </div>
      </div>

      {/* 1. Monthly Windows Cumulative Update Scanner */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <CloudDownload size={16} />
              Monthly Cumulative Update Scanner (Microsoft Update Catalog)
            </h2>
            <p className="panel-subtitle">
              Detects your ISO&apos;s Windows version &amp; build, finds the latest Patch Tuesday monthly
              cumulative update (.msu), and downloads all required checkpoint packages into DISM.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {inspection ? (
              <span className="tag accent mono">
                ISO Detected: {inspection.detectedOsLabel} ({inspection.detectedVersion}) · {inspection.detectedArch}
              </span>
            ) : (
              <span className="tag warn">No ISO inspected yet (using manual target below)</span>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'flex-end',
            marginBottom: 14,
          }}
        >
          <div className="field" style={{ minWidth: 240, flex: 1 }}>
            <label htmlFor="manual-os-select">
              Target Windows Release {inspection && overrideOsIdx === null ? '(Auto-detected from ISO)' : ''}
            </label>
            <select
              id="manual-os-select"
              className="select"
              value={activeOsIdx}
              onChange={(e) => setOverrideOsIdx(Number(e.target.value))}
            >
              {OS_RELEASE_TARGETS.map((t, i) => (
                <option key={`${t.label}-${i}`} value={i}>
                  {t.label} (Build {t.version})
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ width: 130 }}>
            <label htmlFor="manual-arch-select">Architecture</label>
            <select
              id="manual-arch-select"
              className="select"
              value={activeArch}
              onChange={(e) => setOverrideArch(e.target.value as 'x64' | 'arm64')}
            >
              <option value="x64">x64</option>
              <option value="arm64">ARM64</option>
            </select>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              padding: '8px 4px',
            }}
          >
            <input
              type="checkbox"
              checked={includePreview}
              onChange={(e) => setIncludePreview(e.target.checked)}
            />
            Include optional Preview updates
          </label>

          <button
            id="btn-scan-monthly-updates"
            type="button"
            className="btn btn-primary"
            disabled={scanning}
            onClick={handleScanMonthlyUpdates}
          >
            {scanning ? <RefreshCw size={14} /> : <Search size={14} />}
            {scanning ? 'Scanning Microsoft Catalog...' : 'Scan for Monthly Cumulative Update'}
          </button>
        </div>

        {scanError && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              fontSize: 12.5,
              marginBottom: 12,
            }}
          >
            {scanError}
          </div>
        )}

        {dlProgress && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--accent-border)',
              background: 'var(--accent-soft)',
              marginBottom: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              <span className="mono">
                {dlProgress.totalFiles > 0
                  ? `Downloading file ${dlProgress.fileIndex}/${dlProgress.totalFiles}: ${dlProgress.fileName}`
                  : dlProgress.fileName}
              </span>
              <span className="mono">{dlProgress.percent}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${dlProgress.percent}%` }} />
            </div>
          </div>
        )}

        {scanResult && (
          <div style={{ overflowX: 'auto' }}>
            {scanResult.updates.length === 0 ? (
              <div className="empty-state">
                No updates matched query: <span className="mono">{scanResult.searchQuery}</span>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 108 }}>KB</th>
                    <th>Update Title</th>
                    <th style={{ width: 98 }}>Released</th>
                    <th style={{ width: 92 }}>Size</th>
                    <th style={{ width: 175 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {scanResult.updates.map((upd) => {
                    const isDownloading = downloadingId === upd.updateId;
                    const alreadyQueued =
                      upd.kbNumber !== '' &&
                      s.updatePackages.some((p) =>
                        p.toUpperCase().includes(upd.kbNumber.toUpperCase())
                      );
                    return (
                      <tr key={upd.updateId} style={{ cursor: 'default' }}>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {upd.kbNumber || 'Update'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <span>{upd.title}</span>
                            <div style={{ display: 'flex', gap: 6 }}>
                              {upd.isCumulativeOs && !upd.isPreview && (
                                <span className="tag ok">Monthly Patch Tuesday LCU</span>
                              )}
                              {upd.isPreview && <span className="tag warn">Preview</span>}
                              <span className="tag">{upd.classification}</span>
                            </div>
                          </div>
                        </td>
                        <td className="mono">{upd.lastUpdated}</td>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {upd.sizeDisplay}
                        </td>
                        <td>
                          {alreadyQueued ? (
                            <span className="tag ok">
                              <CheckCircle2 size={12} /> Queued in DISM
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={downloadingId !== null}
                              onClick={() => handleDownloadUpdate(upd)}
                            >
                              <Download size={13} />
                              {isDownloading ? 'Downloading...' : 'Download & Queue'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      {/* 2. Microsoft 365 Apps (Office 365) — Single-User or Multi-User */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Building2 size={16} />
              Microsoft 365 Apps (Office 365) Deployment
            </h2>
            <p className="panel-subtitle">
              Official Microsoft Office Deployment Tool (ODT) setup with Single-User, Multi-User
              Shared Computer Activation, or Device-Based Licensing
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              id="btn-toggle-office-xml"
              type="button"
              className="btn btn-sm"
              onClick={() => setShowOfficeXml((v) => !v)}
            >
              {showOfficeXml ? <EyeOff size={13} /> : <Eye size={13} />}
              {showOfficeXml ? 'Hide XML' : 'Preview office-config.xml'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                downloadTextFile('office-config.xml', generateOfficeConfigXmlLocal(o365));
                onNotify('Downloaded office-config.xml');
              }}
            >
              <Download size={13} /> Download XML
            </button>
          </div>
        </div>

        <div
          id="toggle-office-enabled"
          className={`toggle-row ${o365.enabled ? 'checked' : ''}`}
          style={{ marginBottom: 14 }}
          onClick={() => setOffice({ enabled: !o365.enabled })}
        >
          <div className="toggle-copy">
            <span className="toggle-title">Install Microsoft 365 / Office Apps automatically</span>
            <span className="toggle-desc">
              Generates office-config.xml and installs Word, Excel, PowerPoint, Outlook &amp; more silently via ODT
            </span>
          </div>
          <span className="switch" />
        </div>

        {showOfficeXml && (
          <div className="code-viewer" style={{ marginBottom: 14 }}>
            <div className="code-toolbar">
              <span className="mono" style={{ fontSize: 12, color: '#98a4b5' }}>
                office-config.xml (ODT configuration)
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  navigator.clipboard.writeText(officeXmlPreview);
                  onNotify('Copied office-config.xml');
                }}
              >
                <Copy size={12} /> Copy XML
              </button>
            </div>
            <pre className="code-pre">{officeXmlPreview}</pre>
          </div>
        )}

        <div style={{ opacity: o365.enabled ? 1 : 0.52 }}>
          {/* Single-User vs Multi-User Mode Selector */}
          <div className="field" style={{ marginBottom: 14 }}>
            <label>Activation &amp; Licensing Mode</label>
            <div className="grid-3">
              <div
                id="office-mode-single"
                className={`toggle-row ${o365.licensingMode === 'single' ? 'checked' : ''}`}
                onClick={() => setOffice({ enabled: true, licensingMode: 'single' })}
              >
                <div className="toggle-copy">
                  <span className="toggle-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <User size={14} /> Single-User
                  </span>
                  <span className="toggle-desc">
                    Standard per-user license for dedicated personal or work PCs
                  </span>
                  <span className="toggle-code">SharedComputerLicensing=0</span>
                </div>
              </div>

              <div
                id="office-mode-multi"
                className={`toggle-row ${o365.licensingMode === 'multi_shared' ? 'checked' : ''}`}
                onClick={() => setOffice({ enabled: true, licensingMode: 'multi_shared' })}
              >
                <div className="toggle-copy">
                  <span className="toggle-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Users size={14} /> Multi-User (Shared PC / RDS)
                  </span>
                  <span className="toggle-desc">
                    Shared Computer Activation (SCA) for multi-user PCs, RDS &amp; AVD
                  </span>
                  <span className="toggle-code">SharedComputerLicensing=1</span>
                </div>
              </div>

              <div
                id="office-mode-device"
                className={`toggle-row ${o365.licensingMode === 'device' ? 'checked' : ''}`}
                onClick={() => setOffice({ enabled: true, licensingMode: 'device' })}
              >
                <div className="toggle-copy">
                  <span className="toggle-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <MonitorSmartphone size={14} /> Device-Based License
                  </span>
                  <span className="toggle-desc">
                    Licenses the Windows device itself (Enterprise / Education labs)
                  </span>
                  <span className="toggle-code">DeviceBasedLicensing=1</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid-3" style={{ marginBottom: 14 }}>
            <div className="field">
              <label htmlFor="office-product-select">Office 365 Product Suite</label>
              <select
                id="office-product-select"
                className="select"
                value={o365.productId}
                onChange={(e) => {
                  const prod = e.target.value as OfficeConfig['productId'];
                  setOffice({
                    productId: prod,
                    channel: prod === 'ProPlus2024Volume' ? 'PerpetualVL2024' : o365.channel === 'PerpetualVL2024' ? 'Current' : o365.channel,
                  });
                }}
              >
                {OFFICE_PRODUCTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="office-channel-select">Update Channel</label>
              <select
                id="office-channel-select"
                className="select"
                value={o365.channel}
                onChange={(e) =>
                  setOffice({ channel: e.target.value as OfficeConfig['channel'] })
                }
              >
                {OFFICE_CHANNELS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="office-delivery-select">Installer Delivery Method</label>
              <select
                id="office-delivery-select"
                className="select"
                value={o365.installMode}
                onChange={(e) =>
                  setOffice({ installMode: e.target.value as OfficeConfig['installMode'] })
                }
              >
                <option value="online_firstboot">
                  Online on First Boot (Keeps ISO small, fetches latest ODT)
                </option>
                <option value="offline_iso">
                  Offline Pre-Staged inside ISO ($OEM$ — +2.5 GB, zero internet needed)
                </option>
              </select>
            </div>
          </div>

          <div className="grid-3" style={{ marginBottom: 14 }}>
            <div className="field">
              <label htmlFor="office-arch-select">Office Architecture</label>
              <select
                id="office-arch-select"
                className="select"
                value={o365.architecture}
                onChange={(e) => setOffice({ architecture: e.target.value as '64' | '32' })}
              >
                <option value="64">64-bit (Recommended)</option>
                <option value="32">32-bit (Legacy COM add-ins)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="office-lang-select">Office Language</label>
              <select
                id="office-lang-select"
                className="select"
                value={o365.language}
                onChange={(e) => setOffice({ language: e.target.value })}
              >
                <option value="MatchOS">Match Windows OS Language (MatchOS)</option>
                <option value="en-US">English (United States) — en-US</option>
                <option value="en-GB">English (United Kingdom) — en-GB</option>
                <option value="de-DE">German — de-DE</option>
                <option value="fr-FR">French — fr-FR</option>
                <option value="es-ES">Spanish — es-ES</option>
              </select>
            </div>

            <div className="field">
              <label>Upgrade Behavior</label>
              <div
                className={`toggle-row ${o365.removeMsi ? 'checked' : ''}`}
                style={{ padding: '7px 10px' }}
                onClick={() => setOffice({ removeMsi: !o365.removeMsi })}
              >
                <span className="toggle-title" style={{ fontSize: 12.5 }}>
                  Remove legacy MSI Office
                </span>
                <span className="switch" style={{ marginTop: 0 }} />
              </div>
            </div>
          </div>

          <div className="field">
            <label>Exclude Unwanted Office Apps (click to toggle exclusion)</label>
            <div className="pill-bar">
              {OFFICE_EXCLUDABLE_APPS.map((app) => {
                const excluded = o365.excludeApps.includes(app.id);
                return (
                  <button
                    key={app.id}
                    type="button"
                    className={`pill ${excluded ? 'active' : ''}`}
                    onClick={() => toggleOfficeExclude(app.id)}
                  >
                    {excluded ? `✕ Exclude ${app.label}` : `+ Include ${app.label}`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Drivers & Queued Windows Updates */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Cpu size={15} />
                Offline Driver Folders (/Add-Driver /Recurse)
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
              <span className="toggle-title">Allow Unsigned Drivers (/ForceUnsigned)</span>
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
                Queued Windows Updates ({s.updatePackages.length})
              </h2>
              <p className="panel-subtitle">
                Applied via DISM /Add-Package (populated by the Monthly Scanner above or manual files)
              </p>
            </div>
            <button type="button" className="btn btn-sm" onClick={addUpdateFiles}>
              <Plus size={13} /> Browse
            </button>
          </div>

          <div className="input-row" style={{ marginBottom: 10 }}>
            <input
              className="input mono"
              placeholder="C:\Updates\windows11.0-kb5072033-x64.msu"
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
              <div className="empty-state">
                No .msu or .cab update packages queued — click &ldquo;Scan for Monthly Cumulative Update&rdquo; above
              </div>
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

      {/* 4. Offline Staged Custom Installers ($OEM$) */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <PackagePlus size={16} />
              Bundled Silent Installers (sources\$OEM$\$$\Setup\Apps)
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
            <label htmlFor="app-path-input">Installer Path (.exe, .msi, .ps1)</label>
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

      {/* 5. Winget Applications — Offline ISO Bundled or Online First-Boot */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Winget Applications ({s.wingetPackages.length} selected)
            </h2>
            <p className="panel-subtitle">
              {s.bundleWingetOffline
                ? 'Pre-downloaded via winget download directly into the ISO ($OEM$) and installed silently offline before first desktop login'
                : 'Silently installed via winget install --silent on first desktop logon when online'}
            </p>
          </div>
          <span className={`tag ${s.bundleWingetOffline ? 'ok' : 'accent'}`}>
            {s.bundleWingetOffline ? 'Offline ISO Bundling ON' : 'Online First-Boot'}
          </span>
        </div>

        <div
          id="toggle-winget-offline"
          className={`toggle-row ${s.bundleWingetOffline ? 'checked' : ''}`}
          style={{ marginBottom: 14 }}
          onClick={() => setS({ bundleWingetOffline: !s.bundleWingetOffline })}
        >
          <div className="toggle-copy">
            <span className="toggle-title">
              Download &amp; embed selected apps offline inside the ISO (Recommended)
            </span>
            <span className="toggle-desc">
              Downloads real vendor .exe / .msi installers via winget into sources\$OEM$\$$\Setup\WingetApps so apps install silently during SetupComplete with zero internet required on the target PC
            </span>
          </div>
          <span className="switch" />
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

      {/* 6. Custom Script Hooks */}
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

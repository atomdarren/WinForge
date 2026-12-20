import { ArrowLeft, ArrowRight, FolderOpen, HardDriveDownload, Shield } from 'lucide-react';
import { saveFileDialog } from '../lib/bridge';
import type { ProjectConfig } from '../types';

interface OutputViewProps {
  config: ProjectConfig;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  onBack: () => void;
  onNext: () => void;
}

export function OutputView({ config, onChange, onBack, onNext }: OutputViewProps) {
  const o = config.output;
  const setO = (patch: Partial<ProjectConfig['output']>) =>
    onChange((prev) => ({ ...prev, output: { ...prev.output, ...patch } }));

  const handleChooseOutput = async () => {
    const picked = await saveFileDialog({
      title: 'Save Custom Windows ISO As',
      defaultPath: o.outputIsoPath,
      filters: [{ name: 'ISO Disk Image', extensions: ['iso'] }],
    });
    if (picked) {
      setO({ outputIsoPath: picked });
    }
  };

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Bootable ISO Output &amp; Mastering</h1>
          <p>
            Configure UDF 1.02 ISO parameters, UEFI/BIOS dual-boot sectors, and review your build
            summary before generating the image.
          </p>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <HardDriveDownload size={16} />
            ISO Destination &amp; Boot Sector Configuration
          </h2>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor="output-iso-input">Output .iso File Path</label>
            <div className="input-row">
              <input
                id="output-iso-input"
                className="input mono"
                value={o.outputIsoPath}
                onChange={(e) => setO({ outputIsoPath: e.target.value })}
              />
              <button type="button" className="btn" onClick={handleChooseOutput}>
                <FolderOpen size={14} /> Browse
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="volume-label-input">ISO Volume Label (max 32 chars, uppercase)</label>
            <input
              id="volume-label-input"
              className="input mono"
              maxLength={32}
              value={o.volumeLabel}
              onChange={(e) =>
                setO({ volumeLabel: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })
              }
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor="boot-mode-select">Bootloader Mode</label>
            <select
              id="boot-mode-select"
              className="select"
              value={o.bootMode}
              onChange={(e) =>
                setO({ bootMode: e.target.value as ProjectConfig['output']['bootMode'] })
              }
            >
              <option value="dual">Dual Boot — UEFI + Legacy BIOS (Recommended)</option>
              <option value="uefi">UEFI Only (`efisys.bin`)</option>
              <option value="bios">Legacy BIOS Only (`etfsboot.com`)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="iso-engine-select">ISO Mastering Engine</label>
            <select
              id="iso-engine-select"
              className="select"
              value={o.isoEngine}
              onChange={(e) =>
                setO({ isoEngine: e.target.value as ProjectConfig['output']['isoEngine'] })
              }
            >
              <option value="auto">Auto-Detect (oscdimg on Windows, xorriso on Linux/macOS)</option>
              <option value="oscdimg">Windows ADK oscdimg.exe (UDF 1.02)</option>
              <option value="xorriso">`xorriso` (`-as mkisofs -UDF`)</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div
            className={`toggle-row ${o.noPromptBoot ? 'checked' : ''}`}
            onClick={() => setO({ noPromptBoot: !o.noPromptBoot })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Skip &ldquo;Press any key to boot from CD/DVD&rdquo;</span>
              <span className="toggle-desc">
                Uses efisys_noprompt.bin for zero-touch UEFI VM &amp; PXE/USB provisioning
              </span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${o.keepWorkDir ? 'checked' : ''}`}
            onClick={() => setO({ keepWorkDir: !o.keepWorkDir })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Keep Extracted Work Directory After Build</span>
              <span className="toggle-desc">
                Retains extracted ISO tree for quick inspection or manual post-edits
              </span>
            </div>
            <span className="switch" />
          </div>
        </div>
      </section>

      {/* Pre-Flight Summary Audit */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Shield size={15} />
            Pre-Flight Configuration Summary
          </h2>
        </div>

        <div className="summary-grid" style={{ marginBottom: 14 }}>
          <div className="metric-box">
            <div className="metric-label">Target Edition</div>
            <div className="metric-value" style={{ fontSize: 15 }}>
              #{config.source.selectedIndex} {config.source.selectedEditionName.replace('Windows ', 'Win ')}
            </div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Appx Removed</div>
            <div className="metric-value">{config.debloat.removeAppxPackages.length}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Registry Tweaks</div>
            <div className="metric-value">{config.tweaks.enabledTweaks.length}</div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Drivers / Apps</div>
            <div className="metric-value">
              {config.slipstream.driverFolders.length +
                config.slipstream.updatePackages.length +
                config.slipstream.customApps.length +
                config.slipstream.wingetPackages.length}
            </div>
          </div>
        </div>

        <div className="item-list">
          <div className="item-row">
            <span>Unattended Answer File (`autounattend.xml`)</span>
            <span className={`tag ${config.unattend.enabled ? 'ok' : ''}`}>
              {config.unattend.enabled
                ? `Enabled · User: ${config.unattend.createLocalUser ? config.unattend.username : 'OOBE Prompt'}`
                : 'Disabled'}
            </span>
          </div>
          <div className="item-row">
            <span>Windows 11 Hardware Bypasses</span>
            <span className="tag accent mono">
              {[
                config.unattend.bypassTpm && 'TPM',
                config.unattend.bypassSecureBoot && 'SecureBoot',
                config.unattend.bypassRam && 'RAM',
                config.unattend.bypassCpu && 'CPU',
                config.unattend.bypassNro && 'BypassNRO',
              ]
                .filter(Boolean)
                .join(' · ') || 'None'}
            </span>
          </div>
          <div className="item-row">
            <span>Microsoft 365 Apps (Office 365)</span>
            <span className={`tag ${config.office.enabled ? 'ok' : ''}`}>
              {config.office.enabled
                ? `${config.office.productId} · ${
                    config.office.licensingMode === 'multi_shared'
                      ? 'Multi-User (SCA)'
                      : config.office.licensingMode === 'device'
                        ? 'Device-Based'
                        : 'Single-User'
                  } · ${config.office.installMode === 'offline_iso' ? 'Offline ISO' : 'Online First-Boot'}`
                : 'Not included'}
            </span>
          </div>
          <div className="item-row">
            <span>WIM / ESD Export Format</span>
            <span className="tag mono">
              {config.source.exportCompression === 'recovery'
                ? 'sources/install.esd (LZMS Solid)'
                : `sources/install.wim (${config.source.exportCompression.toUpperCase()})`}
            </span>
          </div>
        </div>
      </section>

      <div className="view-footer-nav">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back: Drivers &amp; Apps
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Proceed to Build &amp; Export <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
}

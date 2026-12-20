import {
  Disc,
  FileCode2,
  PackageMinus,
  SlidersHorizontal,
  Layers,
  HardDriveDownload,
  Play,
} from 'lucide-react';
import { PRESETS } from '../data/catalog';
import type { HostEnvironment, ProjectConfig, WorkflowTab } from '../types';

interface SidebarProps {
  activeTab: WorkflowTab;
  onSelectTab: (tab: WorkflowTab) => void;
  config: ProjectConfig;
  onApplyPreset: (presetId: string) => void;
  hostEnv: HostEnvironment | null;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  config,
  onApplyPreset,
  hostEnv,
}: SidebarProps) {
  const slipstreamCount =
    config.slipstream.driverFolders.length +
    config.slipstream.updatePackages.length +
    config.slipstream.customApps.length +
    config.slipstream.wingetPackages.length +
    (config.office.enabled ? 1 : 0);

  const navItems: Array<{
    id: WorkflowTab;
    step: number;
    label: string;
    icon: typeof Disc;
    badge?: string;
  }> = [
    {
      id: 'source',
      step: 1,
      label: 'Source ISO & WIM',
      icon: Disc,
      badge: `#${config.source.selectedIndex}`,
    },
    {
      id: 'unattend',
      step: 2,
      label: 'Unattended Setup',
      icon: FileCode2,
      badge: config.unattend.enabled ? 'XML' : 'Off',
    },
    {
      id: 'debloat',
      step: 3,
      label: 'Debloat & Features',
      icon: PackageMinus,
      badge: `${config.debloat.removeAppxPackages.length}`,
    },
    {
      id: 'tweaks',
      step: 4,
      label: 'Registry & Tweaks',
      icon: SlidersHorizontal,
      badge: `${config.tweaks.enabledTweaks.length}`,
    },
    {
      id: 'slipstream',
      step: 5,
      label: 'Updates, Office & Apps',
      icon: Layers,
      badge: config.office.enabled ? `O365+${slipstreamCount - 1}` : `${slipstreamCount}`,
    },
    {
      id: 'output',
      step: 6,
      label: 'ISO Output & Boot',
      icon: HardDriveDownload,
      badge: config.output.bootMode.toUpperCase(),
    },
    {
      id: 'build',
      step: 7,
      label: 'Build & Export',
      icon: Play,
    },
  ];

  const availableTools = hostEnv?.tools.filter((t) => t.available).length ?? 0;
  const totalTools = hostEnv?.tools.length ?? 0;

  return (
    <aside className="sidebar" aria-label="Workflow navigation">
      <div className="brand-header">
        <div className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div>
          <div className="brand-title">WinForge</div>
          <div className="brand-subtitle">Windows ISO &amp; WIM Studio</div>
        </div>
      </div>

      <div className="sidebar-section-label">Image Pipeline</div>
      <nav className="nav-list">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="nav-item-left">
                <span className="nav-step-num">{item.step}</span>
                <Icon size={15} strokeWidth={1.9} />
                <span>{item.label}</span>
              </span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </button>
          );
        })}
      </nav>

      <div className="preset-box">
        <label htmlFor="preset-select">Quick Build Preset</label>
        <select
          id="preset-select"
          className="select"
          value={config.presetId ?? ''}
          onChange={(e) => {
            if (e.target.value) onApplyPreset(e.target.value);
          }}
        >
          <option value="" disabled>
            Custom Configuration
          </option>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div className="sidebar-footer">
        <div className="env-pill-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              className={`status-dot ${hostEnv?.canRunNativeBuild ? 'ok' : 'warn'}`}
            />
            <span className="mono">{hostEnv ? hostEnv.os : 'Detecting...'}</span>
          </span>
          <span className="mono">
            {availableTools}/{totalTools} tools
          </span>
        </div>
        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
          {hostEnv?.isElevated
            ? 'Elevated privileges ready'
            : 'Export PS1 bundle or run as Admin'}
        </div>
      </div>
    </aside>
  );
}

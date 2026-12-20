import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  PackageMinus,
  Search,
  Sparkles,
  Trash2,
  Cpu,
} from 'lucide-react';
import { APPX_CATALOG, OPTIONAL_FEATURES } from '../data/catalog';
import type { ProjectConfig } from '../types';

interface DebloatViewProps {
  config: ProjectConfig;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  onBack: () => void;
  onNext: () => void;
}

const CATEGORIES = [
  'All',
  'AI & Search',
  'Productivity',
  'Media & Entertainment',
  'System & Utility',
  'Gaming & Xbox',
] as const;

export function DebloatView({ config, onChange, onBack, onNext }: DebloatViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [customPkg, setCustomPkg] = useState('');

  const d = config.debloat;
  const setD = (patch: Partial<ProjectConfig['debloat']>) =>
    onChange((prev) => ({ ...prev, debloat: { ...prev.debloat, ...patch } }));

  const filteredAppx = useMemo(() => {
    const q = query.trim().toLowerCase();
    return APPX_CATALOG.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const toggleAppx = (id: string) => {
    const exists = d.removeAppxPackages.includes(id);
    setD({
      removeAppxPackages: exists
        ? d.removeAppxPackages.filter((x) => x !== id)
        : [...d.removeAppxPackages, id],
    });
  };

  const toggleFeature = (id: string, mode: 'enable' | 'disable') => {
    if (mode === 'enable') {
      const has = d.enableFeatures.includes(id);
      setD({
        enableFeatures: has
          ? d.enableFeatures.filter((x) => x !== id)
          : [...d.enableFeatures, id],
      });
    } else {
      const has = d.disableFeatures.includes(id);
      setD({
        disableFeatures: has
          ? d.disableFeatures.filter((x) => x !== id)
          : [...d.disableFeatures, id],
      });
    }
  };

  const customRemoved = d.removeAppxPackages.filter(
    (id) => !APPX_CATALOG.some((c) => c.id === id)
  );

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Debloat &amp; Windows Optional Features</h1>
          <p>
            Strip provisioned Appx packages offline directly from install.wim before Windows ever
            boots, and toggle DISM optional features.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              setD({
                removeAppxPackages: APPX_CATALOG.filter((a) => a.recommended).map((a) => a.id),
              })
            }
          >
            <Sparkles size={13} /> Recommended ({APPX_CATALOG.filter((a) => a.recommended).length})
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setD({ removeAppxPackages: APPX_CATALOG.map((a) => a.id) })}
          >
            Select All
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setD({ removeAppxPackages: [] })}
          >
            Clear
          </button>
        </div>
      </div>

      {/* System Cleanup Options */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Trash2 size={15} />
            System Stub &amp; Component Store Cleanup
          </h2>
        </div>
        <div className="grid-3">
          <div
            className={`toggle-row ${d.removeOnedrive ? 'checked' : ''}`}
            onClick={() => setD({ removeOnedrive: !d.removeOnedrive })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Remove OneDrive Setup</span>
              <span className="toggle-desc">Deletes OneDriveSetup.exe &amp; Default User Run key</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${d.removeEdgeShortcuts ? 'checked' : ''}`}
            onClick={() => setD({ removeEdgeShortcuts: !d.removeEdgeShortcuts })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Clean Edge Desktop Shortcuts</span>
              <span className="toggle-desc">Removes forced Public Desktop Edge icon during setup</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${d.cleanupComponentStore ? 'checked' : ''}`}
            onClick={() => setD({ cleanupComponentStore: !d.cleanupComponentStore })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">WinSxS /StartComponentCleanup</span>
              <span className="toggle-desc">Reclaims WIM space with /ResetBase before commit</span>
            </div>
            <span className="switch" />
          </div>
        </div>
      </section>

      {/* Appx Removal Catalog */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <PackageMinus size={16} />
              Provisioned Appx Packages to Remove ({d.removeAppxPackages.length} selected)
            </h2>
            <p className="panel-subtitle">
              Removed via Remove-AppxProvisionedPackage on mounted WIM + user-pass safety cleanup
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="pill-bar">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`pill ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', minWidth: 230 }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }}
            />
            <input
              id="appx-search-input"
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Filter Appx packages..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="grid-2">
          {filteredAppx.map((item) => {
            const checked = d.removeAppxPackages.includes(item.id);
            return (
              <div
                key={item.id}
                className={`toggle-row ${checked ? 'checked' : ''}`}
                onClick={() => toggleAppx(item.id)}
              >
                <div className="toggle-copy">
                  <span className="toggle-title">
                    {item.label}{' '}
                    {item.recommended && (
                      <span className="tag" style={{ marginLeft: 4 }}>
                        Recommended
                      </span>
                    )}
                  </span>
                  <span className="toggle-desc">{item.description}</span>
                  <span className="toggle-code">{item.id}</span>
                </div>
                <span className="switch" />
              </div>
            );
          })}
        </div>

        {/* Custom Appx wildcard input */}
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
          <div className="field">
            <label htmlFor="custom-appx-input">Add Custom Provisioned Appx Pattern</label>
            <div className="input-row">
              <input
                id="custom-appx-input"
                className="input mono"
                placeholder="e.g. Microsoft.WindowsAlarms or Disney.37853FC22B2CE"
                value={customPkg}
                onChange={(e) => setCustomPkg(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customPkg.trim()) {
                    const val = customPkg.trim();
                    if (!d.removeAppxPackages.includes(val)) {
                      setD({ removeAppxPackages: [...d.removeAppxPackages, val] });
                    }
                    setCustomPkg('');
                  }
                }}
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const val = customPkg.trim();
                  if (val && !d.removeAppxPackages.includes(val)) {
                    setD({ removeAppxPackages: [...d.removeAppxPackages, val] });
                  }
                  setCustomPkg('');
                }}
              >
                Add Package
              </button>
            </div>
          </div>

          {customRemoved.length > 0 && (
            <div className="pill-bar" style={{ marginTop: 10 }}>
              {customRemoved.map((pkg) => (
                <button
                  key={pkg}
                  type="button"
                  className="pill active mono"
                  onClick={() => toggleAppx(pkg)}
                  title="Click to remove"
                >
                  {pkg} ×
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* DISM Optional Features */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Cpu size={16} />
              DISM Optional Windows Features
            </h2>
            <p className="panel-subtitle">
              Pre-enable virtualization &amp; developer runtimes or remove unwanted inbox components
            </p>
          </div>
          <span className="tag mono">
            +{d.enableFeatures.length} enable / -{d.disableFeatures.length} disable
          </span>
        </div>

        <div className="grid-2">
          {OPTIONAL_FEATURES.map((feat) => {
            const active =
              feat.mode === 'enable'
                ? d.enableFeatures.includes(feat.id)
                : d.disableFeatures.includes(feat.id);
            return (
              <div
                key={feat.id}
                className={`toggle-row ${active ? 'checked' : ''}`}
                onClick={() => toggleFeature(feat.id, feat.mode)}
              >
                <div className="toggle-copy">
                  <span className="toggle-title">
                    {feat.label}{' '}
                    <span className={`tag ${feat.mode === 'enable' ? 'ok' : 'warn'}`}>
                      {feat.mode === 'enable' ? 'Enable' : 'Disable'}
                    </span>
                  </span>
                  <span className="toggle-desc">{feat.description}</span>
                  <span className="toggle-code">{feat.id}</span>
                </div>
                <span className="switch" />
              </div>
            );
          })}
        </div>
      </section>

      <div className="view-footer-nav">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back: Unattended Setup
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Next: Registry &amp; Tweaks <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
}

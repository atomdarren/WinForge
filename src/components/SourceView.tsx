import { useState } from 'react';
import {
  CheckCircle2,
  Disc,
  FolderOpen,
  RefreshCw,
  Search,
  Wrench,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { SAMPLE_WIM_INDEXES } from '../data/catalog';
import { pickFileDialog } from '../lib/bridge';
import type { HostEnvironment, ProjectConfig, SourceInspection } from '../types';

interface SourceViewProps {
  config: ProjectConfig;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  inspection: SourceInspection | null;
  inspecting: boolean;
  onInspect: (path: string) => Promise<void>;
  hostEnv: HostEnvironment | null;
  onRefreshEnv: () => Promise<void>;
  onNext: () => void;
}

export function SourceView({
  config,
  onChange,
  inspection,
  inspecting,
  onInspect,
  hostEnv,
  onRefreshEnv,
  onNext,
}: SourceViewProps) {
  const [dragActive, setDragActive] = useState(false);

  const indexes = inspection?.indexes.length ? inspection.indexes : SAMPLE_WIM_INDEXES;

  const handleBrowseSource = async () => {
    const picked = await pickFileDialog({
      title: 'Select Windows ISO, WIM, or ESD image',
      filters: [{ name: 'Windows Image', extensions: ['iso', 'wim', 'esd'] }],
    });
    if (typeof picked === 'string' && picked) {
      const lower = picked.toLowerCase();
      const sourceType = lower.endsWith('.wim')
        ? 'wim'
        : lower.endsWith('.esd')
          ? 'esd'
          : 'iso';
      onChange((prev) => ({
        ...prev,
        source: { ...prev.source, sourcePath: picked, sourceType },
      }));
      await onInspect(picked);
    }
  };

  const handleBrowseWorkDir = async () => {
    const picked = await pickFileDialog({
      title: 'Select Temporary Working Directory',
      directory: true,
    });
    if (typeof picked === 'string' && picked) {
      onChange((prev) => ({
        ...prev,
        source: { ...prev.source, workDir: picked },
      }));
    }
  };

  const handleLoadSample = async () => {
    const samplePath = 'C:\\ISOs\\Win11_24H2_English_x64.iso';
    onChange((prev) => ({
      ...prev,
      source: { ...prev.source, sourcePath: samplePath, sourceType: 'iso' },
    }));
    await onInspect(samplePath);
  };

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Source Windows ISO &amp; WIM Image</h1>
          <p>
            Load an official Windows 10/11 .iso, install.wim, or install.esd, inspect its
            edition indexes, and configure WIM export compression.
          </p>
        </div>
        <button
          id="btn-load-sample-iso"
          type="button"
          className="btn btn-sm"
          onClick={handleLoadSample}
        >
          <Disc size={14} />
          Load Sample Win11 24H2 Layout
        </button>
      </div>

      {/* Source File Selection */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Disc size={16} />
              Base Image File
            </h2>
            <p className="panel-subtitle">
              Supports multi-edition retail ISO, extracted install.wim, and compressed install.esd
            </p>
          </div>
          {inspection && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="tag accent mono">{inspection.detectedOsLabel}</span>
              <span className="tag mono">Build {inspection.detectedVersion}</span>
              <span className="tag mono">{inspection.imageFileInside}</span>
              {inspection.hasEfiBoot && <span className="tag ok">UEFI</span>}
              {inspection.hasBiosBoot && <span className="tag ok">BIOS</span>}
            </div>
          )}
        </div>

        <div
          className={`source-dropzone ${dragActive ? 'active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) {
              const name = file.name;
              const lower = name.toLowerCase();
              const sourceType = lower.endsWith('.wim')
                ? 'wim'
                : lower.endsWith('.esd')
                  ? 'esd'
                  : 'iso';
              onChange((prev) => ({
                ...prev,
                source: { ...prev.source, sourcePath: name, sourceType },
              }));
              void onInspect(name);
            }
          }}
        >
          <div className="field">
            <label htmlFor="source-path-input">Source ISO / WIM / ESD Path</label>
            <div className="input-row">
              <input
                id="source-path-input"
                className="input mono"
                type="text"
                placeholder="C:\ISOs\Win11_24H2_English_x64.iso"
                value={config.source.sourcePath}
                onChange={(e) => {
                  const v = e.target.value;
                  const lower = v.toLowerCase();
                  const sourceType = lower.endsWith('.wim')
                    ? 'wim'
                    : lower.endsWith('.esd')
                      ? 'esd'
                      : 'iso';
                  onChange((prev) => ({
                    ...prev,
                    source: { ...prev.source, sourcePath: v, sourceType },
                  }));
                }}
              />
              <button
                id="btn-browse-source"
                type="button"
                className="btn"
                onClick={handleBrowseSource}
              >
                <FolderOpen size={14} />
                Browse
              </button>
              <button
                id="btn-inspect-source"
                type="button"
                className="btn btn-primary"
                disabled={inspecting || !config.source.sourcePath.trim()}
                onClick={() => onInspect(config.source.sourcePath)}
              >
                <Search size={14} />
                {inspecting ? 'Inspecting...' : 'Inspect WIM'}
              </button>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="work-dir-input">Working / Mount Directory (requires ~20 GB free)</label>
              <div className="input-row">
                <input
                  id="work-dir-input"
                  className="input mono"
                  type="text"
                  value={config.source.workDir}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      source: { ...prev.source, workDir: e.target.value },
                    }))
                  }
                />
                <button type="button" className="btn" onClick={handleBrowseWorkDir}>
                  <FolderOpen size={14} />
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="wim-compression-select">Target Image Compression</label>
              <select
                id="wim-compression-select"
                className="select"
                value={config.source.exportCompression}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    source: {
                      ...prev.source,
                      exportCompression: e.target.value as ProjectConfig['source']['exportCompression'],
                    },
                  }))
                }
              >
                <option value="max">LZX Maximum — install.wim (Balanced, fast build)</option>
                <option value="recovery">LZMS Solid Recovery — install.esd (Smallest ISO &lt;4GB FAT32)</option>
                <option value="fast">XPRESS Fast — install.wim (Quick iteration)</option>
                <option value="none">Uncompressed — install.wim (Fastest, largest)</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* WIM / ESD Edition Selector */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Windows Edition Index Selection</h2>
            <p className="panel-subtitle">
              {inspection
                ? `Detected ${indexes.length} editions inside ${inspection.imageFileInside}`
                : 'Showing standard Windows 11 24H2 index table — click Inspect WIM after picking your ISO to read actual indexes'}
            </p>
          </div>
          <span className="tag accent mono">
            Selected: #{config.source.selectedIndex} ({config.source.selectedEditionName})
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 38 }} />
                <th style={{ width: 64 }}>Index</th>
                <th>Edition Name</th>
                <th>Arch</th>
                <th>Build</th>
                <th>Expanded Size</th>
                <th>Language</th>
              </tr>
            </thead>
            <tbody>
              {indexes.map((idx) => {
                const selected = config.source.selectedIndex === idx.index;
                return (
                  <tr
                    key={idx.index}
                    className={selected ? 'selected' : ''}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        source: {
                          ...prev.source,
                          selectedIndex: idx.index,
                          selectedEditionName: idx.name,
                        },
                      }))
                    }
                  >
                    <td>
                      <span className="radio-dot" />
                    </td>
                    <td className="mono">{idx.index}</td>
                    <td style={{ fontWeight: selected ? 600 : 400 }}>{idx.name}</td>
                    <td className="mono">{idx.architecture}</td>
                    <td className="mono">{idx.version || '10.0'}</td>
                    <td className="mono">{idx.sizeDisplay || '—'}</td>
                    <td className="mono">{idx.languages.join(', ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Host Tooling & Environment Diagnostics */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Wrench size={15} />
              Host Servicing Toolchain
            </h2>
            <p className="panel-subtitle">
              Native builds use DISM + Windows ADK oscdimg on Windows, or wimlib-imagex + 7z + xorriso on Linux/macOS.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onRefreshEnv}>
            <RefreshCw size={13} />
            Rescan Host
          </button>
        </div>

        <div className="tool-grid">
          {(hostEnv?.tools ?? []).map((tool) => (
            <div key={tool.name} className="tool-card">
              <div className="tool-card-top">
                <span className="tool-name">{tool.name}</span>
                {tool.available ? (
                  <span className="tag ok">
                    <CheckCircle2 size={11} /> Ready
                  </span>
                ) : tool.requiredOnPlatform ? (
                  <span className="tag warn">
                    <AlertTriangle size={11} /> Missing
                  </span>
                ) : (
                  <span className="tag">Optional</span>
                )}
              </div>
              <div className="tool-path" title={tool.path ?? tool.notes}>
                {tool.path ?? tool.notes}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="view-footer-nav">
        <span className="field-hint">
          Tip: Exporting to LZMS Recovery (`.esd`) keeps Windows 11 under 4 GB for FAT32 UEFI USB drives.
        </span>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Next: Unattended Setup
          <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
}

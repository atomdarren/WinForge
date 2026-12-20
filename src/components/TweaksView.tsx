import { ArrowLeft, ArrowRight, SlidersHorizontal } from 'lucide-react';
import { TWEAKS_CATALOG, type TweakCatalogItem } from '../data/catalog';
import type { ProjectConfig } from '../types';

interface TweaksViewProps {
  config: ProjectConfig;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  onBack: () => void;
  onNext: () => void;
}

const GROUPS: Array<TweakCatalogItem['category']> = [
  'Privacy & Telemetry',
  'Taskbar & Start',
  'File Explorer & UX',
  'System & Performance',
];

export function TweaksView({ config, onChange, onBack, onNext }: TweaksViewProps) {
  const enabled = config.tweaks.enabledTweaks;

  const toggle = (id: string) => {
    onChange((prev) => {
      const has = prev.tweaks.enabledTweaks.includes(id);
      return {
        ...prev,
        tweaks: {
          enabledTweaks: has
            ? prev.tweaks.enabledTweaks.filter((t) => t !== id)
            : [...prev.tweaks.enabledTweaks, id],
        },
      };
    });
  };

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Offline Registry &amp; System Tweaks</h1>
          <p>
            Injected directly into the mounted WIM SOFTWARE, SYSTEM, and Default\NTUSER.DAT
            registry hives before committing the image.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                tweaks: { enabledTweaks: TWEAKS_CATALOG.map((t) => t.id) },
              }))
            }
          >
            Enable All ({TWEAKS_CATALOG.length})
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                tweaks: { enabledTweaks: [] },
              }))
            }
          >
            Disable All
          </button>
        </div>
      </div>

      {GROUPS.map((group) => {
        const items = TWEAKS_CATALOG.filter((t) => t.category === group);
        const activeCount = items.filter((t) => enabled.includes(t.id)).length;
        return (
          <section key={group} className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <SlidersHorizontal size={15} />
                {group}
              </h2>
              <span className="tag mono">
                {activeCount}/{items.length} active
              </span>
            </div>
            <div className="grid-2">
              {items.map((item) => {
                const isOn = enabled.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`toggle-row ${isOn ? 'checked' : ''}`}
                    onClick={() => toggle(item.id)}
                  >
                    <div className="toggle-copy">
                      <span className="toggle-title">{item.label}</span>
                      <span className="toggle-desc">{item.description}</span>
                      <span className="toggle-code">{item.regPath}</span>
                    </div>
                    <span className="switch" />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="view-footer-nav">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back: Debloat &amp; Features
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Next: Drivers, Updates &amp; Apps <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
}

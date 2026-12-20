import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  GENERIC_INSTALL_KEYS,
  WINDOWS_LOCALES,
  WINDOWS_TIMEZONES,
} from '../data/catalog';
import { downloadTextFile } from '../lib/bridge';
import { generateAutounattendXmlLocal } from '../lib/generators';
import type { ProjectConfig } from '../types';

interface UnattendViewProps {
  config: ProjectConfig;
  onChange: (updater: (prev: ProjectConfig) => ProjectConfig) => void;
  onBack: () => void;
  onNext: () => void;
  onNotify: (msg: string) => void;
}

export function UnattendView({
  config,
  onChange,
  onBack,
  onNext,
  onNotify,
}: UnattendViewProps) {
  const [showXml, setShowXml] = useState(false);
  const u = config.unattend;

  const setU = (patch: Partial<ProjectConfig['unattend']>) =>
    onChange((prev) => ({ ...prev, unattend: { ...prev.unattend, ...patch } }));

  const xmlPreview = showXml ? generateAutounattendXmlLocal(config) : '';

  const bypassItems: Array<{
    key: keyof Pick<
      ProjectConfig['unattend'],
      'bypassTpm' | 'bypassSecureBoot' | 'bypassRam' | 'bypassCpu' | 'bypassStorage' | 'bypassNro'
    >;
    title: string;
    desc: string;
  }> = [
    { key: 'bypassTpm', title: 'Bypass TPM 2.0 Requirement', desc: 'Injects LabConfig\\BypassTPMCheck=1 in windowsPE' },
    { key: 'bypassSecureBoot', title: 'Bypass Secure Boot Check', desc: 'Injects LabConfig\\BypassSecureBootCheck=1 in windowsPE' },
    { key: 'bypassRam', title: 'Bypass 4 GB RAM Check', desc: 'Injects LabConfig\\BypassRAMCheck=1 for low-memory VMs' },
    { key: 'bypassCpu', title: 'Bypass Unsupported CPU Check', desc: 'Injects LabConfig\\BypassCPUCheck=1 for older hardware' },
    { key: 'bypassStorage', title: 'Bypass 64 GB Disk Check', desc: 'Injects LabConfig\\BypassStorageCheck=1 for compact VM disks' },
    { key: 'bypassNro', title: 'Bypass Microsoft Account (OOBE\\BypassNRO)', desc: 'Allows completely offline installation & local accounts' },
  ];

  return (
    <>
      <div className="view-header">
        <div>
          <h1>Unattended Setup (`autounattend.xml`)</h1>
          <p>
            Automate Windows Setup, bypass Windows 11 hardware gates, skip OOBE nag screens, and
            pre-provision a local Administrator account.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            id="btn-toggle-xml-preview"
            type="button"
            className="btn"
            onClick={() => setShowXml((s) => !s)}
          >
            {showXml ? <EyeOff size={14} /> : <Eye size={14} />}
            {showXml ? 'Hide XML Preview' : 'Live XML Preview'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              downloadTextFile('autounattend.xml', generateAutounattendXmlLocal(config));
              onNotify('Downloaded autounattend.xml');
            }}
          >
            <Download size={14} />
            Download XML
          </button>
        </div>
      </div>

      {/* Master Toggle */}
      <div
        className={`toggle-row ${u.enabled ? 'checked' : ''}`}
        onClick={() => setU({ enabled: !u.enabled })}
      >
        <div className="toggle-copy">
          <span className="toggle-title">Embed autounattend.xml into ISO root</span>
          <span className="toggle-desc">
            Windows Setup automatically detects and executes /autounattend.xml from USB or ISO root during boot.
          </span>
        </div>
        <span className="switch" />
      </div>

      {showXml && (
        <div className="code-viewer">
          <div className="code-toolbar">
            <span className="mono" style={{ fontSize: 12, color: '#98a4b5' }}>
              autounattend.xml (live preview)
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                navigator.clipboard.writeText(xmlPreview);
                onNotify('Copied autounattend.xml to clipboard');
              }}
            >
              <Copy size={12} /> Copy XML
            </button>
          </div>
          <pre className="code-pre">{xmlPreview}</pre>
        </div>
      )}

      {/* Windows 11 Hardware & MSA Bypasses */}
      <section className="panel" style={{ opacity: u.enabled ? 1 : 0.55 }}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <ShieldCheck size={16} />
              Hardware Requirements &amp; OOBE Bypasses
            </h2>
            <p className="panel-subtitle">
              Applied cleanly via windowsPE and specialize RunSynchronous passes
            </p>
          </div>
        </div>
        <div className="grid-2">
          {bypassItems.map((item) => (
            <div
              key={item.key}
              className={`toggle-row ${u[item.key] ? 'checked' : ''}`}
              onClick={() => setU({ [item.key]: !u[item.key] })}
            >
              <div className="toggle-copy">
                <span className="toggle-title">{item.title}</span>
                <span className="toggle-desc">{item.desc}</span>
              </div>
              <span className="switch" />
            </div>
          ))}
        </div>
      </section>

      {/* Local User Account & Identity */}
      <section className="panel" style={{ opacity: u.enabled ? 1 : 0.55 }}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <UserCheck size={16} />
              Local Account &amp; Machine Identity
            </h2>
            <p className="panel-subtitle">
              Pre-create an offline Administrators account and skip Microsoft sign-in prompts
            </p>
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div
            className={`toggle-row ${u.createLocalUser ? 'checked' : ''}`}
            onClick={() => setU({ createLocalUser: !u.createLocalUser })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Create Local Administrator Account</span>
              <span className="toggle-desc">Adds user to local Administrators group during OOBE</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${u.autoLogon ? 'checked' : ''}`}
            onClick={() => setU({ autoLogon: !u.autoLogon })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Auto-Logon on First Boot</span>
              <span className="toggle-desc">Automatically logs in once to execute FirstLogon.ps1</span>
            </div>
            <span className="switch" />
          </div>
        </div>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="unattend-username">Local Username</label>
            <input
              id="unattend-username"
              className="input"
              type="text"
              disabled={!u.createLocalUser}
              value={u.username}
              onChange={(e) => setU({ username: e.target.value })}
              placeholder="Admin"
            />
          </div>
          <div className="field">
            <label htmlFor="unattend-password">Password (optional)</label>
            <input
              id="unattend-password"
              className="input"
              type="password"
              disabled={!u.createLocalUser}
              value={u.password}
              onChange={(e) => setU({ password: e.target.value })}
              placeholder="Leave blank for no password"
            />
          </div>
          <div className="field">
            <label htmlFor="unattend-pcname">Computer Name (`*` = random)</label>
            <input
              id="unattend-pcname"
              className="input mono"
              type="text"
              value={u.computerName}
              onChange={(e) => setU({ computerName: e.target.value })}
              placeholder="WINFORGE-PC"
            />
          </div>
        </div>
      </section>

      {/* Regional, Product Key & OOBE Options */}
      <section className="panel" style={{ opacity: u.enabled ? 1 : 0.55 }}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <FileCode2 size={16} />
              Locale, Edition &amp; OOBE Automation
            </h2>
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor="unattend-locale">Display &amp; System Locale</label>
            <select
              id="unattend-locale"
              className="select"
              value={u.language}
              onChange={(e) => {
                const found = WINDOWS_LOCALES.find((l) => l.code === e.target.value);
                setU({
                  language: e.target.value,
                  keyboardLayout: found?.kbd ?? u.keyboardLayout,
                });
              }}
            >
              {WINDOWS_LOCALES.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.label} ({loc.code})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="unattend-kbd">Keyboard Input Locale</label>
            <input
              id="unattend-kbd"
              className="input mono"
              value={u.keyboardLayout}
              onChange={(e) => setU({ keyboardLayout: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="unattend-tz">Windows Timezone</label>
            <select
              id="unattend-tz"
              className="select"
              value={u.timezone}
              onChange={(e) => setU({ timezone: e.target.value })}
            >
              {WINDOWS_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label htmlFor="unattend-key">Product Key (optional — use generic key to skip key prompt)</label>
            <input
              id="unattend-key"
              className="input mono"
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
              value={u.productKey}
              onChange={(e) => setU({ productKey: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="unattend-key-preset">Quick Insert Generic Install Key</label>
            <select
              id="unattend-key-preset"
              className="select"
              value={GENERIC_INSTALL_KEYS.some((k) => k.key === u.productKey) ? u.productKey : '__custom'}
              onChange={(e) => {
                if (e.target.value !== '__custom') setU({ productKey: e.target.value });
              }}
            >
              {GENERIC_INSTALL_KEYS.map((k) => (
                <option key={k.label} value={k.key}>
                  {k.label}
                </option>
              ))}
              <option value="__custom">Custom Product Key</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div
            className={`toggle-row ${u.skipEula ? 'checked' : ''}`}
            onClick={() => setU({ skipEula: !u.skipEula })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Accept License Terms (Skip EULA)</span>
              <span className="toggle-desc">Automatically accepts EULA in WinPE and OOBE</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${u.skipOobePrivacy ? 'checked' : ''}`}
            onClick={() => setU({ skipOobePrivacy: !u.skipOobePrivacy })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Skip OOBE Privacy Questions (Opt-Out)</span>
              <span className="toggle-desc">Sets ProtectYourPC=3 (disable telemetry &amp; express privacy)</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${u.skipOobeNetwork ? 'checked' : ''}`}
            onClick={() => setU({ skipOobeNetwork: !u.skipOobeNetwork })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Skip Wi-Fi / Network Setup in OOBE</span>
              <span className="toggle-desc">Prevents OOBE from forcing updates before desktop</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${u.disableBitlocker ? 'checked' : ''}`}
            onClick={() => setU({ disableBitlocker: !u.disableBitlocker })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Prevent Automatic BitLocker Encryption</span>
              <span className="toggle-desc">Stops Windows 11 24H2 from auto-encrypting drives on clean install</span>
            </div>
            <span className="switch" />
          </div>

          <div
            className={`toggle-row ${u.autoSelectEdition ? 'checked' : ''}`}
            onClick={() => setU({ autoSelectEdition: !u.autoSelectEdition })}
          >
            <div className="toggle-copy">
              <span className="toggle-title">Auto-Select Edition Index (#{config.source.selectedIndex})</span>
              <span className="toggle-desc">Skips edition chooser screen during Windows Setup</span>
            </div>
            <span className="switch" />
          </div>
        </div>
      </section>

      <div className="view-footer-nav">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={14} /> Back: Source ISO
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          Next: Debloat &amp; Features <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
}

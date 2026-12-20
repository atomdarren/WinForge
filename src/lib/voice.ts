import type { BuildProgressEvent } from '../types';

type ChimeKind = 'init' | 'step' | 'complete' | 'error';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  peakGain = 0.08
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** Plays a crisp futuristic sci-fi HUD synth chime using the Web Audio API. */
export function playTelemetryChime(kind: ChimeKind): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (kind === 'init') {
      playTone(ctx, 440, 0.0, 0.14, 'sine', 0.07);
      playTone(ctx, 659.25, 0.09, 0.18, 'triangle', 0.06);
      playTone(ctx, 880, 0.18, 0.24, 'sine', 0.05);
    } else if (kind === 'step') {
      // Crisp ascending dual-harmonic telemetry ping
      playTone(ctx, 587.33, 0.0, 0.13, 'sine', 0.075);
      playTone(ctx, 880.0, 0.08, 0.2, 'sine', 0.065);
      playTone(ctx, 1760.0, 0.08, 0.14, 'triangle', 0.022);
    } else if (kind === 'complete') {
      // Uplifting sci-fi completion triad fanfare
      playTone(ctx, 523.25, 0.0, 0.18, 'sine', 0.08);
      playTone(ctx, 659.25, 0.1, 0.2, 'sine', 0.075);
      playTone(ctx, 783.99, 0.2, 0.22, 'sine', 0.075);
      playTone(ctx, 1046.5, 0.3, 0.45, 'sine', 0.085);
      playTone(ctx, 2093.0, 0.3, 0.32, 'triangle', 0.022);
    } else {
      // Calm descending alert pulse
      playTone(ctx, 466.16, 0.0, 0.18, 'triangle', 0.07);
      playTone(ctx, 311.13, 0.14, 0.28, 'sine', 0.075);
    }
  } catch {
    // Audio playback optional if host audio device is unavailable
  }
}

function selectFuturisticVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Prefer modern Microsoft Edge/Windows 11 neural voices (smooth, crisp AI timbre)
  const preferredPatterns = [
    /sonia.*online.*natural/i,
    /aria.*online.*natural/i,
    /ryan.*online.*natural/i,
    /libby.*online.*natural/i,
    /jenny.*online.*natural/i,
    /guy.*online.*natural/i,
    /natural/i,
    /zira/i,
    /hazel/i,
    /george/i,
    /david/i,
    /^en/i,
  ];

  for (const pat of preferredPatterns) {
    const match = voices.find((v) => pat.test(v.name) || pat.test(v.lang));
    if (match) return match;
  }
  return voices[0] ?? null;
}

export function speakFuturistic(text: string, chime: ChimeKind = 'step'): void {
  playTelemetryChime(chime);
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = selectFuturisticVoice();
    if (voice) utterance.voice = voice;
    // Slight sci-fi synthetic calibration: poised cadence, cool pitch
    utterance.rate = 1.04;
    utterance.pitch = 0.92;
    utterance.volume = 0.95;

    // Tiny delay so the telemetry chime leads the spoken phrase cleanly
    window.setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore speech interruption
      }
    }, 180);
  } catch {
    // ignore speech API errors
  }
}

export function announceBuildProgress(evt: BuildProgressEvent): void {
  if (evt.status === 'completed') {
    speakFuturistic(
      'Forge sequence complete. Custom Windows ISO is built and ready for deployment.',
      'complete'
    );
    return;
  }
  if (evt.status === 'failed') {
    speakFuturistic(
      'Alert. Build sequence interrupted. Mounted WIM image has been safely discarded.',
      'error'
    );
    return;
  }
  if (evt.status === 'cancelled') {
    speakFuturistic('Build sequence cancelled by operator.', 'error');
    return;
  }

  // Stage-by-stage completion announcements (matches both real 8-step PowerShell build & 7-step dry-run)
  const announcements: Record<string, { text: string; chime: ChimeKind }> = {
    'stage-1': { text: 'WinForge sequence initiated. Preparing workspace directories.', chime: 'init' },
    'stage-2': { text: 'Workspace initialized. Extracting base Windows ISO image.', chime: 'step' },
    'stage-3': { text: 'ISO extraction complete. Exporting selected Windows edition.', chime: 'step' },
    'stage-4': { text: 'Edition export complete. Mounting WIM image via DISM.', chime: 'step' },
    'stage-5': { text: 'WIM image mounted. Applying debloat, features, drivers, and monthly updates.', chime: 'step' },
    'stage-6': { text: 'Image servicing and updates complete. Patching offline registry hives.', chime: 'step' },
    'stage-7': { text: 'Offline registry tweaks complete. Committing WIM image changes.', chime: 'step' },
    'stage-8': { text: 'WIM image committed and optimized. Mastering bootable Windows ISO.', chime: 'step' },
    // Dry-run & cross-platform step IDs
    validate: { text: 'WinForge sequence initiated. Validating image workspace.', chime: 'init' },
    extract: { text: 'Workspace ready. Extracting base Windows ISO.', chime: 'step' },
    export: { text: 'ISO extraction complete. Exporting edition index.', chime: 'step' },
    wim: { text: 'ISO extraction complete. Exporting edition index.', chime: 'step' },
    mount: { text: 'Edition export complete. Mounting WIM image.', chime: 'step' },
    tweaks: { text: 'Debloat and features complete. Patching offline registry hives.', chime: 'step' },
    inject: { text: 'WIM export complete. Injecting unattended setup and scripts.', chime: 'step' },
    commit: { text: 'Registry tweaks complete. Committing WIM image.', chime: 'step' },
    iso: { text: 'WIM image committed. Mastering bootable Windows ISO.', chime: 'step' },
  };

  const entry = announcements[evt.stepId];
  if (entry) {
    speakFuturistic(entry.text, entry.chime);
  }
}

export function testFuturisticVoice(): void {
  speakFuturistic(
    'WinForge telemetry voice online. All build stages will be announced as each sequence completes.',
    'init'
  );
}

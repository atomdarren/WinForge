import type { BuildProgressEvent } from '../types';
import { synthesizeSpeechWav } from './bridge';

type ChimeKind = 'init' | 'step' | 'complete' | 'error';

export interface BuildPhaseDef {
  phase: number;
  stepId: string;
  shortTitle: string;
  description: string;
}

export const BUILD_PHASES: BuildPhaseDef[] = [
  { phase: 1, stepId: 'stage-1', shortTitle: 'Workspace', description: 'Prepare build directories' },
  { phase: 2, stepId: 'stage-2', shortTitle: 'Extract ISO', description: 'Unpack base Windows ISO' },
  { phase: 3, stepId: 'stage-3', shortTitle: 'Export Edition', description: 'Extract chosen edition WIM' },
  { phase: 4, stepId: 'stage-4', shortTitle: 'Mount WIM', description: 'Mount image via DISM' },
  { phase: 5, stepId: 'stage-5', shortTitle: 'Debloat & Updates', description: 'Appx, features, drivers & CU' },
  { phase: 6, stepId: 'stage-6', shortTitle: 'Offline Registry', description: 'Patch offline registry hives' },
  { phase: 7, stepId: 'stage-7', shortTitle: 'Commit & Pack', description: 'Commit WIM & compress ESD' },
  { phase: 8, stepId: 'stage-8', shortTitle: 'Master ISO', description: 'Forge bootable BIOS/UEFI ISO' },
];

let sharedAudioCtx: AudioContext | null = null;
let sharedReverbBuffer: AudioBuffer | null = null;
let activeSources: AudioScheduledSourceNode[] = [];
let speechRequestSeq = 0;
let testLineIdx = 0;
const wavCache = new Map<string, ArrayBuffer>();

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

/** Synthesizes a shimmering cavernous cathedral/Nexus stereo reverb impulse response. */
function getCathedralImpulse(ctx: AudioContext): AudioBuffer {
  if (sharedReverbBuffer && sharedReverbBuffer.sampleRate === ctx.sampleRate) {
    return sharedReverbBuffer;
  }
  const durationSec = 2.3;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    // Deterministic subtle stereo decorrelation + golden exponential decay
    let seed = ch === 0 ? 0x13579bdf : 0x2468ace1;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const t = i / length;
      const env = Math.pow(1 - t, 2.75);
      // Slight early reflections shimmer for Protoss crystalline hall feel
      const shimmer = 1 + 0.16 * Math.sin(i * 0.0021 + ch * 1.4);
      data[i] = white * env * shimmer * 0.65;
    }
  }
  sharedReverbBuffer = impulse;
  return impulse;
}

function stopActiveAudio(): void {
  for (const src of activeSources) {
    try {
      src.stop();
    } catch {
      // already ended
    }
  }
  activeSources = [];
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function playKhalaTone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  peakGain = 0.075
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + durationSec + 0.03);
}

/** Plays a Protoss Khala / Pylon warp-in crystalline cathedral chime using Web Audio API. */
export function playProtossChime(kind: ChimeKind): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const reverb = ctx.createConvolver();
    reverb.buffer = getCathedralImpulse(ctx);
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.55;
    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.72;

    const bus = ctx.createGain();
    bus.connect(dryGain);
    bus.connect(reverb);
    reverb.connect(wetGain);
    dryGain.connect(ctx.destination);
    wetGain.connect(ctx.destination);

    if (kind === 'init') {
      // Iconic Protoss Nexus / Warp-In resonant fifth + crystalline shimmer
      playKhalaTone(ctx, bus, 130.81, 0.0, 0.75, 'triangle', 0.07); // C3 drone
      playKhalaTone(ctx, bus, 196.0, 0.04, 0.7, 'sine', 0.06); // G3
      playKhalaTone(ctx, bus, 392.0, 0.1, 0.45, 'sine', 0.055); // G4
      playKhalaTone(ctx, bus, 587.33, 0.18, 0.55, 'triangle', 0.045); // D5
    } else if (kind === 'step') {
      // Protoss Pylon / Khala psionic chime (golden harmonic fifth swell)
      playKhalaTone(ctx, bus, 146.83, 0.0, 0.55, 'triangle', 0.065); // D3
      playKhalaTone(ctx, bus, 293.66, 0.05, 0.42, 'sine', 0.06); // D4
      playKhalaTone(ctx, bus, 440.0, 0.12, 0.48, 'sine', 0.058); // A4
      playKhalaTone(ctx, bus, 880.0, 0.16, 0.36, 'triangle', 0.028); // A5 crystalline shimmer
    } else if (kind === 'complete') {
      // Golden Armada triumphant chord (D2 + A2 + D4 + F#4 + A4 + D5)
      playKhalaTone(ctx, bus, 73.42, 0.0, 1.1, 'triangle', 0.075);
      playKhalaTone(ctx, bus, 146.83, 0.04, 1.0, 'sine', 0.065);
      playKhalaTone(ctx, bus, 293.66, 0.1, 0.85, 'sine', 0.06);
      playKhalaTone(ctx, bus, 369.99, 0.18, 0.8, 'sine', 0.055);
      playKhalaTone(ctx, bus, 440.0, 0.25, 0.9, 'sine', 0.06);
      playKhalaTone(ctx, bus, 587.33, 0.32, 1.0, 'triangle', 0.05);
    } else {
      // Dark Templar / Pylon depleted ominous low-fifth pulse
      playKhalaTone(ctx, bus, 146.83, 0.0, 0.38, 'sawtooth', 0.045);
      playKhalaTone(ctx, bus, 110.0, 0.18, 0.55, 'triangle', 0.065);
      playKhalaTone(ctx, bus, 73.42, 0.22, 0.65, 'sine', 0.065);
    }
  } catch {
    // Audio playback optional if host audio device is unavailable
  }
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Generates Blizzard's classic StarCraft Protoss "telepathic reverse-reverb pre-echo"
 * by reversing the speech audio, applying a short hall decay offline, and flipping it back!
 */
async function buildReversePreEcho(
  ctx: AudioContext,
  dryBuffer: AudioBuffer,
  playbackRate: number
): Promise<AudioBuffer | null> {
  try {
    const padSec = 0.55;
    const rate = dryBuffer.sampleRate;
    const padSamples = Math.floor(padSec * rate);
    const totalLen = dryBuffer.length + padSamples;

    // 1. Time-reverse dry mono mix into a buffer with trailing room for decay
    const revInput = ctx.createBuffer(1, totalLen, rate);
    const dst = revInput.getChannelData(0);
    const src = dryBuffer.getChannelData(0);
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[src.length - 1 - i];
    }

    // 2. Render through a short dark hall reverb offline
    const offline = new OfflineAudioContext(1, totalLen, rate);
    const srcNode = offline.createBufferSource();
    srcNode.buffer = revInput;

    const shortIrLen = Math.floor(0.42 * rate);
    const shortIr = offline.createBuffer(1, shortIrLen, rate);
    const irData = shortIr.getChannelData(0);
    let seed = 0x51a7c4af;
    for (let i = 0; i < shortIrLen; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      irData[i] = ((seed / 0xffffffff) * 2 - 1) * Math.pow(1 - i / shortIrLen, 3.1) * 0.5;
    }

    const conv = offline.createConvolver();
    conv.buffer = shortIr;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 0.8;

    srcNode.connect(conv);
    conv.connect(bp);
    bp.connect(offline.destination);
    srcNode.start(0);

    const rendered = await offline.startRendering();

    // 3. Flip rendered tail back forward -> ghostly Protoss pre-echo!
    const preEcho = ctx.createBuffer(1, totalLen, rate);
    const out = preEcho.getChannelData(0);
    const renData = rendered.getChannelData(0);
    for (let i = 0; i < totalLen; i++) {
      out[i] = renData[totalLen - 1 - i];
    }
    // Keep reference to playbackRate in case caller adjusts duration
    void playbackRate;
    return preEcho;
  } catch {
    return null;
  }
}

/**
 * Plays a decoded PCM WAV speech buffer through the full StarCraft Protoss Psionic DSP rack:
 * - Telepathic reverse-reverb pre-echo
 * - Deep authoritative baritone pitch shift (0.87x) + warm EQ
 * - Sub-harmonic Khala phantom voice layer (0.82x, lowpassed)
 * - Stereo ping-pong psionic echo + cavernous Cathedral ConvolverNode reverb
 */
async function playThroughProtossDsp(
  ctx: AudioContext,
  wavBytes: ArrayBuffer,
  seq: number
): Promise<boolean> {
  try {
    // decodeAudioData detaches the ArrayBuffer, so slice a fresh copy
    const decoded = await ctx.decodeAudioData(wavBytes.slice(0));
    if (seq !== speechRequestSeq) return true;

    const mainRate = 0.87;
    const subRate = 0.82;
    const preEchoBuffer = await buildReversePreEcho(ctx, decoded, mainRate);
    if (seq !== speechRequestSeq) return true;

    const now = ctx.currentTime + 0.16;

    // Master dynamics compressor so layered Protoss harmonics stay punchy and clean
    const masterComp = ctx.createDynamicsCompressor();
    masterComp.threshold.value = -14;
    masterComp.knee.value = 18;
    masterComp.ratio.value = 4;
    masterComp.attack.value = 0.005;
    masterComp.release.value = 0.18;
    masterComp.connect(ctx.destination);

    // Shared Cathedral Reverb bus
    const reverb = ctx.createConvolver();
    reverb.buffer = getCathedralImpulse(ctx);
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.44;
    reverb.connect(reverbGain);
    reverbGain.connect(masterComp);

    // Stereo Psionic Ping-Pong Delay bus
    const delayL = ctx.createDelay(0.5);
    delayL.delayTime.value = 0.115;
    const delayR = ctx.createDelay(0.5);
    delayR.delayTime.value = 0.175;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'bandpass';
    delayFilter.frequency.value = 1250;
    delayFilter.Q.value = 0.7;
    const fbGain = ctx.createGain();
    fbGain.gain.value = 0.24;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.28;

    const merger = ctx.createChannelMerger(2);
    delayFilter.connect(delayL);
    delayFilter.connect(delayR);
    delayL.connect(merger, 0, 0);
    delayR.connect(merger, 0, 1);
    delayR.connect(fbGain);
    fbGain.connect(delayFilter);
    merger.connect(delayWet);
    delayWet.connect(masterComp);

    // Primary Voice EQ: warm resonant chest + crystalline presence
    const lowWarm = ctx.createBiquadFilter();
    lowWarm.type = 'peaking';
    lowWarm.frequency.value = 210;
    lowWarm.Q.value = 1.1;
    lowWarm.gain.value = 4.2;

    const hiPresence = ctx.createBiquadFilter();
    hiPresence.type = 'peaking';
    hiPresence.frequency.value = 2700;
    hiPresence.Q.value = 1.0;
    hiPresence.gain.value = 3.5;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.96;

    const mainSrc = ctx.createBufferSource();
    mainSrc.buffer = decoded;
    mainSrc.playbackRate.value = mainRate;
    mainSrc.connect(lowWarm);
    lowWarm.connect(hiPresence);
    hiPresence.connect(dryGain);
    hiPresence.connect(reverb);
    hiPresence.connect(delayFilter);
    dryGain.connect(masterComp);

    // Sub-Harmonic Khala Phantom Voice (iconic Protoss dual-voice Archon/Templar timbre)
    const subSrc = ctx.createBufferSource();
    subSrc.buffer = decoded;
    subSrc.playbackRate.value = subRate;
    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.value = 920;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.34;
    subSrc.connect(subLp);
    subLp.connect(subGain);
    subGain.connect(masterComp);
    subGain.connect(reverb);

    const scheduled: AudioScheduledSourceNode[] = [mainSrc, subSrc];

    // Telepathic Reverse-Reverb Pre-Echo (starts slightly ahead so words shimmer into existence)
    const preOffsetSec = preEchoBuffer ? 0.55 / mainRate : 0;
    const mainStart = preEchoBuffer ? now + 0.24 : now;

    if (preEchoBuffer) {
      const preSrc = ctx.createBufferSource();
      preSrc.buffer = preEchoBuffer;
      preSrc.playbackRate.value = mainRate;
      const preGain = ctx.createGain();
      preGain.gain.value = 0.26;
      preSrc.connect(preGain);
      preGain.connect(masterComp);
      preGain.connect(reverb);
      preSrc.start(Math.max(ctx.currentTime + 0.01, mainStart - preOffsetSec + 0.24));
      scheduled.push(preSrc);
    }

    mainSrc.start(mainStart);
    subSrc.start(mainStart + 0.025);
    activeSources = scheduled;
    return true;
  } catch {
    return false;
  }
}

function selectProtossBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Prefer deep authoritative male English voices (UK/US) for Protoss Templar presence
  const preferredPatterns = [
    /ryan.*online.*natural/i,
    /george/i,
    /guy.*online.*natural/i,
    /christopher.*online.*natural/i,
    /eric.*online.*natural/i,
    /steffan.*online.*natural/i,
    /david/i,
    /mark/i,
    /male/i,
    /natural/i,
    /^en/i,
  ];

  for (const pat of preferredPatterns) {
    const match = voices.find((v) => pat.test(v.name) || pat.test(v.lang));
    if (match) return match;
  }
  return voices[0] ?? null;
}

function speakBrowserFallback(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = selectProtossBrowserVoice();
    if (voice) utterance.voice = voice;
    // Deep, ancient, unhurried Protoss Templar cadence
    utterance.rate = 0.84;
    utterance.pitch = 0.52;
    utterance.volume = 1.0;

    window.setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore speech interruption
      }
    }, 220);
  } catch {
    // ignore speech API errors
  }
}

/**
 * Speaks `text` in a StarCraft Protoss voice:
 * - On Windows desktop (Tauri), synthesizes real WAV speech and processes it through the
 *   Web Audio Protoss Psionic DSP rack (reverse-reverb pre-echo, sub-harmonic phantom layer,
 *   stereo psionic echo, and cathedral reverb).
 * - In browser preview or non-Windows hosts, falls back cleanly to deep male Web Speech +
 *   the Protoss Khala Web Audio chime.
 */
export function speakProtoss(text: string, chime: ChimeKind = 'step'): void {
  stopActiveAudio();
  const mySeq = ++speechRequestSeq;
  playProtossChime(chime);

  void (async () => {
    const ctx = getAudioContext();
    if (ctx) {
      let wavBuf = wavCache.get(text);
      if (!wavBuf) {
        const b64 = await synthesizeSpeechWav(text);
        if (b64 && mySeq === speechRequestSeq) {
          wavBuf = base64ToArrayBuffer(b64);
          if (wavCache.size > 24) wavCache.clear();
          wavCache.set(text, wavBuf);
        }
      }
      if (wavBuf && mySeq === speechRequestSeq) {
        const ok = await playThroughProtossDsp(ctx, wavBuf, mySeq);
        if (ok) return;
      }
    }
    if (mySeq === speechRequestSeq) {
      speakBrowserFallback(text);
    }
  })();
}

/**
 * Announces each build phase completion in Protoss style with humorous noble endings.
 * Because `stage-N` fires as Phase N begins, entering Phase N (for N >= 2) announces
 * "Phase (N-1) complete, <humorous title>" before naming the next phase!
 */
export function announceBuildProgress(evt: BuildProgressEvent): void {
  if (evt.status === 'completed') {
    speakProtoss(
      'Phase 8 complete. All phases complete, my lord and master. En Taro Adun! Your custom Windows ISO stands ready for battle. No additional pylons required.',
      'complete'
    );
    return;
  }
  if (evt.status === 'failed') {
    speakProtoss(
      'Alert, my lord and master. The warp conduit has faltered. The mounted image has been safely discarded. Perhaps we must construct additional pylons.',
      'error'
    );
    return;
  }
  if (evt.status === 'cancelled') {
    speakProtoss('Warp sequence recalled at your command, my lord and master.', 'error');
    return;
  }

  const announcements: Record<string, { text: string; chime: ChimeKind }> = {
    'stage-1': {
      text: 'En Taro Adun. Warp sequence initiated. Entering Phase 1, preparing the sacred workspace, my lord and master.',
      chime: 'init',
    },
    'stage-2': {
      text: 'Phase 1 complete, my lord and master. Now extracting the base Windows ISO.',
      chime: 'step',
    },
    'stage-3': {
      text: 'Phase 2 complete, oh supreme architect of silicon. Exporting your chosen Windows edition.',
      chime: 'step',
    },
    'stage-4': {
      text: 'Phase 3 complete, my glorious commander. Mounting the WIM image into the Khala.',
      chime: 'step',
    },
    'stage-5': {
      text: 'Phase 4 complete, oh mighty ruler of the realm. Purging bloatware and warping in monthly updates.',
      chime: 'step',
    },
    'stage-6': {
      text: 'Phase 5 complete, your magnificent eminence. Not even Microsoft bloat could withstand us. Patching offline registry hives.',
      chime: 'step',
    },
    'stage-7': {
      text: 'Phase 6 complete, oh grand overlord of the desktop. Committing and compressing the image. Perhaps fetch a brew, my lord.',
      chime: 'step',
    },
    'stage-8': {
      text: 'Phase 7 complete, my most exalted lord and master. Forging the bootable Windows ISO now.',
      chime: 'step',
    },
    'master-only': {
      text: 'En Taro Adun. Entering Phase 8, mastering your bootable Windows ISO directly from the warp matrix, my lord and master.',
      chime: 'init',
    },
    // Cross-platform Linux/macOS fallback IDs
    validate: {
      text: 'En Taro Adun. Warp sequence initiated. Entering Phase 1, validating the sacred workspace, my lord and master.',
      chime: 'init',
    },
    extract: {
      text: 'Phase 1 complete, my lord and master. Extracting the base Windows ISO.',
      chime: 'step',
    },
    wim: {
      text: 'Phase 2 complete, oh supreme architect of silicon. Exporting your Windows edition.',
      chime: 'step',
    },
    inject: {
      text: 'Phase 3 complete, my glorious commander. Injecting unattended setup and deployment scripts.',
      chime: 'step',
    },
    iso: {
      text: 'Phase 7 complete, my most exalted lord and master. Forging the bootable Windows ISO now.',
      chime: 'step',
    },
  };

  const entry = announcements[evt.stepId];
  if (entry) {
    speakProtoss(entry.text, entry.chime);
  }
}

const TEST_LINES = [
  'En Taro Adun. Protoss voice matrix online. Phase 1 complete, my lord and master.',
  'My life for Aiur... and for clean Windows installs. Phase 2 complete, oh supreme commander of the realm.',
  'The Khala is strong within this ISO. All phases ready, your most glorious eminence. No additional pylons required.',
];

export function testProtossVoice(): void {
  const line = TEST_LINES[testLineIdx % TEST_LINES.length];
  testLineIdx += 1;
  speakProtoss(line, 'init');
}

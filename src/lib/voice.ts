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

/** Synthesizes a bright, crisp Protoss Temple hall impulse response (1.35s, tight & crystalline). */
function getTempleImpulse(ctx: AudioContext): AudioBuffer {
  if (sharedReverbBuffer && sharedReverbBuffer.sampleRate === ctx.sampleRate) {
    return sharedReverbBuffer;
  }
  const durationSec = 1.35;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let seed = ch === 0 ? 0x13579bdf : 0x2468ace1;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const t = i / length;
      const env = Math.pow(1 - t, 3.0);
      // Crystalline high-templar early reflection shimmer
      const shimmer = 1 + 0.22 * Math.sin(i * 0.0042 + ch * 1.5);
      data[i] = white * env * shimmer * 0.62;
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
  peakGain = 0.07
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** Plays a snappy StarCraft 2 High Templar / Karass psionic shimmer chime. */
export function playProtossChime(kind: ChimeKind): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const reverb = ctx.createConvolver();
    reverb.buffer = getTempleImpulse(ctx);
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.48;
    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.72;

    const bus = ctx.createGain();
    bus.connect(dryGain);
    bus.connect(reverb);
    reverb.connect(wetGain);
    dryGain.connect(ctx.destination);
    wetGain.connect(ctx.destination);

    if (kind === 'init') {
      playKhalaTone(ctx, bus, 220.0, 0.0, 0.34, 'triangle', 0.06);
      playKhalaTone(ctx, bus, 440.0, 0.03, 0.32, 'sine', 0.055);
      playKhalaTone(ctx, bus, 659.25, 0.07, 0.38, 'triangle', 0.045);
    } else if (kind === 'step') {
      playKhalaTone(ctx, bus, 293.66, 0.0, 0.28, 'sine', 0.058);
      playKhalaTone(ctx, bus, 440.0, 0.04, 0.32, 'sine', 0.055);
      playKhalaTone(ctx, bus, 880.0, 0.07, 0.26, 'triangle', 0.03);
    } else if (kind === 'complete') {
      playKhalaTone(ctx, bus, 146.83, 0.0, 0.75, 'triangle', 0.068);
      playKhalaTone(ctx, bus, 293.66, 0.03, 0.65, 'sine', 0.06);
      playKhalaTone(ctx, bus, 369.99, 0.09, 0.65, 'sine', 0.055);
      playKhalaTone(ctx, bus, 440.0, 0.14, 0.7, 'sine', 0.058);
      playKhalaTone(ctx, bus, 587.33, 0.19, 0.75, 'triangle', 0.05);
    } else {
      playKhalaTone(ctx, bus, 185.0, 0.0, 0.28, 'sawtooth', 0.04);
      playKhalaTone(ctx, bus, 138.59, 0.12, 0.42, 'triangle', 0.06);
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
 * Generates a tight, crisp StarCraft 2 High Templar (Karass) telepathic reverse-reverb pre-echo
 * so words shimmer into existence without dragging the pacing.
 */
async function buildReversePreEcho(
  ctx: AudioContext,
  dryBuffer: AudioBuffer
): Promise<AudioBuffer | null> {
  try {
    const padSec = 0.28;
    const rate = dryBuffer.sampleRate;
    const padSamples = Math.floor(padSec * rate);
    const totalLen = dryBuffer.length + padSamples;

    const revInput = ctx.createBuffer(1, totalLen, rate);
    const dst = revInput.getChannelData(0);
    const src = dryBuffer.getChannelData(0);
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[src.length - 1 - i];
    }

    const offline = new OfflineAudioContext(1, totalLen, rate);
    const srcNode = offline.createBufferSource();
    srcNode.buffer = revInput;

    const shortIrLen = Math.floor(0.24 * rate);
    const shortIr = offline.createBuffer(1, shortIrLen, rate);
    const irData = shortIr.getChannelData(0);
    let seed = 0x51a7c4af;
    for (let i = 0; i < shortIrLen; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      irData[i] = ((seed / 0xffffffff) * 2 - 1) * Math.pow(1 - i / shortIrLen, 3.2) * 0.55;
    }

    const conv = offline.createConvolver();
    conv.buffer = shortIr;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1450;
    bp.Q.value = 0.9;

    srcNode.connect(conv);
    conv.connect(bp);
    bp.connect(offline.destination);
    srcNode.start(0);

    const rendered = await offline.startRendering();

    const preEcho = ctx.createBuffer(1, totalLen, rate);
    const out = preEcho.getChannelData(0);
    const renData = rendered.getChannelData(0);
    for (let i = 0; i < totalLen; i++) {
      out[i] = renData[totalLen - 1 - i];
    }
    return preEcho;
  } catch {
    return null;
  }
}

/**
 * Processes PCM WAV speech through the StarCraft 2 Karass (High Templar) Psionic DSP rack:
 * - Crisp speaking pace (TTS Rate +2 paired with 0.94x pitch -> brisk, articulate, zero drag)
 * - Signature SC2 metallic stereo flanger / comb-chorus (14ms/21ms modulated LFO)
 * - Tight telepathic reverse-reverb pre-echo (0.28s)
 * - Tight Khala harmonic doubling (0.90x stereo layer, clean midrange)
 * - Bright crystalline Temple hall reverb (1.35s) + dynamics compressor
 */
async function playThroughKarassDsp(
  ctx: AudioContext,
  wavBytes: ArrayBuffer,
  seq: number
): Promise<boolean> {
  try {
    const decoded = await ctx.decodeAudioData(wavBytes.slice(0));
    if (seq !== speechRequestSeq) return true;

    const mainRate = 0.94;
    const harmonyRate = 0.9;
    const preEchoBuffer = await buildReversePreEcho(ctx, decoded);
    if (seq !== speechRequestSeq) return true;

    const now = ctx.currentTime + 0.06;

    const masterComp = ctx.createDynamicsCompressor();
    masterComp.threshold.value = -13;
    masterComp.knee.value = 16;
    masterComp.ratio.value = 4;
    masterComp.attack.value = 0.004;
    masterComp.release.value = 0.14;
    masterComp.connect(ctx.destination);

    // Bright crystalline Protoss Temple reverb
    const reverb = ctx.createConvolver();
    reverb.buffer = getTempleImpulse(ctx);
    const reverbFilter = ctx.createBiquadFilter();
    reverbFilter.type = 'highpass';
    reverbFilter.frequency.value = 260;
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.36;
    reverb.connect(reverbFilter);
    reverbFilter.connect(reverbGain);
    reverbGain.connect(masterComp);

    // Signature StarCraft 2 Protoss metallic psionic chorus/flanger (Karass / Tassadar shimmer!)
    const flangeL = ctx.createDelay(0.1);
    flangeL.delayTime.value = 0.014;
    const flangeR = ctx.createDelay(0.1);
    flangeR.delayTime.value = 0.021;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.55;
    const lfoDepthL = ctx.createGain();
    lfoDepthL.gain.value = 0.0022;
    const lfoDepthR = ctx.createGain();
    lfoDepthR.gain.value = -0.0022;
    lfo.connect(lfoDepthL);
    lfo.connect(lfoDepthR);
    lfoDepthL.connect(flangeL.delayTime);
    lfoDepthR.connect(flangeR.delayTime);

    const flangeFb = ctx.createGain();
    flangeFb.gain.value = 0.34;
    const flangeBp = ctx.createBiquadFilter();
    flangeBp.type = 'bandpass';
    flangeBp.frequency.value = 1750;
    flangeBp.Q.value = 0.65;
    const flangeWet = ctx.createGain();
    flangeWet.gain.value = 0.42;

    const merger = ctx.createChannelMerger(2);
    flangeBp.connect(flangeL);
    flangeBp.connect(flangeR);
    flangeL.connect(merger, 0, 0);
    flangeR.connect(merger, 0, 1);
    flangeR.connect(flangeFb);
    flangeFb.connect(flangeBp);
    merger.connect(flangeWet);
    flangeWet.connect(masterComp);

    // Crisp telepathic echo tap (short, clean)
    const echoDelay = ctx.createDelay(0.4);
    echoDelay.delayTime.value = 0.095;
    const echoHp = ctx.createBiquadFilter();
    echoHp.type = 'bandpass';
    echoHp.frequency.value = 1500;
    echoHp.Q.value = 0.8;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.22;
    echoDelay.connect(echoHp);
    echoHp.connect(echoGain);
    echoGain.connect(masterComp);
    echoGain.connect(reverb);

    // Primary Voice EQ: clean chest authority + sharp SC2 crystalline presence
    const lowWarm = ctx.createBiquadFilter();
    lowWarm.type = 'peaking';
    lowWarm.frequency.value = 230;
    lowWarm.Q.value = 1.1;
    lowWarm.gain.value = 3.2;

    const metallicEdge = ctx.createBiquadFilter();
    metallicEdge.type = 'peaking';
    metallicEdge.frequency.value = 2900;
    metallicEdge.Q.value = 1.1;
    metallicEdge.gain.value = 4.5;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.94;

    const mainSrc = ctx.createBufferSource();
    mainSrc.buffer = decoded;
    mainSrc.playbackRate.value = mainRate;
    mainSrc.connect(lowWarm);
    lowWarm.connect(metallicEdge);
    metallicEdge.connect(dryGain);
    metallicEdge.connect(flangeBp);
    metallicEdge.connect(echoDelay);
    metallicEdge.connect(reverb);
    dryGain.connect(masterComp);

    // Tight Khala harmonic double (subtle depth without dragging)
    const harmSrc = ctx.createBufferSource();
    harmSrc.buffer = decoded;
    harmSrc.playbackRate.value = harmonyRate;
    const harmHp = ctx.createBiquadFilter();
    harmHp.type = 'highpass';
    harmHp.frequency.value = 180;
    const harmLp = ctx.createBiquadFilter();
    harmLp.type = 'lowpass';
    harmLp.frequency.value = 2200;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.28;
    harmSrc.connect(harmHp);
    harmHp.connect(harmLp);
    harmLp.connect(harmGain);
    harmGain.connect(masterComp);
    harmGain.connect(reverb);

    const scheduled: AudioScheduledSourceNode[] = [mainSrc, harmSrc, lfo];
    const mainStart = preEchoBuffer ? now + 0.12 : now;

    if (preEchoBuffer) {
      const preSrc = ctx.createBufferSource();
      preSrc.buffer = preEchoBuffer;
      preSrc.playbackRate.value = mainRate;
      const preGain = ctx.createGain();
      preGain.gain.value = 0.25;
      preSrc.connect(preGain);
      preGain.connect(masterComp);
      preGain.connect(reverb);
      const preLead = 0.28 / mainRate;
      preSrc.start(Math.max(ctx.currentTime + 0.01, mainStart - preLead + 0.14));
      scheduled.push(preSrc);
    }

    lfo.start(now);
    const clipDuration = decoded.duration / harmonyRate + 1.8;
    lfo.stop(mainStart + clipDuration);
    mainSrc.start(mainStart);
    harmSrc.start(mainStart + 0.012);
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
    // Brisk, noble Karass cadence
    utterance.rate = 1.08;
    utterance.pitch = 0.72;
    utterance.volume = 1.0;

    window.setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore speech interruption
      }
    }, 100);
  } catch {
    // ignore speech API errors
  }
}

/**
 * Speaks `text` in a crisp StarCraft 2 High Templar (Karass) Protoss voice.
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
        const ok = await playThroughKarassDsp(ctx, wavBuf, mySeq);
        if (ok) return;
      }
    }
    if (mySeq === speechRequestSeq) {
      speakBrowserFallback(text);
    }
  })();
}

/**
 * Announces each build phase completion in crisp Karass / Protoss style with humorous noble endings.
 */
export function announceBuildProgress(evt: BuildProgressEvent): void {
  if (evt.status === 'completed') {
    speakProtoss(
      'Phase 8 complete. All phases complete, my lord and master! En Taro Adun — your custom Windows ISO stands ready. I am honored to serve.',
      'complete'
    );
    return;
  }
  if (evt.status === 'failed') {
    speakProtoss(
      'Forgive my failure, my lord and master. The warp conduit has faltered and the mounted image has been safely discarded.',
      'error'
    );
    return;
  }
  if (evt.status === 'cancelled') {
    speakProtoss('As you intend, my lord and master. Build sequence recalled.', 'error');
    return;
  }

  const announcements: Record<string, { text: string; chime: ChimeKind }> = {
    'stage-1': {
      text: 'I am honored to serve, my lord and master. Entering Phase 1, preparing the sacred workspace.',
      chime: 'init',
    },
    'stage-2': {
      text: 'Phase 1 complete, my lord and master. I will oblige — extracting the base Windows ISO.',
      chime: 'step',
    },
    'stage-3': {
      text: 'Phase 2 complete, oh supreme architect of silicon. Exporting your chosen Windows edition.',
      chime: 'step',
    },
    'stage-4': {
      text: 'Phase 3 complete, my glorious commander. As you intend — mounting the WIM image into the Khala.',
      chime: 'step',
    },
    'stage-5': {
      text: 'Phase 4 complete, oh mighty ruler of the realm. Purging bloatware and warping in monthly updates.',
      chime: 'step',
    },
    'stage-6': {
      text: 'Phase 5 complete, your magnificent eminence. Bloatware is a stain within the Khala. Patching offline registry hives.',
      chime: 'step',
    },
    'stage-7': {
      text: 'Phase 6 complete, oh grand overlord of the desktop. It is a privilege — committing and compressing the image.',
      chime: 'step',
    },
    'stage-8': {
      text: 'Phase 7 complete, my most exalted lord and master. Forging the bootable Windows ISO now.',
      chime: 'step',
    },
    'master-only': {
      text: 'I am honored to serve, my lord and master. Entering Phase 8, mastering your bootable Windows ISO now.',
      chime: 'init',
    },
    validate: {
      text: 'I am honored to serve, my lord and master. Entering Phase 1, validating the workspace.',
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
      text: 'Phase 3 complete, my glorious commander. Injecting unattended setup and scripts.',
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
  'I am honored to serve. Phase 1 complete, my lord and master.',
  'The Khala illuminates my path, and your Windows install. Phase 2 complete, oh supreme commander.',
  'Ugh, I wish I could not read your mind. Phase 3 complete, your magnificent eminence.',
];

export function testProtossVoice(): void {
  const line = TEST_LINES[testLineIdx % TEST_LINES.length];
  testLineIdx += 1;
  speakProtoss(line, 'init');
}

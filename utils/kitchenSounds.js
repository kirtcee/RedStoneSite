// utils/kitchenSounds.js
//
// New-order ring for the kitchen screen: a tone that plays CONSTANTLY (no
// pauses) while any order is waiting to be accepted, and stops on Accept.
// Each tone is one short musical loop, built here sample by sample (no sound
// files), with every note's ring-out wrapped around the end of the loop so
// it repeats seamlessly. Staff pick one with "Sound" in the kitchen header;
// the choice is saved on that tablet only (localStorage).

export const SOUNDS = [
  { key: "melody", name: "Melody" },
  { key: "glow", name: "Soft Pulse" },
  { key: "bright", name: "Bright Loop" },
];
export const DEFAULT_SOUND = "melody";
const STORE_KEY = "rs_kitchen_sound";
const RATE = 44100;

export function savedSound() {
  try {
    const k = localStorage.getItem(STORE_KEY);
    return SOUNDS.some((s) => s.key === k) ? k : DEFAULT_SOUND;
  } catch {
    return DEFAULT_SOUND;
  }
}
export function saveSound(key) {
  try {
    localStorage.setItem(STORE_KEY, key);
  } catch {}
}

const hz = (semitonesFromA4) => 440 * 2 ** (semitonesFromA4 / 12);
// note names -> semitones from A4
const N = { C5: 3, D5: 5, E5: 7, F5: 8, G5: 10, A5: 12, B5: 14, C6: 15, D6: 17, E6: 19, G4: -2, A4: 0, B4: 2 };

// Each loop: a list of notes [name, start (beats), length (beats)] + tempo + voice.
//   pluck: marimba/bell-like, rings out
//   pad:   smooth held tone that swells, so there's never silence
const LOOPS = {
  melody: {
    beat: 0.22,
    beats: 16,
    voice: "pluck",
    notes: [
      ["E5", 0], ["G5", 1], ["C6", 2], ["G5", 3], ["E6", 4], ["C6", 5], ["G5", 6], ["E5", 7],
      ["F5", 8], ["A5", 9], ["C6", 10], ["A5", 11], ["D6", 12], ["B5", 13], ["G5", 14], ["D5", 15],
    ].map(([n, s]) => [n, s, 3]),
  },
  glow: {
    beat: 0.5,
    beats: 8,
    voice: "pad",
    notes: [
      ["E5", 0, 2.4], ["C5", 2, 2.4], ["D5", 4, 2.4], ["G4", 6, 2.4],
      ["G5", 0, 2.4], ["E5", 2, 2.4], ["F5", 4, 2.4], ["B4", 6, 2.4],
    ],
  },
  bright: {
    beat: 0.15,
    beats: 16,
    voice: "pluck",
    notes: [
      ["C6", 0], ["G5", 1], ["E5", 2], ["G5", 3], ["C6", 4], ["G5", 5], ["E6", 6], ["D6", 7],
      ["B5", 8], ["G5", 9], ["D5", 10], ["G5", 11], ["B5", 12], ["D6", 13], ["C6", 14], ["G5", 15],
    ].map(([n, s]) => [n, s, 4]),
  },
};

function voiceSample(voice, f, t, len) {
  const w = 2 * Math.PI * f * t;
  if (voice === "pad") {
    // swell in, hold, fade out; soft tone with a little shimmer
    const env = Math.min(1, t / 0.12) * Math.min(1, Math.max(0, (len - t) / 0.35));
    const vib = Math.sin(2 * Math.PI * 5 * t) * 0.004;
    const ww = w * (1 + vib);
    return env * (Math.sin(ww) * 0.7 + Math.sin(2 * ww) * 0.2 + Math.sin(3 * ww) * 0.08);
  }
  // pluck: quick attack, ringing decay, a few overtones (marimba-ish)
  const env = Math.min(1, t / 0.004) * Math.exp(-t * 4.2);
  return env * (Math.sin(w) * 0.75 + Math.sin(4 * w) * 0.12 * Math.exp(-t * 18) + Math.sin(2 * w) * 0.15);
}

const bufferCache = new Map();
function loopBuffer(ctx, key) {
  const id = `${key}@${ctx.sampleRate}`;
  if (bufferCache.has(id)) return bufferCache.get(id);
  const loop = LOOPS[key] || LOOPS[DEFAULT_SOUND];
  const rate = ctx.sampleRate || RATE;
  const total = Math.round(loop.beat * loop.beats * rate);
  const data = new Float32Array(total);
  for (const [name, start, lenBeats] of loop.notes) {
    const f = hz(N[name]);
    const len = lenBeats * loop.beat;
    const s0 = Math.round(start * loop.beat * rate);
    const n = Math.round(len * rate);
    for (let i = 0; i < n; i++) {
      data[(s0 + i) % total] += voiceSample(loop.voice, f, i / rate, len); // wraps: seamless loop
    }
  }
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  const scale = peak ? 0.9 / peak : 1;
  const buf = ctx.createBuffer(1, total, rate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < total; i++) ch[i] = data[i] * scale;
  bufferCache.set(id, buf);
  return buf;
}

// Starts the tone looping; returns stop(). Fades in/out briefly so it never clicks.
export function startRing(ctx, key = DEFAULT_SOUND) {
  if (!ctx) return () => {};
  const src = ctx.createBufferSource();
  src.buffer = loopBuffer(ctx, key);
  src.loop = true;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + 0.05);
  src.connect(g);
  g.connect(ctx.destination);
  src.start(t);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const now = ctx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value || 1, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    try {
      src.stop(now + 0.1);
    } catch {}
  };
}

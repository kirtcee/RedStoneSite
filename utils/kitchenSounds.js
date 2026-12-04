// utils/kitchenSounds.js
//
// New-order sounds for the kitchen screen, made in the browser (Web Audio),
// so there are no sound files to load. Staff pick one with "Sound" in the
// kitchen header; the choice is saved on that tablet only (localStorage).
// Everything runs through a compressor so it's loud without crackling.

export const SOUNDS = [
  { key: "bell", name: "Counter Bell" },
  { key: "dingdong", name: "Ding Dong" },
  { key: "alarm", name: "Alarm Beeps" },
  { key: "rising", name: "Rising Chime" },
];
export const DEFAULT_SOUND = "bell";
const STORE_KEY = "rs_kitchen_sound";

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

// one shared output with a compressor (louder, no clipping)
function output(ctx) {
  if (ctx.__rsOut) return ctx.__rsOut;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 6;
  comp.ratio.value = 8;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  const gain = ctx.createGain();
  gain.gain.value = 1.4;
  comp.connect(gain);
  gain.connect(ctx.destination);
  ctx.__rsOut = comp;
  return comp;
}

// a single tone: wave type, pitch, start, length, peak volume, decay shape
function tone(ctx, { type = "sine", freq, at, len, peak = 0.5, attack = 0.005, out }) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  osc.connect(g);
  g.connect(out);
  osc.start(at);
  osc.stop(at + len + 0.05);
}

// a struck bell: a few inharmonic partials that ring out
function bell(ctx, freq, at, out, len = 1.4, peak = 0.6) {
  [
    [1, 1],
    [2.76, 0.45],
    [5.4, 0.25],
    [8.93, 0.12],
  ].forEach(([ratio, vol]) => tone(ctx, { freq: freq * ratio, at, len: len / ratio ** 0.3, peak: peak * vol, out }));
}

export function playSound(ctx, key = DEFAULT_SOUND) {
  if (!ctx) return;
  const out = output(ctx);
  const t = ctx.currentTime + 0.02;
  switch (key) {
    case "dingdong":
      bell(ctx, 659.3, t, out, 1.1); // E5
      bell(ctx, 523.3, t + 0.45, out, 1.6); // C5
      break;
    case "alarm":
      // 3 quick double-beeps, like an order printer
      for (let i = 0; i < 3; i++) {
        const s = t + i * 0.42;
        tone(ctx, { type: "square", freq: 1760, at: s, len: 0.12, peak: 0.35, out });
        tone(ctx, { type: "square", freq: 1760, at: s + 0.17, len: 0.12, peak: 0.35, out });
      }
      break;
    case "rising":
      [523.3, 659.3, 784, 1046.5].forEach((f, i) =>
        tone(ctx, { type: "triangle", freq: f, at: t + i * 0.13, len: i === 3 ? 0.9 : 0.35, peak: 0.6, out })
      );
      break;
    case "bell":
    default:
      // two strikes of a front-counter bell
      bell(ctx, 1318.5, t, out, 1.3, 0.7);
      bell(ctx, 1318.5, t + 0.28, out, 1.6, 0.7);
      break;
  }
}

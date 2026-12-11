// utils/kitchenSounds.js
//
// New-order sound for the kitchen screen: public/sounds/new-order.mp3,
// played on a loop (with a short even pause, GAP_S) while any order is waiting to be accepted
// (stops on Accept). Played through Web Audio rather than an <audio> tag
// because <audio loop> leaves a small gap each time it repeats.
// To change the sound, replace that file (and bump SOUND_VERSION).

const SOUND_VERSION = 2; // bump when the file changes, so tablets fetch the new one
const SOUND_URL = `/sounds/new-order.mp3?v=${SOUND_VERSION}`;

// Quiet pause after each chime before it plays again (seconds). Bigger =
// chimes further apart.
const GAP_S = 0.8;

// The file starts with a split second of silence (normal for MP3s), which
// would be an uneven gap every time it loops, so quiet ends are cut off and
// then exactly GAP_S of silence is added after the chime.
function trimSilence(ctx, buf, threshold = 0.003) {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const loud = (i) => chans.some((d) => Math.abs(d[i]) > threshold);
  let start = 0;
  let end = buf.length - 1;
  while (start < end && !loud(start)) start++;
  while (end > start && !loud(end)) end--;
  if (end - start + 1 < buf.sampleRate * 0.3) {
    start = 0; // nearly all quiet: use the file as it is
    end = buf.length - 1;
  }
  const length = end - start + 1;
  const out = ctx.createBuffer(buf.numberOfChannels, length + Math.round(GAP_S * buf.sampleRate), buf.sampleRate);
  chans.forEach((d, c) => out.getChannelData(c).set(d.subarray(start, end + 1))); // the rest stays silent
  return out;
}

let loading = null;
// fetch + decode once; later calls reuse it
export function loadRing(ctx) {
  if (!ctx) return Promise.resolve(null);
  if (!loading) {
    loading = fetch(SOUND_URL)
      .then((r) => r.arrayBuffer())
      .then((data) => new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail)))
      .then((buf) => trimSilence(ctx, buf))
      .catch((err) => {
        console.error("Couldn't load the new-order sound:", err);
        loading = null; // try again next time
        return null;
      });
  }
  return loading;
}

// Starts the sound looping; returns stop(). Short fades so it never clicks.
export function startRing(ctx) {
  if (!ctx) return () => {};
  let stopped = false;
  let stopNow = () => {};
  loadRing(ctx).then((buffer) => {
    if (!buffer || stopped) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.05);
    src.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    stopNow = () => {
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(1, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      try {
        src.stop(now + 0.1);
      } catch {}
    };
  });
  return () => {
    stopped = true;
    stopNow();
  };
}

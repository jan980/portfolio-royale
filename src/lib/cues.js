// Original, non-musical broadcast effects. The preview renderer uses the same samples.
export const sampleRate = 44100;
export function cueFor(f, rival) {
  if (f.phase === "reveal") return rival ? "duel" : "impact";
  if (f.phase === "board" || f.phase === "lot" || f.phase === "countdown")
    return "click";
  if (f.phase === "award" || f.phase === "final") return "bell";
  if (f.phase === "clock") return "tap";
  if (f.phase === "in") return "sweep";
  return "slam";
}

export function samples(type) {
  const result = new Float32Array(sampleRate * 1.25);
  let seed = 153;
  function hit(at, level, duration, freq, drop, noise) {
    let phase = 0,
      low = 0;
    for (
      let i = 0;
      i < Math.min(duration * sampleRate, result.length - at * sampleRate);
      i++
    ) {
      const t = i / sampleRate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      low += 0.35 * (white - low);
      phase += ((2 * Math.PI) / sampleRate) * (freq + drop * Math.exp(-32 * t));
      const envelope = Math.min(1, t * 900) * Math.exp((-6 * t) / duration);
      result[Math.round(at * sampleRate) + i] +=
        level * envelope * ((1 - noise) * Math.sin(phase) + noise * low);
    }
  }
  function sweep(at, length) {
    let low = 0;
    for (let i = 0; i < sampleRate * length; i++) {
      const x = i / (sampleRate * length);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      low += (0.02 + 0.48 * x) * (seed / 2147483648 - 1 - low);
      result[Math.round(at * sampleRate) + i] +=
        0.31 * low * Math.sin(Math.PI * x) ** 2;
    }
  }
  if (type === "click" || type === "tap")
    hit(0, 0.27, 0.11, type === "click" ? 680 : 190, 450, 0.58);
  if (type === "sweep") sweep(0, 0.46);
  if (["slam", "impact", "duel"].includes(type)) {
    hit(0, 0.54, 0.67, 73, 137, 0.16);
    hit(0.008, 0.33, 0.31, 185, 450, 0.7);
    sweep(0, 0.3);
    if (type === "duel") {
      hit(0.18, 0.37, 0.45, 115, 480, 0.3);
      hit(0.185, 0.2, 0.6, 1530, 6, 0.47);
    }
    if (type === "slam") {
      sweep(0.08, 0.75);
      hit(0.4, 0.42, 0.8, 64, 140, 0.19);
    }
  }
  if (type === "bell") {
    hit(0, 0.28, 0.18, 202, 450, 0.65);
    for (const f of [884, 1481, 2197, 3530])
      hit(0.018, 0.119, 1050 / f, f, 5, 0.02);
  }
  return result;
}
let context;
const sounds = new Map();
export function enableSound() {
  try {
    context ??= new AudioContext();
    return context
      .resume()
      .then(() => context.state === "running")
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}
export function playCue(type) {
  if (context?.state !== "running") return;
  if (!sounds.has(type)) {
    const data = samples(type);
    const buf = context.createBuffer(1, data.length, sampleRate);
    buf.copyToChannel(data, 0);
    sounds.set(type, buf);
  }
  const player = context.createBufferSource();
  player.buffer = sounds.get(type);
  player.connect(context.destination);
  player.start();
}

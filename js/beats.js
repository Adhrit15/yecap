// Find the tempo and the first beat of a decoded song (simple onset + autocorrelation, runs in a few ms).
const cache = new WeakMap();

export function analyzeBeats(buf) {
  if (cache.has(buf)) return cache.get(buf);
  const res = compute(buf);
  cache.set(buf, res);
  return res;
}

function compute(buf) {
  const sr = buf.sampleRate, x = buf.getChannelData(0);
  const hop = Math.round(sr * 0.01), n = Math.floor(x.length / hop);   // 10 ms frames
  if (n < 400) return { bpm: 120, period: 0.5, first: 0, confidence: 0 };
  // energy envelope: bass-heavy (kicks) mixed with full-band
  let lp = 0; const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, sl = 0;
    for (let j = 0; j < hop; j++) { const v = x[i * hop + j]; lp += 0.08 * (v - lp); s += v * v; sl += lp * lp; }
    env[i] = Math.sqrt(sl / hop) * 0.6 + Math.sqrt(s / hop) * 0.4;
  }
  // onset strength = rises in log energy, minus a local average
  const on = new Float32Array(n);
  for (let i = 1; i < n; i++) on[i] = Math.max(0, Math.log(env[i] + 1e-4) - Math.log(env[i - 1] + 1e-4));
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let a = 0, c = 0; for (let j = Math.max(0, i - 30); j < Math.min(n, i + 30); j++) { a += on[j]; c++; }
    sm[i] = Math.max(0, on[i] - a / c);
  }
  // autocorrelation over 70–180 bpm, with a gentle preference for 90–140
  const ac = lag => { let s = 0; for (let i = 0; i + lag < n; i++) s += sm[i] * sm[i + lag]; return s / (n - lag); };
  const lags = [], vals = [];
  for (let lag = 33; lag <= 86; lag++) {
    const bpm = 6000 / lag;
    const prior = Math.exp(-Math.pow(Math.log2(bpm / 118), 2) / (2 * 0.38 * 0.38));
    // a real pulse repeats at 2x and 4x the period too, so reward those (separates 122 from 81 bpm)
    const comb = ac(lag) + 0.6 * ac(lag * 2) + 0.35 * ac(lag * 4) + 0.2 * ac(lag * 3);
    lags.push(lag); vals.push(comb * (0.6 + 0.4 * prior));
  }
  // shortlist tempo candidates, then keep the one whose grid lands on the strongest hits at EVERY beat
  const cands = [];
  for (let i = 0; i < vals.length; i++) {
    const l = vals[i - 1] ?? -1, r = vals[i + 1] ?? -1;
    if (vals[i] >= l && vals[i] >= r) cands.push(i);
  }
  cands.sort((p, q) => vals[q] - vals[p]);
  const phaseOf = period => {
    let bp = 0, bs = -1, nb = 1;
    for (let ph = 0; ph < period; ph += 0.01) {
      let s = 0, k = 0;
      for (let t = ph; t < n * 0.01 - 0.05; t += period, k++) { const f = Math.round(t * 100); s += sm[f] + 0.5 * (sm[f - 1] || 0) + 0.5 * (sm[f + 1] || 0); }
      const m = s / Math.max(1, k);
      if (m > bs) { bs = m; bp = ph; nb = k; }
    }
    return { ph: bp, mean: bs, nb };
  };
  let best = null;
  for (const ci of cands.slice(0, 6)) {
    let lag = lags[ci];
    if (ci > 0 && ci < vals.length - 1) {
      const a = vals[ci - 1], b = vals[ci], c = vals[ci + 1], d = a - 2 * b + c;
      if (d) lag += 0.5 * (a - c) / d;
    }
    const period = lag * 0.01, bpm = 60 / period;
    const prior = Math.exp(-Math.pow(Math.log2(bpm / 112), 2) / (2 * 0.5 * 0.5));
    const ph = phaseOf(period);
    const score = ph.mean * (0.8 + 0.2 * prior);
    if (!best || score > best.score) best = { score, period, bpm, first: ph.ph, vi: ci };
  }
  const period = best.period, bpm = best.bpm, bestPh = best.first, bi = best.vi;
  const conf = vals[bi] / (vals.reduce((a, b) => a + b, 0) / vals.length + 1e-9);
  return { bpm, period, first: bestPh, confidence: conf };
}

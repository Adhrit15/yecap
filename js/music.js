// Original cute reel music, synthesized live with WebAudio (no copyright worries, works offline).
// Or play a song the user uploads.
import { rng } from './util.js';

const hz = m => 440 * Math.pow(2, (m - 69) / 12);

// chords are semitone offsets from middle C (60)
const C = [0, 4, 7], Am = [-3, 0, 4], F = [-7, -3, 0], G = [-5, -1, 2], Dm = [-10, -7, -3], Em = [-8, -5, -1];
const Fmaj7 = [-7, -3, 0, 4], Cmaj7 = [0, 4, 7, 11], Am7 = [-3, 0, 4, 7], G6 = [-5, -1, 2, 4];

export const TRACKS = [
  { id: 'pastel', name: 'pastel pop', emoji: '🍓', bpm: 122, key: 0, prog: [C, Am, F, G], lead: 'triangle', density: 0.7, drums: 'pop', bass: true, swing: 0 },
  { id: 'cloud', name: 'sleepy cloud', emoji: '☁️', bpm: 78, key: 0, prog: [Fmaj7, Cmaj7, Am7, G6], lead: 'sine', density: 0.4, drums: 'lofi', bass: true, swing: 0.12 },
  { id: 'candy', name: 'candy hop', emoji: '🍭', bpm: 138, key: 2, prog: [C, G, Am, Em, F, C, Dm, G], lead: 'square', density: 0.8, drums: 'hop', bass: true, swing: 0 },
  { id: 'musicbox', name: 'music box', emoji: '🧸', bpm: 96, key: -2, prog: [C, F, Am, G], lead: 'sine', density: 0.55, drums: null, bass: false, swing: 0 },
];

let noiseBuf = null;
function noise(ctx) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function env(g, t, vol, dur, attack = 0.006) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function pluck(ctx, out, t, freq, dur, vol, type) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  env(g, t, vol, dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  // little bell sparkle on top
  const o2 = ctx.createOscillator(), g2 = ctx.createGain();
  o2.type = 'sine'; o2.frequency.value = freq * 3;
  env(g2, t, vol * 0.18, dur * 0.4);
  o2.connect(g2); g2.connect(out); o2.start(t); o2.stop(t + dur * 0.4 + 0.05);
}

function pad(ctx, out, t, freq, dur, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
  o.type = 'triangle'; o.frequency.value = freq; lp.type = 'lowpass'; lp.frequency.value = 1400;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.25);
  g.gain.linearRampToValueAtTime(vol * 0.6, t + dur * 0.7);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}

function bass(ctx, out, t, freq, dur, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
  env(g, t, vol, dur, 0.01);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}

function kick(ctx, out, t, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  env(g, t, vol, 0.22, 0.003);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.3);
}

function hat(ctx, out, t, vol, open = false) {
  const s = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter();
  s.buffer = noise(ctx); hp.type = 'highpass'; hp.frequency.value = 7500;
  env(g, t, vol, open ? 0.12 : 0.045, 0.002);
  s.connect(hp); hp.connect(g); g.connect(out); s.start(t); s.stop(t + 0.2);
}

function clap(ctx, out, t, vol) {
  const s = ctx.createBufferSource(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
  s.buffer = noise(ctx); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
  env(g, t, vol, 0.14, 0.003);
  s.connect(bp); bp.connect(g); g.connect(out); s.start(t); s.stop(t + 0.2);
}

function schedule(ctx, out, tr, t0, dur, offset) {
  const R = rng(tr.bpm * 7 + tr.key + 3);
  const step = 60 / tr.bpm / 4;                 // one 16th note
  const total = Math.ceil((offset + dur) / step);
  const i0 = Math.floor(offset / step);
  const pent = [0, 2, 4, 7, 9];
  const mix = ctx.createGain(); mix.gain.value = 0.85; mix.connect(out);
  let lastMel = 4;

  for (let i = 0; i < total; i++) {
    const r1 = R(), r2 = R(), r3 = R();          // always draw so the tune is the same from any offset
    if (i < i0) continue;
    const swing = (i % 2) ? tr.swing * step : 0;
    const t = t0 + (i - i0) * step + swing;
    const bar = Math.floor(i / 16), s = i % 16;
    const chord = tr.prog[bar % tr.prog.length];
    const key = tr.key;

    if (s === 0) {
      chord.forEach(n => pad(ctx, mix, t, hz(60 + key + n), step * 16 * 0.97, 0.05));
    }
    if (tr.bass && (s === 0 || s === 6 || s === 10)) {
      bass(ctx, mix, t, hz(48 + key + chord[0]), step * (s === 0 ? 5 : 3), 0.36);
    }
    // melody on 8th notes
    if (s % 2 === 0 && r1 < tr.density) {
      let n;
      if (s % 4 === 0 && r2 < 0.6) n = chord[Math.floor(r3 * chord.length)] + 12;       // chord tone on strong beat
      else {
        lastMel = Math.max(0, Math.min(pent.length * 2 - 1, lastMel + Math.round((r2 - 0.5) * 4)));
        const o = Math.floor(lastMel / pent.length) * 12;
        n = pent[lastMel % pent.length] + o;
      }
      pluck(ctx, mix, t, hz(72 + key + n), step * (tr.id === 'musicbox' ? 6 : 3.2), 0.16, tr.lead === 'square' ? 'triangle' : tr.lead);
    }
    // little echo arpeggio for music box
    if (tr.id === 'musicbox' && s % 4 === 1) {
      pluck(ctx, mix, t, hz(84 + key + chord[(s >> 2) % chord.length]), step * 4, 0.07, 'sine');
    }

    if (tr.drums) {
      if (tr.drums === 'pop') {
        if (s === 0 || s === 8 || (s === 10 && bar % 2)) kick(ctx, mix, t, 0.5);
        if (s === 4 || s === 12) clap(ctx, mix, t, 0.16);
        if (s % 2 === 0) hat(ctx, mix, t, s % 4 === 2 ? 0.1 : 0.05, s === 14);
      } else if (tr.drums === 'lofi') {
        if (s === 0 || s === 10) kick(ctx, mix, t, 0.45);
        if (s === 8) clap(ctx, mix, t, 0.13);
        if (s % 4 === 2) hat(ctx, mix, t, 0.045);
      } else if (tr.drums === 'hop') {
        if (s % 4 === 0) kick(ctx, mix, t, 0.5);
        if (s === 4 || s === 12) clap(ctx, mix, t, 0.18);
        hat(ctx, mix, t, s % 2 ? 0.035 : 0.07);
      }
    }
  }
}

// sel: {type:'synth', id} | {type:'custom', buffer} | {type:'none'}
export function startMusic(ctx, out, sel, { offset = 0, dur = 30 } = {}) {
  if (!sel || sel.type === 'none') return { stop() {} };
  const master = ctx.createGain();
  const now = ctx.currentTime + 0.08;
  master.gain.setValueAtTime(0, now);
  master.gain.linearRampToValueAtTime(0.7, now + (offset > 0 ? 0.12 : 0.6));
  master.gain.setValueAtTime(0.7, now + Math.max(0.7, dur - 1.8));
  master.gain.linearRampToValueAtTime(0, now + dur);
  master.connect(out);
  const srcs = [];
  if (sel.type === 'custom') {
    // songs (esp. 30s previews) may be shorter than the reel: chain copies with a crossfade
    const b = sel.buffer, L = b.duration;
    let t = now, bo = offset % L, first = true;
    while (t < now + dur + 0.05) {
      const rem = L - bo, xf = Math.min(1.5, rem / 3);
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = b; s.connect(g); g.connect(master);
      g.gain.setValueAtTime(first ? 1 : 0, t);
      if (!first) g.gain.linearRampToValueAtTime(1, t + xf);
      g.gain.setValueAtTime(1, t + rem - xf); g.gain.linearRampToValueAtTime(0, t + rem);
      s.start(t, bo); s.stop(t + rem + 0.05); srcs.push(s);
      t += rem - xf; bo = 0; first = false;
    }
  } else if (sel.type === 'score') {
    // beat-aligned cues (one song, or a different song per chapter), each loops on its own beat grid
    const end = offset + dur, XF = 1.2, FADE = 0.6;
    sel.cues.forEach((c, ci) => {
      const last = ci === sel.cues.length - 1;
      const a = Math.max(c.t0, offset), b = last ? end : Math.min(c.t1 + FADE, end);
      if (b <= a + 0.05) return;
      const L = c.buffer.duration, per = c.period;
      // copies of the song, each starting on a beat of the grid, crossfaded
      let T = c.t0; const copies = [];
      while (T < b) {
        const k = Math.max(1, Math.floor((L - XF - 0.05 - c.bo) / per));
        copies.push({ T, len: k * per + XF }); T += k * per;
        if (copies.length > 80) break;
      }
      copies.forEach((cp, i) => {
        const s0 = Math.max(cp.T, a), e0 = Math.min(cp.T + cp.len, b);
        if (e0 <= s0 + 0.02) return;
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = c.buffer; s.connect(g); g.connect(master);
        const at = now + (s0 - offset), until = now + (e0 - offset);
        const inLen = (i === 0 && ci > 0 && s0 === cp.T) ? FADE : (i > 0 && s0 === cp.T) ? XF : 0.04;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + inLen);
        const outLen = (e0 === b) ? (last ? 0.05 : FADE) : XF;
        g.gain.setValueAtTime(1, Math.max(at + inLen, until - outLen)); g.gain.linearRampToValueAtTime(0, until);
        s.start(at, c.bo + (s0 - cp.T)); s.stop(until + 0.05); srcs.push(s);
      });
    });
  } else {
    const tr = TRACKS.find(t => t.id === sel.id) || TRACKS[0];
    schedule(ctx, master, tr, now, dur, offset);
  }
  return {
    stop() {
      const n = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(n);
        master.gain.setValueAtTime(master.gain.value, n);
        master.gain.linearRampToValueAtTime(0, n + 0.15);
      } catch { /* ignore */ }
      setTimeout(() => { srcs.forEach(s => { try { s.stop(); } catch { /* already stopped */ } }); try { master.disconnect(); } catch { /* ignore */ } }, 300);
    }
  };
}

export async function decodeCustom(ctx, file) {
  const buf = await file.arrayBuffer();
  return await ctx.decodeAudioData(buf);
}

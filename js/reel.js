// The reel: a timeline of cards + photos, drawn onto a 9:16 canvas in three cute themes.
import { MONTHS, MONTH_EMOJI, FONT, EMO, f, clamp, lerp, easeIn, easeOutCubic, easeOutBack, easeOutElastic,
  rng, rrect, drawCover, wrapText, fitFont, sparkle, fmtDay } from './util.js';

const CAPS = ['core memory unlocked', 'main character moment', 'soft launch 🤍', 'besties forever', 'no thoughts just vibes',
  'this was so fun', 'golden hour hit different', 'tiny joys', 'chaotic but cute', 'a little treat', 'happy place',
  'we ate. period.', 'my favorite humans', 'blurry but iconic', 'serotonin ✨', 'remember this day?', 'cozy era', 'pure magic'];
export const captionFor = (ph, auto) => ph.caption || (auto ? CAPS[(ph.id * 7) % CAPS.length] : '');

const cueOf = (o, s) => (o.cues ? o.cues[Math.min(s.ci || 0, o.cues.length - 1)] : o.beat);

// Lay segments out in time. With a beat grid every cut lands on a beat.
function layout(segs, o) {
  let t = 0, grid = null, lastCue = null;
  segs.forEach(s => {
    const cue = cueOf(o, s);
    if (cue && cue !== lastCue) { grid = { t0: t, period: cue.period }; lastCue = cue; }
    let end = t + s.dur;
    if (grid && !o.noSnap) {
      const k = Math.round((end - grid.t0) / grid.period);
      const minK = Math.floor((t + 0.25 - grid.t0) / grid.period) + 1;
      end = grid.t0 + Math.max(k, minK) * grid.period;
    }
    s.start = t; s.dur = end - t; t = end;
  });
  return t;
}

// every beat time of the reel (for the little beat "pulse") + where each song cue starts/ends
function beatInfo(segs, total, o) {
  const spans = []; let lastCue = null;
  segs.forEach(s => { const cue = cueOf(o, s); if (cue && cue !== lastCue) { spans.push({ cue, t0: s.start }); lastCue = cue; } });
  const beats = [];
  spans.forEach((sp, i) => {
    const t1 = i < spans.length - 1 ? spans[i + 1].t0 : total;
    sp.t1 = t1;
    for (let t = sp.t0; t < t1; t += sp.cue.period) beats.push(t);
  });
  return { beats, spans: spans.map(sp => ({ t0: sp.t0, t1: sp.t1, cue: sp.cue })) };
}

function buildPlain(photos, o) {
  const per = lerp(2.5, 0.9, o.pace);
  // keep the reel under ~50s including title cards: thin the photos out evenly until it fits
  const cost = list => {
    const months = new Set(list.map(p => p.date.getFullYear() * 12 + p.date.getMonth())).size;
    return 5 + list.length * per + (o.monthCards ? months * 1.1 : 0);
  };
  let list = photos, n = photos.length;
  while (n > 6 && cost(list) > 48) { n--; list = Array.from({ length: n }, (_, i) => photos[Math.round(i * (photos.length - 1) / (n - 1))]); }
  const segs = [{ type: 'intro', dur: 2.4 }];
  let prev = -1;
  list.forEach((ph, i) => {
    const key = ph.date.getFullYear() * 12 + ph.date.getMonth();
    const first = key !== prev;
    if (first && o.monthCards) {
      segs.push({ type: 'month', dur: 1.1, month: ph.date.getMonth(), count: photos.filter(p => p.date.getFullYear() * 12 + p.date.getMonth() === key).length });
    }
    segs.push({ type: 'photo', dur: per, ph, i, monthStart: first && !o.monthCards });
    prev = key;
  });
  segs.push({ type: 'outro', dur: 2.6 });
  return { segs, used: list.length };
}

// A story: cold-open teaser of the best shots -> title -> chapters (each with its own pace and mood) -> callback to the first photo -> outro
function buildStory(photos, o) {
  const per = lerp(2.4, 0.85, o.pace);
  const inSet = new Set(photos);
  const chs = o.chapters.map(c => ({ c, list: c.photos.filter(p => inSet.has(p)) })).filter(x => x.list.length);
  const photoDur = (ch, k, n) => {
    let f = ch.c.mood === 'calm' ? 1.25 : ch.c.mood === 'energetic' ? 0.72 : 1;
    if (k === 0) f *= 1.15;
    if (k === n - 1 && n > 2) f *= 1.25; else if (ch.c.mood === 'energetic') f *= 1 - 0.3 * (k / Math.max(1, n - 1));
    return per * f;
  };
  const nTeaser = Math.min(4, Math.max(2, Math.floor(photos.length / 4)));
  const estimate = () => {
    let t = nTeaser * 0.5 + 2.4 + 2.2 + 2.6;
    chs.forEach(ch => { t += 1.3; ch.list.forEach((p, k) => { t += photoDur(ch, k, ch.list.length); }); });
    return t * 1.06;
  };
  while (estimate() > 58) {
    let bi = -1; chs.forEach((ch, i) => { if (ch.list.length > 2 && (bi < 0 || ch.list.length > chs[bi].list.length)) bi = i; });
    if (bi < 0) break;
    const ch = chs[bi], cand = ch.list.filter(p => p !== ch.c.hero);
    const worst = cand.reduce((a, b) => (b.score < a.score ? b : a));
    ch.list = ch.list.filter(p => p !== worst);
  }
  const lastCi = chs.length ? chs[chs.length - 1].c.index : 0;
  const segs = [];
  [...photos].sort((a, b) => b.score - a.score).slice(0, nTeaser).forEach(p => segs.push({ type: 'photo', teaser: true, ph: p, dur: 0.45, ov: 0.16, ci: 0 }));
  segs.push({ type: 'intro', dur: 2.4, ci: 0 });
  let num = 0, count = 0;
  chs.forEach(ch => {
    segs.push({ type: 'chapter', dur: 1.3, ch: ch.c, num: ++num, ci: ch.c.index });
    ch.list.forEach((p, k) => { segs.push({ type: 'photo', ph: p, i: count++, dur: photoDur(ch, k, ch.list.length), ci: ch.c.index }); });
  });
  const first = chs.length ? chs[0].list[0] : photos[0];
  segs.push({ type: 'photo', callback: true, ph: first, i: count, caption: 'where it all started 🌱', dur: 2.2, ci: lastCi });
  segs.push({ type: 'outro', dur: 2.6, ci: lastCi });
  return { segs, used: count };
}

export function buildTimeline(photos, o) {
  const { segs, used } = (o.story && o.chapters && o.chapters.length) ? buildStory(photos, o) : buildPlain(photos, o);
  const total = layout(segs, o);
  const { beats, spans } = beatInfo(segs, total, o);
  return { segs, total, used, of: photos.length, opts: o, beats, spans, story: !!(o.story && o.chapters && o.chapters.length), meta: { name: o.name || '', year: o.year } };
}

function segIndex(tl, t) {
  const s = tl.segs;
  for (let i = s.length - 1; i >= 0; i--) if (t >= s[i].start) return i;
  return 0;
}

const OV = 0.42; // overlap while a card slides out and the next slides in

function beatPulse(tl, t) {
  const b = tl.beats; if (!b || !b.length || t < b[0]) return 0;
  let lo = 0, hi = b.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1; }
  return Math.pow(Math.max(0, 1 - (t - b[lo]) / 0.2), 2);
}

export function renderFrame(c, tl, t, themeId) {
  const g = c.getContext('2d');
  const th = THEMES[themeId] || THEMES.scrapbook;
  g.save();
  g.setTransform(c.width / 1080, 0, 0, c.height / 1920, 0, 0);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  th.bg(g, t);
  const i = segIndex(tl, t), seg = tl.segs[i], local = t - seg.start, prev = tl.segs[i - 1];
  const ov = Math.min(seg.ov ?? OV, seg.dur * 0.9), pulse = beatPulse(tl, t);
  if (prev && local < ov) drawSeg(th, g, prev, 1, local / ov, 1, t, tl, pulse);
  drawSeg(th, g, seg, clamp(local / ov, 0, 1), 0, clamp(local / seg.dur, 0, 1), t, tl, pulse);
  g.restore();
}

function drawSeg(th, g, seg, enter, exit, lp, t, tl, pulse = 0) {
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (pulse) { const k = 1 + 0.022 * pulse; g.translate(540, 960); g.scale(k, k); g.translate(-540, -960); }
  if (seg.type === 'photo') th.photo(g, seg, enter, exit, lp, t, tl);
  else th.card(g, seg, enter, exit, t, tl);
  g.restore();
}

const capOf = (seg, tl) => seg.caption ?? (seg.teaser ? '' : captionFor(seg.ph, tl.opts.auto));

function cardText(seg, tl) {
  const { name, year } = tl.meta;
  if (seg.type === 'intro') return { emoji: '🎀', title: `my ${year}`, sub: name ? `by ${name}` : 'a cute little recap', big: true };
  if (seg.type === 'chapter') return { emoji: seg.ch.emoji, title: seg.ch.title, sub: `chapter ${seg.num} · ${seg.ch.sub}` };
  if (seg.type === 'month') return { emoji: MONTH_EMOJI[seg.month], title: MONTHS[seg.month], sub: `${seg.count} ${seg.count === 1 ? 'photo' : 'photos'}` };
  return { emoji: '💌', title: `see you in ${year + 1}`, sub: 'thank u for the memories', big: true };
}

// shared pop-in sticker card, tinted per theme
function drawCard(g, seg, enter, exit, t, tl, pal) {
  const info = cardText(seg, tl);
  const s = easeOutBack(enter) * (1 - easeIn(exit) * 0.4);
  const h = info.big ? 860 : 700, w = 860;
  g.save();
  g.globalAlpha = 1 - exit;
  g.translate(540, 900);
  g.rotate(Math.sin(t * 2) * 0.012 + (1 - enter) * -0.25 + exit * 0.2);
  g.scale(Math.max(s, 0.001), Math.max(s, 0.001));
  g.fillStyle = pal.shadow; rrect(g, -w / 2 + 18, -h / 2 + 18, w, h, 64); g.fill();
  g.fillStyle = pal.card; rrect(g, -w / 2, -h / 2, w, h, 64); g.fill();
  g.lineWidth = 10; g.strokeStyle = pal.ink; g.stroke();
  const bob = Math.sin(t * 4) * 12;
  g.font = f(400, 230, FONT.ui); g.fillStyle = '#000';
  g.fillText(info.emoji, 0, -h / 2 + 190 + bob);
  g.fillStyle = pal.ink;
  fitFont(g, info.title, w - 120, info.big ? 150 : 140, f(400, '{s}', FONT.disp));
  g.fillText(info.title, 0, 40);
  g.fillStyle = pal.soft; g.font = f(500, 58, FONT.ui);
  g.fillText(info.sub, 0, h / 2 - 150);
  g.restore();
}

function monthChip(g, seg, enter, exit, pal) {
  if (!seg.monthStart) return;
  const a = clamp(enter, 0, 1) * (1 - exit);
  g.save(); g.globalAlpha = a; g.translate(540, 200 - (1 - easeOutCubic(enter)) * 80);
  const m = seg.ph.date.getMonth(), txt = `${MONTH_EMOJI[m]} ${MONTHS[m]}`;
  g.font = f(600, 60, FONT.ui);
  const w = g.measureText(txt).width + 80;
  rrect(g, -w / 2, -52, w, 104, 52); g.fillStyle = pal.chip; g.fill();
  g.lineWidth = 7; g.strokeStyle = pal.ink; g.stroke();
  g.fillStyle = pal.ink; g.fillText(txt, 0, 4);
  g.restore();
}

function caption(g, text, maxW, size, y, color, stroke, x = 0) {
  if (!text) return;
  g.font = f(700, size, FONT.hand);
  const lines = wrapText(g, text, maxW).slice(0, 2);
  const lh = size * 1.0;
  lines.forEach((ln, i) => {
    const yy = y + (i - (lines.length - 1) / 2) * lh;
    if (stroke) { g.lineWidth = size * 0.16; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(ln, x, yy); }
    g.fillStyle = color; g.fillText(ln, x, yy);
  });
}

// ---------------------------------------------------------------- scrapbook
const dotTile = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const d = c.getContext('2d'); d.fillStyle = 'rgba(255,255,255,.8)';
  d.beginPath(); d.arc(16, 16, 6, 0, 7); d.fill(); d.beginPath(); d.arc(48, 48, 6, 0, 7); d.fill();
  return c;
})();
const FLOAT = ['💖', '✨', '🌸', '⭐', '🎀', '🍓', '🦋', '🧸', '🍒'];

const scrapbook = {
  pal: { card: '#ffffff', ink: '#5a3550', soft: '#b0678f', shadow: '#ff9ec7', chip: '#fff0f7' },
  bg(g, t) {
    g.fillStyle = '#ffd9ea'; g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = g.createPattern(dotTile, 'repeat'); g.fillRect(0, 0, 1080, 1920);
    g.save(); g.globalAlpha = 0.6;
    for (let i = 0; i < 10; i++) {
      const y = 2020 - ((t * (40 + i * 6) + i * 240) % 2140);
      const x = ((i * 197) % 960) + 60 + Math.sin(t * 1.3 + i) * 34;
      g.font = f(400, 56 + (i % 3) * 20, FONT.ui);
      g.fillText(FLOAT[i % FLOAT.length], x, y);
    }
    g.restore();
  },
  photo(g, seg, enter, exit, lp, t, tl) {
    const ph = seg.ph, R = rng(ph.id * 31 + 7);
    const tilt = (R() * 8 - 4) * Math.PI / 180;
    const land = ph.w / ph.h > 1.25;
    const pw = 800, phH = land ? 590 : 960, fw = pw + 80, fh = 40 + phH + 200;
    const xo = (1 - easeOutBack(clamp(enter, 0, 1))) * 1400 - easeIn(exit) * 1500;
    const cx = 540 + xo, cy = 960 + Math.sin(t * 1.6 + ph.id) * 8;
    const rot = tilt + (1 - easeOutCubic(enter)) * 0.35 - exit * 0.5;
    g.save(); g.translate(cx, cy); g.rotate(rot);
    g.shadowColor = 'rgba(120,60,100,.3)'; g.shadowBlur = 44; g.shadowOffsetY = 26;
    g.fillStyle = '#fff'; rrect(g, -fw / 2, -fh / 2, fw, fh, 30); g.fill(); g.shadowColor = 'transparent';
    drawCover(g, ph.canvas, -pw / 2, -fh / 2 + 40, pw, phH, { zoom: 1 + 0.09 * lp, r: 16 });
    g.fillStyle = '#c27ba0'; g.font = f(600, 38, FONT.ui); g.textAlign = 'left';
    g.fillText(fmtDay(ph.date), -pw / 2 + 6, fh / 2 - 150);
    g.textAlign = 'center';
    caption(g, capOf(seg, tl), pw - 40, 76, fh / 2 - 85, '#5a3550');
    g.save(); g.rotate(-0.06); g.fillStyle = 'rgba(255,150,195,.88)'; g.fillRect(-130, -fh / 2 - 34, 260, 70); g.restore();
    const pop = easeOutBack(clamp((enter - 0.45) / 0.55, 0, 1));
    const em = ['💖', '🌸', '⭐', '🎀', '🍓', '✨', '🦋'];
    [[fw / 2 - 30, -fh / 2 + 40, 0], [-fw / 2 + 30, fh / 2 - 70, 1]].forEach(([x, y, k]) => {
      g.save(); g.translate(x, y); g.rotate(Math.sin(t * 3 + k) * 0.2);
      const sc = pop * (1 + 0.1 * Math.sin(t * 5 + k)); g.scale(sc, sc);
      g.font = f(400, 130, FONT.ui); g.fillText(em[(ph.id + k * 3) % em.length], 0, 0); g.restore();
    });
    g.restore();
    monthChip(g, seg, enter, exit, this.pal);
  },
  card(g, seg, enter, exit, t, tl) { drawCard(g, seg, enter, exit, t, tl, this.pal); },
};

// ---------------------------------------------------------------- film
let grain = null;
function grainTile() {
  if (grain) return grain;
  grain = document.createElement('canvas'); grain.width = grain.height = 220;
  const d = grain.getContext('2d'), im = d.createImageData(220, 220);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 40; }
  d.putImageData(im, 0, 0);
  return grain;
}

const film = {
  pal: { card: '#fff6e6', ink: '#3a2a28', soft: '#9b7a5e', shadow: '#e0a86c', chip: '#fff3dc' },
  bg(g, t) {
    g.fillStyle = '#f6e9d3'; g.fillRect(0, 0, 1080, 1920);
    const v = g.createRadialGradient(540, 960, 400, 540, 960, 1300);
    v.addColorStop(0, 'rgba(255,230,190,0)'); v.addColorStop(1, 'rgba(190,120,80,.28)');
    g.fillStyle = v; g.fillRect(0, 0, 1080, 1920);
    g.save(); g.globalAlpha = 0.5;
    const k = Math.floor(t * 12), R = rng(k + 1);
    g.translate(-R() * 220, -R() * 220);
    g.fillStyle = g.createPattern(grainTile(), 'repeat'); g.fillRect(0, 0, 1500, 2300);
    g.restore();
  },
  photo(g, seg, enter, exit, lp, t, tl) {
    const ph = seg.ph;
    const yo = (1 - easeOutCubic(clamp(enter, 0, 1))) * 1900 - easeIn(exit) * 1900;
    g.save(); g.translate(0, yo);
    const x = 70, y = 190, w = 940, h = 1540;
    g.shadowColor = 'rgba(60,30,20,.35)'; g.shadowBlur = 40; g.shadowOffsetY = 24;
    g.fillStyle = '#2b211f'; rrect(g, x, y, w, h, 28); g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = '#f6e9d3';
    const off = (t * 140) % 100;
    for (let yy = y - 100 + off; yy < y + h; yy += 100) {
      if (yy < y + 14 || yy > y + h - 66) continue;
      rrect(g, x + 36, yy, 36, 54, 10); g.fill();
      rrect(g, x + w - 72, yy, 36, 54, 10); g.fill();
    }
    const px = 170, py = 250, pw = 740, phh = 1130;
    drawCover(g, ph.canvas, px, py, pw, phh, { zoom: 1.02 + 0.08 * lp, px: lp * 0.2 - 0.1, r: 10 });
    g.save(); rrect(g, px, py, pw, phh, 10); g.clip();
    g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(255,208,160,.38)'; g.fillRect(px, py, pw, phh);
    g.globalCompositeOperation = 'source-over';
    const lg = g.createLinearGradient(px, py, px + pw, py + phh);
    lg.addColorStop(0, `rgba(255,140,60,${0.22 * (1 - lp)})`); lg.addColorStop(0.4, 'rgba(255,140,60,0)');
    g.fillStyle = lg; g.fillRect(px, py, pw, phh);
    g.restore();
    g.textAlign = 'right'; g.font = f(400, 56, FONT.mono); g.shadowColor = 'rgba(255,120,30,.9)'; g.shadowBlur = 12;
    g.fillStyle = '#ff9a3c';
    const d = ph.date; g.fillText(`'${String(d.getFullYear()).slice(2)}  ${String(d.getMonth() + 1).padStart(2, '0')}  ${String(d.getDate()).padStart(2, '0')}`, px + pw - 24, py + phh - 40);
    g.shadowColor = 'transparent'; g.textAlign = 'left'; g.fillStyle = '#f6e9d3';
    g.font = f(400, 40, FONT.mono); g.fillText(`▸ ${String(seg.i + 1).padStart(2, '0')}A   PASTEL 400`, px, y + h - 50);
    g.textAlign = 'center';
    caption(g, capOf(seg, tl), pw - 40, 70, py + phh + 78, '#f6e9d3', null, px + pw / 2);
    g.restore();
    monthChip(g, seg, enter, exit, this.pal);
  },
  card(g, seg, enter, exit, t, tl) { drawCard(g, seg, enter, exit, t, tl, this.pal); },
};

// ---------------------------------------------------------------- y2k
const y2k = {
  pal: { card: '#ffffff', ink: '#4a3a7a', soft: '#8d79c8', shadow: '#b79bff', chip: '#ffe6f5' },
  bg(g, t) {
    const sh = Math.sin(t * 0.6) * 0.5 + 0.5;
    const gr = g.createLinearGradient(0, 0, 1080 * (0.6 + sh * 0.4), 1920);
    gr.addColorStop(0, '#ffc1e3'); gr.addColorStop(0.5, '#d9c8ff'); gr.addColorStop(1, '#b8e4ff');
    g.fillStyle = gr; g.fillRect(0, 0, 1080, 1920);
    const R = rng(11);
    for (let i = 0; i < 26; i++) {
      const x = R() * 1080, y = R() * 1920, r = 18 + R() * 34, ph = R() * 6;
      sparkle(g, x, y, r * (0.55 + 0.45 * Math.sin(t * 3 + ph)), 'rgba(255,255,255,.85)');
    }
    g.save(); g.globalAlpha = 0.5; g.fillStyle = '#fff'; g.font = f(400, 70, FONT.ui);
    g.fillText('♡', 120 + Math.sin(t) * 20, 1700); g.fillText('♡', 940, 260 + Math.cos(t) * 20);
    g.restore();
  },
  photo(g, seg, enter, exit, lp, t, tl) {
    const ph = seg.ph, land = ph.w / ph.h > 1.25;
    const w = 900, bodyH = land ? 660 : 1060, h = 96 + bodyH + 100;
    const s = easeOutElastic(clamp(enter, 0, 1)) * (1 - easeIn(exit) * 0.7);
    g.save(); g.globalAlpha = 1 - exit; g.translate(540, 980 + exit * 500); g.rotate(exit * 0.3 + (1 - enter) * 0.15);
    g.scale(Math.max(s, 0.001), Math.max(s, 0.001));
    const x = -w / 2, y = -h / 2;
    g.fillStyle = '#9f86ff'; rrect(g, x + 18, y + 18, w, h, 34); g.fill();
    g.fillStyle = '#fff'; rrect(g, x, y, w, h, 34); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#4a3a7a'; g.stroke();
    g.save(); rrect(g, x, y, w, 96, 34); g.clip();
    const tg = g.createLinearGradient(x, 0, x + w, 0); tg.addColorStop(0, '#ff8fcf'); tg.addColorStop(1, '#b79bff');
    g.fillStyle = tg; g.fillRect(x, y, w, 96); g.restore();
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = f(400, 52, FONT.mono);
    g.fillText(`memory_${String(seg.i + 1).padStart(2, '0')}.jpg`, x + 36, y + 50);
    [['#ffe27a', 0], ['#9af0c8', 1], ['#ff9ec7', 2]].forEach(([c, k]) => {
      g.beginPath(); g.arc(x + w - 190 + k * 58, y + 48, 20, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 5; g.strokeStyle = '#4a3a7a'; g.stroke();
    });
    const pad = 28, px = x + pad, py = y + 96 + pad, pw = w - pad * 2, phh = bodyH - pad;
    drawCover(g, ph.canvas, px, py, pw, phh, { zoom: 1 + 0.08 * lp, r: 18 });
    g.lineWidth = 6; g.strokeStyle = '#4a3a7a'; rrect(g, px, py, pw, phh, 18); g.stroke();
    g.textAlign = 'center'; g.fillStyle = '#8d79c8'; g.font = f(600, 50, FONT.ui);
    const cap = capOf(seg, tl);
    g.font = f(600, 50, FONT.ui);
    const line = `♡ ${cap || fmtDay(ph.date)} ♡`;
    fitFont(g, line, pw - 20, 52, f(600, '{s}', FONT.ui));
    g.fillText(line, 0, y + h - 50);
    g.restore();
    monthChip(g, seg, enter, exit, this.pal);
  },
  card(g, seg, enter, exit, t, tl) { drawCard(g, seg, enter, exit, t, tl, this.pal); },
};

export const THEMES = { scrapbook, film, y2k };
export const THEME_LIST = [
  { id: 'scrapbook', name: 'scrapbook', emoji: '🌸' },
  { id: 'film', name: 'film roll', emoji: '🎞️' },
  { id: 'y2k', name: 'y2k dream', emoji: '💿' },
];

// ---------------------------------------------------------------- player
export class Player {
  constructor(canvas) {
    this.c = canvas; this.t = 0; this.playing = false; this.tl = null; this.theme = 'scrapbook';
    this.onTick = null; this.audioH = null; this.raf = 0;
  }
  setTimeline(tl) { this.stop(); this.tl = tl; this.t = 0; this.draw(); }
  // paused at the very start we show a "poster" frame instead of an empty one
  draw() { if (this.tl) renderFrame(this.c, this.tl, this.playing || this.t > 0 ? this.t : 0.7, this.theme); }
  // audio: { start(offsetSeconds) -> { stop() } }
  play(from = 0, { audio = null, onEnd = null } = {}) {
    if (!this.tl) return;
    this.stop();
    this.playing = true;
    this.t = from >= this.tl.total - 0.05 ? 0 : from;
    const t0 = performance.now() - this.t * 1000;
    this.audioH = audio ? audio.start(this.t) : null;
    const loop = now => {
      if (!this.playing) return;
      this.t = (now - t0) / 1000;
      if (this.t >= this.tl.total) {
        this.t = this.tl.total - 0.001; this.draw(); this.onTick?.(this.t);
        this.playing = false; this.audioH = null; onEnd?.(); return;
      }
      this.draw(); this.onTick?.(this.t);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    this.playing = false; cancelAnimationFrame(this.raf);
    this.audioH?.stop(); this.audioH = null;
  }
}

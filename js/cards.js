// Curated cards: auto-made shareable cards from your year (numbers, receipt, best month...).
import { MONTHS, MONTH_EMOJI, FONT, f, PALETTES, rng, rrect, drawCover, polaroid, paperBg, sparkle, pill, shuffled, sampleEven, fmtDay, fitFont } from './util.js';

const W = 1080, H = 1350;

function newCard(pal, seed) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  paperBg(g, W, H, pal, rng(seed));
  return { c, g };
}

function title(g, text, y, pal, size = 110) {
  g.save();
  fitFont(g, text, W - 140, size, f(400, '{s}', FONT.disp));
  g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = '#fff'; g.strokeText(text, W / 2, y);
  g.shadowColor = pal.accent; g.shadowOffsetX = 5; g.shadowOffsetY = 7;
  g.fillStyle = pal.ink; g.fillText(text, W / 2, y);
  g.restore();
}
function foot(g, pal) { g.save(); g.fillStyle = pal.soft; g.font = f(600, 30, FONT.ui); g.fillText('made with YeCap 🍓', W / 2, H - 38); g.restore(); }

function stats(photos) {
  const byMonth = Array(12).fill(0), days = new Set(), hrs = { morning: 0, afternoon: 0, golden: 0, night: 0 };
  let timed = 0;
  photos.forEach(p => {
    const d = p.date; byMonth[d.getMonth()]++; days.add(d.toDateString());
    const h = d.getHours();
    if (d.getHours() || d.getMinutes()) timed++;
    if (h >= 5 && h < 12) hrs.morning++; else if (h >= 12 && h < 17) hrs.afternoon++; else if (h >= 17 && h < 20) hrs.golden++; else hrs.night++;
  });
  const best = byMonth.indexOf(Math.max(...byMonth));
  let vibe = 'mystery vibe 🔮';
  if (timed > photos.length * 0.4) {
    const top = Object.entries(hrs).sort((a, b) => b[1] - a[1])[0][0];
    vibe = { morning: 'early bird 🐥', afternoon: 'sunshine soul ☀️', golden: 'golden hour chaser 🌇', night: 'night owl 🦉' }[top];
  }
  const dayNums = [...days].map(s => Math.floor(new Date(s).getTime() / 864e5)).sort((a, b) => a - b);
  let streak = dayNums.length ? 1 : 0, cur = 1;
  for (let i = 1; i < dayNums.length; i++) { cur = dayNums[i] === dayNums[i - 1] + 1 ? cur + 1 : 1; streak = Math.max(streak, cur); }
  return { total: photos.length, byMonth, best, days: days.size, vibe, streak, first: photos[0].date, last: photos[photos.length - 1].date };
}

function tile(g, x, y, w, h, label, value, pal, rot = 0, vsize = 90) {
  g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot);
  g.fillStyle = pal.ink; rrect(g, -w / 2 + 10, -h / 2 + 12, w, h, 36); g.fill();
  g.fillStyle = pal.card; rrect(g, -w / 2, -h / 2, w, h, 36); g.fill();
  g.lineWidth = 7; g.strokeStyle = pal.ink; g.stroke();
  g.fillStyle = pal.soft; g.font = f(600, 34, FONT.ui); g.fillText(label, 0, -h / 2 + 52);
  g.fillStyle = pal.ink; fitFont(g, value, w - 50, vsize, f(400, '{s}', FONT.disp)); g.fillText(value, 0, 24);
  g.restore();
}

function numbersCard(photos, o, pal) {
  const { c, g } = newCard(pal, o.seed + 1); const st = stats(o.all && o.all.length ? o.all : photos);
  title(g, `my ${o.year} in numbers`, 120, pal, 92);
  const picks = [photos[0], photos[Math.floor(photos.length / 2)], photos[photos.length - 1]];
  picks.forEach((p, i) => polaroid(g, p.canvas, 270 + i * 270, 400, 270, (i - 1) * 0.12, '', { ratio: 0.9, tapeColor: pal.tape }));
  tile(g, 70, 600, 450, 220, 'photos taken', String(st.total), pal, -0.02);
  tile(g, 560, 600, 450, 220, 'days with photos', String(st.days), pal, 0.02);
  tile(g, 70, 860, 450, 220, 'busiest month', `${MONTHS[st.best]} ${MONTH_EMOJI[st.best]}`, pal, 0.015, 70);
  tile(g, 560, 860, 450, 220, 'your vibe', st.vibe, pal, -0.015, 56);
  pill(g, `longest photo streak: ${st.streak} ${st.streak === 1 ? 'day' : 'days'} 🔥`, W / 2, 1180, { size: 44, ink: pal.ink, border: pal.ink, fill: '#fff' });
  pill(g, `${fmtDay(st.first)} → ${fmtDay(st.last)}`, W / 2, 1265, { size: 34, ink: pal.soft, border: pal.soft, fill: '#fff' });
  foot(g, pal); return c;
}

function receiptCard(photos, o, pal) {
  const { c, g } = newCard(pal, o.seed + 2); const st = stats(o.all && o.all.length ? o.all : photos);
  const x = 200, w = 680, top = 70, rowH = 41;
  const rows = 12;
  const h = 1205;
  g.save(); g.translate(W / 2, 0); g.rotate(-0.012); g.translate(-W / 2, 0);
  g.shadowColor = 'rgba(80,40,70,.3)'; g.shadowBlur = 30; g.shadowOffsetY = 14;
  g.fillStyle = '#fffdf6'; g.beginPath(); g.moveTo(x, top);
  const zz = 22;
  for (let i = 0; i <= w / zz; i++) g.lineTo(x + i * zz, top + (i % 2 ? 0 : -14));
  g.lineTo(x + w, top + h);
  for (let i = w / zz; i >= 0; i--) g.lineTo(x + i * zz, top + h + (i % 2 ? 0 : 14));
  g.closePath(); g.fill(); g.shadowColor = 'transparent';
  g.fillStyle = '#4a3a3a'; g.textBaseline = 'middle';
  const line = (t, y, size = 40, align = 'center') => { g.font = f(400, size, FONT.mono); g.textAlign = align; g.fillText(t, align === 'center' ? x + w / 2 : align === 'left' ? x + 50 : x + w - 50, y); };
  const row = (a, b, y, size = 34) => { line(a, y, size, 'left'); line(b, y, size, 'right'); };
  const dash = y => line('- '.repeat(28), y, 30);
  let y = top + 70;
  line('★ YECAP MEMORY MART ★', y, 50); y += 52;
  line(`${o.year} RECEIPT`, y, 44); y += 46;
  line(o.name ? `CUSTOMER: ${o.name.toUpperCase()}` : 'CUSTOMER: YOU', y, 36); y += 40;
  line(`${fmtDay(st.first)} - ${fmtDay(st.last)}`.toUpperCase(), y, 34); y += 34;
  dash(y); y += 38;
  for (let m = 0; m < 12; m++) { row(`${MONTHS[m].slice(0, 3).toUpperCase()}  ${'▮'.repeat(Math.min(10, Math.ceil(st.byMonth[m] / Math.max(1, Math.max(...st.byMonth)) * 10)))}`, `${st.byMonth[m]} PICS`, y); y += rowH; }
  dash(y); y += 38;
  row('SUBTOTAL', `${st.total}`, y); y += 40;
  row('TAX (FEELINGS)', '0%', y); y += 40;
  row('TOTAL MEMORIES', `${st.total}`, y, 40); y += 46;
  dash(y); y += 38;
  row('PAYMENT', 'PURE VIBES', y, 32); y += 38;
  row('REGRETS', 'NONE', y, 32); y += 46;
  const R = rng(o.seed + 9);
  g.fillStyle = '#4a3a3a';
  for (let bx = x + 90; bx < x + w - 90;) { const bw = 3 + Math.floor(R() * 7); g.fillRect(bx, y, bw, 80); bx += bw + 3 + Math.floor(R() * 7); }
  y += 120;
  line('THANK U, COME AGAIN ♡', y, 46);
  g.restore();
  g.fillStyle = pal.tape; g.save(); g.translate(W / 2, top - 10); g.rotate(0.04); g.fillRect(-120, -26, 240, 62); g.restore();
  foot(g, pal); return c;
}

function bestMonthCard(photos, o, pal) {
  const { c, g } = newCard(pal, o.seed + 3); const st = stats(o.all && o.all.length ? o.all : photos);
  let list = photos.filter(p => p.date.getMonth() === st.best);
  if (!list.length) list = photos.slice(0, 4);
  const pick = sampleEven(list, 4);
  title(g, `${MONTHS[st.best]} was ur month`, 130, pal, 100);
  pill(g, `${st.byMonth[st.best]} photos · the busiest of ${o.year} ${MONTH_EMOJI[st.best]}`, W / 2, 250, { size: 38, ink: pal.ink, border: pal.ink, fill: '#fff' });
  const spots = [[300, 560, -0.06], [780, 600, 0.05], [320, 1000, 0.04], [770, 1030, -0.05]];
  pick.forEach((p, i) => polaroid(g, p.canvas, spots[i][0], spots[i][1], 420, spots[i][2], fmtDay(p.date), { ratio: 1.0, ink: pal.ink, tapeColor: pal.tape }));
  [[100, 330, 40], [980, 400, 34], [90, 1250, 36], [990, 1260, 44]].forEach(([x, y, r]) => sparkle(g, x, y, r, '#fff'));
  foot(g, pal); return c;
}

const SUPER = ['main character moment 🎬', 'chaotic energy 🌀', 'soft era 🧸', 'best snack of the year 🍕', 'mood of the year ✨', 'the glow up 💅', 'unhinged (affectionate) 🤪', 'peak serotonin 🌈'];
function superlativesCard(photos, o, pal) {
  const { c, g } = newCard(pal, o.seed + 4); const R = rng(o.seed + 40);
  title(g, `${o.year} superlatives`, 120, pal, 100);
  const picks = shuffled(photos, R).slice(0, 4), labels = shuffled(SUPER, R).slice(0, 4);
  const spots = [[290, 480], [790, 520], [290, 940], [790, 980]];
  picks.forEach((p, i) => {
    const rot = (R() - 0.5) * 0.1;
    polaroid(g, p.canvas, spots[i][0], spots[i][1], 440, rot, '', { ratio: 0.95, tapeColor: pal.tape });
    g.save(); g.translate(spots[i][0], spots[i][1] + 285); g.rotate(rot);
    pill(g, labels[i], 0, 0, { size: 28, ink: pal.ink, border: pal.ink, fill: '#fff', padX: 18 });
    g.restore();
  });
  foot(g, pal); return c;
}

function boothCard(photos, o, pal) {
  const { c, g } = newCard(pal, o.seed + 5); const R = rng(o.seed + 50);
  title(g, 'photo booth', 110, pal, 100);
  const pick = shuffled(photos, R).slice(0, 8);
  [0, 1].forEach(s => {
    const list = pick.slice(s * 4, s * 4 + 4); if (!list.length) return;
    const sw = 360, sh = 1090, cx = 300 + s * 480, cy = 760 + s * 20;
    g.save(); g.translate(cx, cy); g.rotate(s ? 0.035 : -0.035);
    g.shadowColor = 'rgba(80,40,70,.3)'; g.shadowBlur = 26; g.shadowOffsetY = 14;
    g.fillStyle = '#fff'; rrect(g, -sw / 2, -sh / 2, sw, sh, 24); g.fill(); g.shadowColor = 'transparent';
    g.lineWidth = 7; g.strokeStyle = pal.accent; g.stroke();
    const pad = 20, ph = (sh - pad * 5 - 70) / 4;
    list.forEach((p, i) => drawCover(g, p.canvas, -sw / 2 + pad, -sh / 2 + pad + i * (ph + pad), sw - pad * 2, ph, { r: 14 }));
    g.fillStyle = pal.ink; g.font = f(400, 44, FONT.disp); g.fillText(`${o.year} ♡`, 0, sh / 2 - 44);
    g.restore();
  });
  [[90, 260, 38], [1000, 300, 44], [70, 1200, 34]].forEach(([x, y, r]) => sparkle(g, x, y, r, '#fff'));
  foot(g, pal); return c;
}

function memoryCard(photos, o, pal, k) {
  const { c, g } = newCard(pal, o.seed + 6 + k); const R = rng(o.seed + 60 + k);
  const p = shuffled(photos, R)[0];
  polaroid(g, p.canvas, W / 2, 640, 880, (R() - 0.5) * 0.06, '', { ratio: p.w / p.h > 1.2 ? 0.75 : 1.15, tapeColor: pal.tape });
  g.fillStyle = pal.ink; g.font = f(700, 120, FONT.hand);
  g.fillText(['core memory', 'remember this?', 'best day', 'tiny joy'][Math.floor(R() * 4)], W / 2, 1210);
  g.fillStyle = pal.soft; g.font = f(600, 44, FONT.ui);
  g.fillText(`${MONTHS[p.date.getMonth()]} ${p.date.getDate()}, ${p.date.getFullYear()} ${MONTH_EMOJI[p.date.getMonth()]}`, W / 2, 1290);
  [[100, 140, 40], [980, 170, 34], [960, 1180, 44]].forEach(([x, y, r]) => sparkle(g, x, y, r, '#fff'));
  return c;
}

export function generateCards(photos, o) {
  if (!photos.length) return [];
  const pal = PALETTES[o.palette % PALETTES.length];
  const alt = i => PALETTES[(o.palette + i) % PALETTES.length];
  const cards = [
    { id: 'numbers', name: 'in numbers', c: numbersCard(photos, o, pal) },
    { id: 'receipt', name: 'memory receipt', c: receiptCard(photos, o, alt(1)) },
    { id: 'bestmonth', name: 'best month', c: bestMonthCard(photos, o, alt(2)) },
    { id: 'superlatives', name: 'superlatives', c: superlativesCard(photos, o, alt(3)) },
  ];
  if (photos.length >= 4) cards.push({ id: 'booth', name: 'photo booth', c: boothCard(photos, o, alt(4)) });
  cards.push({ id: 'memory1', name: 'core memory', c: memoryCard(photos, o, alt(5), 1) });
  cards.push({ id: 'memory2', name: 'core memory 2', c: memoryCard(photos, o, alt(0), 2) });
  return cards;
}

// Collages: monthly grid, polaroid pile, photo-booth strips. Pastel palettes.
import { MONTHS, MONTH_EMOJI, FONT, f, PALETTES, rng, rrect, drawCover, polaroid, paperBg, sparkle, pill, sampleEven, fmtDay, shuffled } from './util.js';

export const LAYOUTS = [
  { id: 'monthly', name: 'month by month', emoji: '📅' },
  { id: 'scatter', name: 'polaroid pile', emoji: '📸' },
  { id: 'strips', name: 'photo booth', emoji: '🎞️' },
];

export function drawCollage(c, photos, o) {
  const W = 1080, H = o.size === 'story' ? 1920 : 1350;
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const pal = PALETTES[o.palette % PALETTES.length];
  const R = rng(o.seed * 977 + 13);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  paperBg(g, W, H, pal, R);

  // header
  const title = o.title || `my ${o.year}`;
  g.save();
  g.font = f(400, 128, FONT.disp);
  while (g.measureText(title).width > W - 140 && g.font) { const s = parseInt(g.font.match(/(\d+)px/)[1], 10) - 6; if (s < 50) break; g.font = f(400, s, FONT.disp); }
  g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = '#fff'; g.strokeText(title, W / 2, 130);
  g.shadowColor = pal.accent; g.shadowOffsetX = 6; g.shadowOffsetY = 8; g.shadowBlur = 0;
  g.fillStyle = pal.ink; g.fillText(title, W / 2, 130);
  g.restore();
  pill(g, `${o.name ? o.name + ' · ' : ''}${photos.length} photos ✨`, W / 2, 245, { size: 38, ink: pal.ink, border: pal.ink, fill: '#fff' });

  const top = o.size === 'story' ? 340 : 320, bottom = H - 80;
  if (photos.length) (LAYOUT_FN[o.layout] || monthly)(g, W, top, bottom, photos, o, pal, R);

  g.save(); g.fillStyle = pal.soft; g.font = f(600, 30, FONT.ui);
  g.fillText('made with YeCap 🍓', W / 2, H - 38); g.restore();
}

function monthly(g, W, top, bottom, photos, o, pal, R) {
  const cols = 3, rows = 4, gap = 24, x0 = 60;
  const cw = (W - x0 * 2 - gap * (cols - 1)) / cols, ch = (bottom - top - gap * (rows - 1)) / rows;
  for (let m = 0; m < 12; m++) {
    const list = photos.filter(p => p.date.getMonth() === m);
    const cx = x0 + (m % cols) * (cw + gap) + cw / 2, cy = top + Math.floor(m / cols) * (ch + gap) + ch / 2;
    const rot = (R() - 0.5) * 0.05;
    g.save(); g.translate(cx, cy); g.rotate(rot);
    g.shadowColor = 'rgba(100,50,90,.22)'; g.shadowBlur = 18; g.shadowOffsetY = 8;
    g.fillStyle = pal.card; rrect(g, -cw / 2, -ch / 2, cw, ch, 24); g.fill(); g.shadowColor = 'transparent';
    if (list.length) {
      const ph = list[Math.floor(R() * list.length)];
      drawCover(g, ph.canvas, -cw / 2 + 9, -ch / 2 + 9, cw - 18, ch - 18, { r: 17 });
    } else {
      g.fillStyle = pal.bg2; rrect(g, -cw / 2 + 9, -ch / 2 + 9, cw - 18, ch - 18, 17); g.fill();
      g.font = f(400, 56, FONT.ui); g.fillStyle = pal.ink; g.globalAlpha = 0.5; g.fillText('💤', 0, -8); g.globalAlpha = 1;
    }
    pill(g, `${MONTH_EMOJI[m]} ${MONTHS[m].slice(0, 3)}`, -cw / 2 + 80, ch / 2 - 18, { size: 26, ink: pal.ink, border: pal.ink, fill: '#fff', padX: 14 });
    g.restore();
  }
}

function scatter(g, W, top, bottom, photos, o, pal, R) {
  const n = Math.min(photos.length, o.size === 'story' ? 14 : 10);
  const pick = sampleEven(photos, n);
  const cols = 2, rows = Math.ceil(n / cols), areaH = bottom - top;
  const pw = o.size === 'story' ? 440 : 380;
  const em = ['💖', '✨', '🌸', '⭐', '🎀'];
  pick.forEach((ph, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = 270 + col * 540 + (R() - 0.5) * 70 + (row % 2 ? 30 : -30);
    const cy = top + 150 + row * ((areaH - 300) / Math.max(1, rows - 1)) + (R() - 0.5) * 40;
    polaroid(g, ph.canvas, cx, cy, pw, (R() - 0.5) * 0.4, fmtDay(ph.date), { ratio: 0.95, ink: pal.ink, tapeColor: pal.tape });
    if (R() < 0.6) { g.font = f(400, 70, FONT.ui); g.fillText(em[i % em.length], cx + (R() < 0.5 ? -1 : 1) * pw * 0.45, cy - 150 + R() * 300); }
  });
}

function strips(g, W, top, bottom, photos, o, pal, R) {
  const pick = sampleEven(photos, 12);
  const sw = 280, gap = 70, total = sw * 3 + gap * 2, x0 = (W - total) / 2;
  const h = bottom - top;
  for (let s = 0; s < 3; s++) {
    const list = pick.slice(s * 4, s * 4 + 4);
    if (!list.length) break;
    const cx = x0 + s * (sw + gap) + sw / 2, cy = top + h / 2 + (s === 1 ? 14 : -6);
    g.save(); g.translate(cx, cy); g.rotate([-0.045, 0.025, -0.02][s]);
    g.shadowColor = 'rgba(100,50,90,.25)'; g.shadowBlur = 24; g.shadowOffsetY = 12;
    g.fillStyle = pal.card; rrect(g, -sw / 2, -h / 2, sw, h, 22); g.fill(); g.shadowColor = 'transparent';
    g.lineWidth = 6; g.strokeStyle = pal.accent; g.stroke();
    const pad = 16, ph = (h - pad * 5 - 56) / 4;
    list.forEach((p, i) => drawCover(g, p.canvas, -sw / 2 + pad, -h / 2 + pad + i * (ph + pad), sw - pad * 2, ph, { r: 12 }));
    g.fillStyle = pal.ink; g.font = f(400, 40, FONT.disp);
    g.fillText(`${o.year} ♡`, 0, h / 2 - 34);
    g.restore();
  }
  [[90, top + 40, 40], [W - 90, top + 100, 34], [70, bottom - 120, 30], [W - 70, bottom - 40, 44]].forEach(([x, y, r]) => sparkle(g, x, y, r, '#fff'));
}

const LAYOUT_FN = { monthly, scatter, strips };

export function randomSeed() { return Math.floor(Math.random() * 1e6); }
export { shuffled };

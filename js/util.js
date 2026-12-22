// Shared helpers: math, easing, canvas drawing bits, palettes.

export const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
export const MONTH_EMOJI = ['❄️','💘','🌷','🌸','🌼','🍉','🏖️','🌻','🍂','🎃','🍁','🎄'];

export const EMO = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
export const FONT = {
  ui: `Fredoka, "Segoe UI", system-ui, sans-serif`,
  hand: `Caveat, "Segoe Print", cursive`,
  cute: `Gaegu, Caveat, cursive`,
  disp: `Pacifico, "Brush Script MT", cursive`,
  mono: `VT323, "Courier New", monospace`,
  impact: `Anton, Impact, sans-serif`,
};
export const f = (weight, size, fam) => `${weight} ${size}px ${fam}, ${EMO}`;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeIn = t => t * t;
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
export const easeOutElastic = t => t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1;

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s += 0x6D2B79F5; let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(arr, R) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// pick n items spread evenly through an array (keeps chronological spread)
export function sampleEven(arr, n) {
  if (arr.length <= n) return arr.slice();
  if (n <= 1) return [arr[0]];
  return Array.from({ length: n }, (_, i) => arr[Math.round(i * (arr.length - 1) / (n - 1))]);
}

export function rrect(g, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

export function drawCover(g, img, x, y, w, h, { zoom = 1, px = 0, py = 0, r = 0 } = {}) {
  const iw = img.width, ih = img.height;
  const s = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * s, dh = ih * s;
  const dx = x + (w - dw) / 2 + px * (dw - w) / 2;
  const dy = y + (h - dh) / 2 + py * (dh - h) / 2;
  g.save();
  if (r) rrect(g, x, y, w, h, r); else { g.beginPath(); g.rect(x, y, w, h); }
  g.clip();
  g.drawImage(img, dx, dy, dw, dh);
  g.restore();
}

export function wrapText(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const t = line + ' ' + words[i];
      if (g.measureText(t).width <= maxW) line = t; else { out.push(line); line = words[i]; }
    }
    out.push(line);
  }
  return out;
}

// shrink font until text fits; fmt uses {s} for size. Leaves font set.
export function fitFont(g, text, maxW, size, fmt) {
  let s = size;
  g.font = fmt.replace('{s}', s);
  while (g.measureText(text).width > maxW && s > 14) { s -= 2; g.font = fmt.replace('{s}', s); }
  return s;
}

export function sparkle(g, x, y, r, color = '#fff') {
  g.save(); g.fillStyle = color; g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 - Math.PI / 2, rr = i % 2 ? r * 0.28 : r;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.closePath(); g.fill(); g.restore();
}

export function pill(g, text, cx, cy, { size = 40, fill = '#fff', ink = '#5a3550', border = '#5a3550', font = FONT.ui, padX = 28, weight = 600 } = {}) {
  g.save();
  g.font = f(weight, size, font);
  const w = g.measureText(text).width + padX * 2, h = size * 1.6;
  rrect(g, cx - w / 2, cy - h / 2, w, h, h / 2);
  g.fillStyle = fill; g.fill();
  if (border) { g.lineWidth = Math.max(3, size * 0.09); g.strokeStyle = border; g.stroke(); }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, cx, cy + size * 0.04);
  g.restore();
  return { w, h };
}

export function polaroid(g, img, cx, cy, w, rot = 0, cap = '', o = {}) {
  const pad = w * 0.055, pw = w - pad * 2, ph = o.h || pw * (o.ratio || 1.0), bot = w * 0.2, fh = pad + ph + bot;
  g.save(); g.translate(cx, cy); g.rotate(rot);
  g.shadowColor = 'rgba(110,55,95,.28)'; g.shadowBlur = w * 0.07; g.shadowOffsetY = w * 0.035;
  g.fillStyle = '#fff'; rrect(g, -w / 2, -fh / 2, w, fh, w * 0.03); g.fill();
  g.shadowColor = 'transparent';
  drawCover(g, img, -pw / 2, -fh / 2 + pad, pw, ph, { r: w * 0.012, ...(o.crop || {}) });
  if (cap) {
    g.fillStyle = o.ink || '#5a3550'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitFont(g, cap, pw * 0.92, w * 0.085, f(700, '{s}', FONT.hand));
    g.fillText(cap, 0, -fh / 2 + pad + ph + bot * 0.52);
  }
  if (o.tape !== false) {
    g.save(); g.translate(0, -fh / 2); g.rotate(-0.05);
    g.fillStyle = o.tapeColor || 'rgba(255,170,205,.85)';
    g.fillRect(-w * 0.14, -w * 0.035, w * 0.28, w * 0.075);
    g.restore();
  }
  g.restore();
  return fh;
}

export const PALETTES = [
  { name: 'strawberry', bg: '#ffd1e3', bg2: '#fff1f7', card: '#ffffff', ink: '#6b2f55', soft: '#b0678f', accent: '#ff7eb6', tape: 'rgba(255,126,182,.8)' },
  { name: 'matcha',     bg: '#c9f2dc', bg2: '#f1fff7', card: '#ffffff', ink: '#2f5a49', soft: '#6aa58c', accent: '#4fcf9b', tape: 'rgba(79,207,155,.75)' },
  { name: 'lavender',   bg: '#dccdff', bg2: '#f6f1ff', card: '#ffffff', ink: '#4a3a7a', soft: '#8d79c8', accent: '#a98bff', tape: 'rgba(169,139,255,.75)' },
  { name: 'butter',     bg: '#ffeeb0', bg2: '#fffbe9', card: '#ffffff', ink: '#6a5230', soft: '#b99a55', accent: '#ffc845', tape: 'rgba(255,200,69,.8)' },
  { name: 'peach',      bg: '#ffd2bd', bg2: '#fff3ec', card: '#ffffff', ink: '#6e3b2a', soft: '#c07a62', accent: '#ff9068', tape: 'rgba(255,144,104,.8)' },
  { name: 'sky',        bg: '#bfe6ff', bg2: '#f0faff', card: '#ffffff', ink: '#2c4f73', soft: '#6d9cc7', accent: '#5cb8ff', tape: 'rgba(92,184,255,.75)' },
];

const dotCache = new Map();
export function paperBg(g, W, H, pal, R, { emojis = ['✨', '💖', '🌸', '⭐', '🎀', '🍓'], sprinkle = 14 } = {}) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, pal.bg); gr.addColorStop(1, pal.bg2);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  let dots = dotCache.get(pal.name);
  if (!dots) {
    dots = document.createElement('canvas'); dots.width = dots.height = 54;
    const d = dots.getContext('2d'); d.fillStyle = 'rgba(255,255,255,.75)';
    d.beginPath(); d.arc(13, 13, 5, 0, 7); d.fill(); d.beginPath(); d.arc(40, 40, 5, 0, 7); d.fill();
    dotCache.set(pal.name, dots);
  }
  g.fillStyle = g.createPattern(dots, 'repeat'); g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.22; g.fillStyle = pal.accent;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(R() * W, R() * H, 120 + R() * 160, 0, 7); g.fill(); }
  g.restore();
  g.save(); g.globalAlpha = 0.55; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < sprinkle; i++) {
    g.font = f(400, 36 + R() * 40, FONT.ui);
    g.fillText(emojis[i % emojis.length], R() * W, R() * H);
  }
  g.restore();
}

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function downloadCanvas(canvas, name) {
  canvas.toBlob(b => b && downloadBlob(b, name), 'image/png');
}
export const fmtDay = d => `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;

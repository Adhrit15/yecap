// Meme maker: pick a photo + a template, drag text/stickers around, save as PNG.
import { FONT, EMO, f, clamp, rrect, drawCover, wrapText, polaroid, downloadCanvas, rng, shuffled, sparkle } from './util.js';

const TEXT_COLORS = ['#ffffff', '#222222', '#ff7eb6', '#ffd23f', '#5a3550', '#7be0b0'];
const STICKERS = ['😭', '😂', '🥹', '💀', '🫠', '🥺', '😎', '🤡', '💅', '✨', '💖', '🔥', '🎀', '🍓', '🧸', '👀', '🫶', '🌸', '⭐', '🍕'];

const CAPTIONS = {
  classic: [['me: i\'m going to bed early', 'me at 3am:'], ['when the plan was "just one drink"', 'and now it\'s sunrise'], ['nobody:', 'me with 400 photos of the same thing'], ['pov: you said', '"i\'ll be ready in 5 min"']],
  cute: [['me trying to look casual while the camera is on 📸'], ['this is my "i swear i\'m listening" face'], ['soft launching my entire personality'], ['the group chat when someone says "food?"']],
  bubble: [['omg wait'], ['no because WHY is this so us'], ['i\'m not crying you\'re crying'], ['someone take my phone away']],
  drake: [['editing 1 photo', 'making 47 collages'], ['sleeping early', 'looking at old photos at 2am'], ['saving money', 'one more snack']],
  polaroid: [['core memory'], ['best day ever'], ['main character era'], ['we were so tiny and happy']],
};

const clampH = (p, lo, hi, W) => clamp(Math.round(W * p.h / p.w), lo, hi);

const TEMPLATES = {
  classic: {
    label: 'classic', emoji: '😹', needsB: false,
    size: p => [1080, clampH(p, 760, 1500, 1080)],
    base: (g, W, H, p) => drawCover(g, p.canvas, 0, 0, W, H),
    layers: (W, H) => [txt('top text here', W / 2, 120, 'impact', 100), txt('bottom text here', W / 2, H - 120, 'impact', 100)],
  },
  cute: {
    label: 'caption banner', emoji: '🍡', needsB: false,
    size: p => [1080, clampH(p, 700, 1350, 1080) + 260],
    base: (g, W, H, p) => {
      g.fillStyle = '#fff0f7'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffc2dc'; g.fillRect(0, 258, W, 6);
      drawCover(g, p.canvas, 0, 264, W, H - 264);
    },
    layers: (W, H) => [txt('add your caption here', W / 2, 130, 'plain', 62, '#5a3550')],
  },
  bubble: {
    label: 'speech bubble', emoji: '💬', needsB: false,
    size: p => [1080, clampH(p, 760, 1500, 1080)],
    base: (g, W, H, p) => drawCover(g, p.canvas, 0, 0, W, H),
    layers: (W, H) => [{ type: 'bubble', text: 'omg wait', x: W / 2, y: H * 0.2, size: 80, color: '#5a3550', style: 'bubble' }],
  },
  drake: {
    label: 'this vs that', emoji: '🙅', needsB: true,
    size: () => [1080, 1300],
    base: (g, W, H, p, pB) => {
      const ph = H / 2;
      [['#ffd9e8', '🙅'], ['#d4f5e4', '💖']].forEach(([bg, em], i) => {
        g.fillStyle = bg; g.fillRect(0, i * ph, 540, ph);
        g.font = f(400, 130, FONT.ui); g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(em, 100, i * ph + 100);
        drawCover(g, (i ? (pB || p) : p).canvas, 540, i * ph, 540, ph);
      });
      g.fillStyle = '#5a3550'; g.fillRect(0, ph - 4, W, 8); g.fillRect(536, 0, 8, H);
    },
    layers: (W, H) => [txt('this', 270, 400, 'cute', 54, '#5a3550'), txt('that', 270, 1050, 'cute', 54, '#5a3550')],
  },
  polaroid: {
    label: 'polaroid note', emoji: '📸', needsB: false,
    size: () => [1080, 1350],
    base: (g, W, H, p) => {
      const R = rng(5); g.fillStyle = '#ffd9ea'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.7)';
      for (let y = 20; y < H; y += 54) for (let x = (y / 54) % 2 ? 40 : 14; x < W; x += 54) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
      polaroid(g, p.canvas, W / 2, H / 2 - 10, 880, -0.03, '', { ratio: 1.12, ink: '#5a3550' });
      sparkle(g, 110, 130, 48, '#fff'); sparkle(g, W - 120, H - 120, 56, '#fff'); sparkle(g, W - 140, 170, 30, '#fff');
    },
    layers: (W, H) => [txt('core memory', W / 2, H - 190, 'hand', 110, '#5a3550'), { type: 'emoji', text: '🎀', x: 190, y: 190, size: 150, rot: -0.3 }, { type: 'emoji', text: '💖', x: W - 190, y: H - 330, size: 130, rot: 0.2 }],
  },
};

function txt(text, x, y, style, size, color = '#ffffff') { return { type: 'text', text, x, y, size, color, style }; }

export function createMemeMaker(getPhotos) {
  const $ = id => document.getElementById(id);
  const canvas = $('memeCanvas'), g = canvas.getContext('2d');
  let tpl = 'classic', photo = null, photoB = null, layers = [], sel = -1, drag = null, seed = 1;

  function layout() {
    const t = TEMPLATES[tpl];
    if (!photo) return;
    const [W, H] = t.size(photo);
    canvas.width = W; canvas.height = H;
  }

  function resetLayers() {
    layers = photo ? TEMPLATES[tpl].layers(canvas.width, canvas.height).map(l => ({ ...l })) : [];
    sel = layers.length ? 0 : -1;
    syncControls();
  }

  function render(forExport = false) {
    if (!photo) { canvas.width = 1080; canvas.height = 700; g.fillStyle = '#fff0f7'; g.fillRect(0, 0, 1080, 700); g.fillStyle = '#b0678f'; g.font = f(600, 50, FONT.ui); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('pick a photo below 👇', 540, 350); return; }
    const t = TEMPLATES[tpl], W = canvas.width, H = canvas.height;
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    t.base(g, W, H, photo, photoB);
    layers.forEach((L, i) => drawLayer(g, L, !forExport && i === sel));
    g.restore();
  }

  function drawLayer(g, L, selected) {
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    let b;
    if (L.type === 'emoji') {
      g.font = f(400, L.size, FONT.ui);
      g.translate(L.x, L.y); g.rotate(L.rot || 0); g.fillStyle = '#000'; g.fillText(L.text, 0, 0);
      b = { x: L.x - L.size * 0.6, y: L.y - L.size * 0.6, w: L.size * 1.2, h: L.size * 1.2 };
    } else if (L.type === 'bubble') {
      g.font = f(700, L.size, FONT.ui);
      const lines = wrapText(g, L.text, 760), lh = L.size * 1.2;
      const w = Math.max(...lines.map(l => g.measureText(l).width)) + 90, h = lines.length * lh + 70;
      const x = L.x - w / 2, y = L.y - h / 2;
      g.fillStyle = '#fff'; g.strokeStyle = '#5a3550'; g.lineWidth = 9; g.lineJoin = 'round';
      rrect(g, x, y, w, h, 60); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(L.x - w * 0.22, y + h - 4); g.lineTo(L.x - w * 0.34, y + h + 90); g.lineTo(L.x - w * 0.05, y + h - 4);
      g.fillStyle = '#fff'; g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.fillRect(L.x - w * 0.22 + 6, y + h - 14, w * 0.15, 16);
      g.fillStyle = L.color || '#5a3550';
      lines.forEach((ln, i) => g.fillText(ln, L.x, y + 35 + lh / 2 + i * lh));
      b = { x, y, w, h: h + 90 };
    } else {
      const impact = L.style === 'impact', hand = L.style === 'hand', cute = L.style === 'cute';
      const fam = impact ? FONT.impact : hand ? FONT.hand : FONT.ui;
      const text = impact ? L.text.toUpperCase() : L.text;
      g.font = f(impact ? 400 : 700, L.size, fam);
      const lines = wrapText(g, text, 940), lh = L.size * (impact ? 1.1 : 1.15);
      const w = Math.max(...lines.map(l => g.measureText(l).width)), h = lines.length * lh;
      const padX = cute ? 36 : 0, padY = cute ? 22 : 0;
      b = { x: L.x - w / 2 - padX, y: L.y - h / 2 - padY, w: w + padX * 2, h: h + padY * 2 };
      if (cute) {
        rrect(g, b.x, b.y, b.w, b.h, 44); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
        g.lineWidth = 7; g.strokeStyle = '#ff7eb6'; g.stroke();
      }
      lines.forEach((ln, i) => {
        const y = L.y - h / 2 + lh / 2 + i * lh + (impact ? 6 : 0);
        g.lineJoin = 'round';
        if (impact) { g.lineWidth = L.size * 0.14; g.strokeStyle = '#000'; g.strokeText(ln, L.x, y); }
        else if (hand) { g.lineWidth = L.size * 0.2; g.strokeStyle = '#fff'; g.strokeText(ln, L.x, y); }
        g.fillStyle = cute ? '#5a3550' : L.color; g.fillText(ln, L.x, y);
      });
    }
    L._b = b;
    g.restore();
    if (selected) {
      g.save(); g.setLineDash([14, 10]); g.lineWidth = 5; g.strokeStyle = '#ff2f8e';
      g.strokeRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16); g.restore();
    }
  }

  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
  };
  canvas.addEventListener('pointerdown', e => {
    const [x, y] = pos(e);
    for (let i = layers.length - 1; i >= 0; i--) {
      const b = layers[i]._b;
      if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        sel = i; drag = { dx: x - layers[i].x, dy: y - layers[i].y };
        canvas.setPointerCapture(e.pointerId); syncControls(); render(); return;
      }
    }
    sel = -1; syncControls(); render();
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || sel < 0) return;
    const [x, y] = pos(e);
    layers[sel].x = x - drag.dx; layers[sel].y = y - drag.dy; render();
  });
  const end = () => { drag = null; };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);

  // ---- controls
  const textBox = $('memeText'), sizeR = $('memeSize'), styleBox = $('memeStyles'), colorBox = $('memeColors');
  function syncControls() {
    const L = layers[sel];
    textBox.disabled = sizeR.disabled = !L || L.type === 'emoji' && false;
    textBox.value = L && L.type !== 'emoji' ? L.text : '';
    textBox.disabled = !L || L.type === 'emoji';
    sizeR.value = L ? L.size : 80;
    [...styleBox.children].forEach(b => b.classList.toggle('on', !!L && b.dataset.v === L.style));
    [...colorBox.children].forEach(b => b.classList.toggle('on', !!L && b.dataset.v === L.color));
    $('memeDelete').disabled = !L;
  }
  textBox.addEventListener('input', () => { if (layers[sel]) { layers[sel].text = textBox.value; render(); } });
  sizeR.addEventListener('input', () => { if (layers[sel]) { layers[sel].size = +sizeR.value; render(); } });

  styleBox.innerHTML = [['impact', 'bold'], ['cute', 'bubble pill'], ['hand', 'handwritten']].map(([v, n]) => `<button class="chip" data-v="${v}">${n}</button>`).join('');
  styleBox.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !layers[sel] || layers[sel].type !== 'text') return; layers[sel].style = b.dataset.v; syncControls(); render(); });
  colorBox.innerHTML = TEXT_COLORS.map(c => `<button class="swatch" data-v="${c}" style="background:${c}" aria-label="color ${c}"></button>`).join('');
  colorBox.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !layers[sel]) return; layers[sel].color = b.dataset.v; syncControls(); render(); });

  $('memeTemplates').innerHTML = Object.entries(TEMPLATES).map(([id, t]) => `<button class="chip" data-id="${id}">${t.emoji} ${t.label}</button>`).join('');
  $('memeTemplates').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    tpl = b.dataset.id; markTpl(); layout(); resetLayers(); render(); renderStrips();
  });
  const markTpl = () => [...$('memeTemplates').children].forEach(b => b.classList.toggle('on', b.dataset.id === tpl));

  $('memeStickers').innerHTML = STICKERS.map(s => `<button class="sticker" data-s="${s}">${s}</button>`).join('');
  $('memeStickers').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !photo) return;
    layers.push({ type: 'emoji', text: b.dataset.s, x: canvas.width / 2 + (Math.random() - 0.5) * 300, y: canvas.height / 2 + (Math.random() - 0.5) * 300, size: 170, rot: (Math.random() - 0.5) * 0.5 });
    sel = layers.length - 1; syncControls(); render();
  });
  $('memeAddText').addEventListener('click', () => {
    if (!photo) return;
    layers.push(txt('new text', canvas.width / 2, canvas.height / 2, 'cute', 70, '#5a3550'));
    sel = layers.length - 1; syncControls(); render(); textBox.focus(); textBox.select();
  });
  $('memeDelete').addEventListener('click', () => { if (sel >= 0) { layers.splice(sel, 1); sel = layers.length - 1; syncControls(); render(); } });
  $('memeRandom').addEventListener('click', () => {
    const opts = CAPTIONS[tpl]; const pick = opts[Math.floor(Math.random() * opts.length)];
    const tl = layers.filter(l => l.type === 'text' || l.type === 'bubble');
    pick.forEach((t, i) => { if (tl[i]) tl[i].text = t; });
    syncControls(); render();
  });
  $('memeSave').addEventListener('click', () => {
    if (!photo) return;
    render(true); downloadCanvas(canvas, 'yecap-meme.png'); render();
  });

  // ---- photo pickers
  function renderStrips() {
    const photos = getPhotos();
    const strip = (box, cur, set) => {
      box.innerHTML = photos.map(p => `<button class="thumb ${cur && cur.id === p.id ? 'on' : ''}" data-id="${p.id}"><img src="${p.thumb}" alt=""></button>`).join('');
      box.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        set(photos.find(p => p.id === +b.dataset.id));
      };
    };
    strip($('memeStrip'), photo, p => { photo = p; layout(); resetLayers(); render(); renderStrips(); });
    $('memeStripBWrap').hidden = !TEMPLATES[tpl].needsB;
    strip($('memeStripB'), photoB, p => { photoB = p; render(); renderStrips(); });
  }

  return {
    refresh() {
      const photos = getPhotos();
      if (!photos.length) { photo = null; render(); renderStrips(); return; }
      if (!photo || !photos.some(p => p.id === photo.id)) {
        const R = rng(Date.now() & 0xffff); photo = shuffled(photos, R)[0]; layout(); resetLayers();
      }
      if (!photoB || !photos.some(p => p.id === photoB.id)) photoB = photos[Math.floor(photos.length / 2)];
      markTpl(); renderStrips(); render();
    },
  };
}

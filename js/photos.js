// Photos, two stages so a whole gallery fits in memory:
//  1) scanFiles: decode a tiny version of every photo, score it, hash it, read date + GPS.
//  2) loadFull: only the photos we actually pick get decoded at reel quality.
let uid = 0;
const THUMB = 320, FULL = 1080;

export const fileKey = f => `${f.name}|${f.size}|${f.lastModified}`;
const isImage = f => (f.type || '').startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif|avif)$/i.test(f.name);

export async function scanFiles(files, onProgress) {
  const list = files.filter(isImage);
  const out = []; let done = 0, idx = 0;
  const worker = async () => {
    while (idx < list.length) {
      const f = list[idx++];
      try { const p = await scanOne(f); if (p) out.push(p); } catch (e) { console.warn('skipped', f.name, e); }
      onProgress?.(++done, list.length);
      if (done % 3 === 0) await new Promise(r => setTimeout(r));
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  return out;
}

async function bitmapSmall(file) {
  try { return await createImageBitmap(file, { resizeWidth: THUMB, resizeQuality: 'medium' }); }
  catch {
    try { const b = await createImageBitmap(file); return b; }
    catch (err) {
      if (/hei[cf]/i.test(file.type + file.name)) return await createImageBitmap(await heicToJpeg(file));
      throw err;
    }
  }
}

async function scanOne(file) {
  const meta = await readMeta(file);
  const date = meta.date || dateFromName(file.name) || new Date(file.lastModified || Date.now());
  const bmp = await bitmapSmall(file);
  const s = Math.min(1, THUMB / Math.max(bmp.width, bmp.height));
  const tw = Math.max(1, Math.round(bmp.width * s)), th = Math.max(1, Math.round(bmp.height * s));
  const t = document.createElement('canvas'); t.width = tw; t.height = th;
  t.getContext('2d').drawImage(bmp, 0, 0, tw, th);
  bmp.close?.();
  const a = analyze(t);
  const screenshot = /screenshot|screen[ _-]?shot|screen_recording/i.test(file.name) || (/png$/i.test(file.name) && file.size < 600e3 && tw / th < 0.62);
  let score = a.score;
  if (file.size < 40e3) score -= 0.25;
  if (tw / th > 2.2 || tw / th < 0.4) score -= 0.15;
  return {
    id: ++uid, key: fileKey(file), file, name: file.name, w: tw, h: th, date, gps: meta.gps || null,
    score, sat: a.sat, bright: a.bright, hash: a.hash, screenshot,
    caption: '', canvas: null, thumb: t.toDataURL('image/jpeg', 0.75),
  };
}

// sharpness + exposure + contrast + colour, and a 64-bit difference hash for near-duplicate detection
function analyze(t) {
  const gw = 160, gh = Math.max(8, Math.round(160 * t.height / t.width));
  const c = document.createElement('canvas'); c.width = gw; c.height = gh;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t, 0, 0, gw, gh);
  const d = g.getImageData(0, 0, gw, gh).data;
  const G = new Float32Array(gw * gh); let sum = 0, sat = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    G[j] = 0.299 * r + 0.587 * gg + 0.114 * b; sum += G[j];
    sat += (Math.max(r, gg, b) - Math.min(r, gg, b)) / 255;
  }
  const n = G.length, mean = sum / n; sat /= n;
  let varr = 0, lap = 0, cnt = 0;
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    const i = y * gw + x, l = 4 * G[i] - G[i - 1] - G[i + 1] - G[i - gw] - G[i + gw];
    lap += l * l; cnt++;
  }
  for (let i = 0; i < n; i++) varr += (G[i] - mean) ** 2;
  const std = Math.sqrt(varr / n), lapVar = lap / cnt;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sharp = clamp((Math.log10(lapVar + 1) - 0.8) / 2.0, 0, 1);
  const bScore = 1 - clamp(Math.abs(mean - 125) / 110, 0, 1);
  const cScore = clamp(std / 60, 0, 1), sScore = clamp(sat / 0.3, 0, 1);
  // dHash: 9x8 gray, compare neighbours
  const h = document.createElement('canvas'); h.width = 9; h.height = 8;
  const hg = h.getContext('2d', { willReadFrequently: true }); hg.drawImage(t, 0, 0, 9, 8);
  const hd = hg.getImageData(0, 0, 9, 8).data;
  let hi = 0, lo = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const a = hd[(y * 9 + x) * 4] + hd[(y * 9 + x) * 4 + 1] + hd[(y * 9 + x) * 4 + 2];
    const b = hd[(y * 9 + x + 1) * 4] + hd[(y * 9 + x + 1) * 4 + 1] + hd[(y * 9 + x + 1) * 4 + 2];
    const bit = a > b ? 1 : 0, k = y * 8 + x;
    if (k < 32) lo |= bit << k; else hi |= bit << (k - 32);
  }
  return { score: 0.45 * sharp + 0.2 * bScore + 0.15 * cScore + 0.2 * sScore, sat, bright: mean, hash: [hi >>> 0, lo >>> 0] };
}

export function hamming(a, b) {
  let x = (a[0] ^ b[0]) >>> 0, y = (a[1] ^ b[1]) >>> 0, n = 0;
  while (x) { n += x & 1; x >>>= 1; } while (y) { n += y & 1; y >>>= 1; }
  return n;
}

// ---------- full-size decode, only for picked photos
export async function loadFull(p) {
  if (p.canvas) return p.canvas;
  const wide = p.w >= p.h;
  let bmp;
  try { bmp = await createImageBitmap(p.file, wide ? { resizeWidth: FULL, resizeQuality: 'high' } : { resizeHeight: FULL, resizeQuality: 'high' }); }
  catch {
    try { bmp = await createImageBitmap(p.file); }
    catch (err) {
      if (/hei[cf]/i.test(p.file.type + p.name)) bmp = await createImageBitmap(await heicToJpeg(p.file)); else throw err;
    }
  }
  const s = Math.min(1, FULL / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  p.canvas = c; p.w = c.width; p.h = c.height;
  return c;
}

function dateFromName(name) {
  const m = name.match(/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], 12);
}

let heicLib;
async function heicToJpeg(file) {
  if (!heicLib) {
    await new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
      s.onload = res; s.onerror = () => rej(new Error('heic helper failed to load'));
      document.head.appendChild(s);
    });
    heicLib = window.heic2any;
  }
  const out = await heicLib({ blob: file, toType: 'image/jpeg', quality: 0.8 });
  return Array.isArray(out) ? out[0] : out;
}

// ---------- tiny EXIF reader: capture date + GPS
async function readMeta(file) {
  const meta = {};
  if (!/jpe?g/i.test(file.type + file.name)) return meta;
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer());
    if (v.getUint16(0) !== 0xFFD8) return meta;
    let off = 2;
    while (off < v.byteLength - 4) {
      const marker = v.getUint16(off); off += 2;
      if (marker === 0xFFE1) {
        if (v.getUint32(off + 2) === 0x45786966) return parseTiff(v, off + 8);
        off += v.getUint16(off);
      } else if ((marker & 0xFF00) === 0xFF00 && marker !== 0xFFDA) off += v.getUint16(off);
      else break;
    }
  } catch { /* no exif, fine */ }
  return meta;
}

function parseTiff(v, base) {
  const little = v.getUint16(base) === 0x4949;
  const g16 = o => v.getUint16(o, little), g32 = o => v.getUint32(o, little);
  const readStr = e => {
    const count = g32(e + 4), off = count > 4 ? base + g32(e + 8) : e + 8;
    let s = ''; for (let i = 0; i < count - 1; i++) s += String.fromCharCode(v.getUint8(off + i));
    return s;
  };
  const rat3 = e => {
    const o = base + g32(e + 8); const r = i => g32(o + i * 8) / (g32(o + i * 8 + 4) || 1);
    return r(0) + r(1) / 60 + r(2) / 3600;
  };
  const ifd0 = base + g32(base + 4);
  let exifPtr = 0, gpsPtr = 0, modified = null, original = null;
  const n = g16(ifd0);
  for (let i = 0; i < n; i++) {
    const e = ifd0 + 2 + i * 12, tag = g16(e);
    if (tag === 0x8769) exifPtr = g32(e + 8);
    if (tag === 0x8825) gpsPtr = g32(e + 8);
    if (tag === 0x0132) modified = readStr(e);
  }
  if (exifPtr) {
    const p = base + exifPtr, m = g16(p);
    for (let i = 0; i < m; i++) {
      const e = p + 2 + i * 12, tag = g16(e);
      if (tag === 0x9003 || (tag === 0x9004 && !original)) original = readStr(e);
    }
  }
  const meta = {};
  const s = original || modified;
  const m = s && s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (m && +m[1] >= 1990) { const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]); if (!isNaN(d)) meta.date = d; }
  if (gpsPtr) {
    try {
      const p = base + gpsPtr, k = g16(p); let latRef = 'N', lonRef = 'E', lat = null, lon = null;
      for (let i = 0; i < k; i++) {
        const e = p + 2 + i * 12, tag = g16(e);
        if (tag === 1) latRef = String.fromCharCode(v.getUint8(e + 8));
        if (tag === 3) lonRef = String.fromCharCode(v.getUint8(e + 8));
        if (tag === 2) lat = rat3(e);
        if (tag === 4) lon = rat3(e);
      }
      if (lat != null && lon != null && (lat || lon)) meta.gps = [latRef === 'S' ? -lat : lat, lonRef === 'W' ? -lon : lon];
    } catch { /* ignore */ }
  }
  return meta;
}

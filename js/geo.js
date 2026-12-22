// Optional: turn a chapter's photo GPS into a place name ("Goa", "Jaipur") using OpenStreetMap's Nominatim.
// Only runs if the user switches it on; coordinates are rounded to ~1 km before leaving the device.
const cache = new Map();
let last = 0;

async function placeFor(lat, lon) {
  const key = lat.toFixed(2) + ',' + lon.toFixed(2);
  if (cache.has(key)) return cache.get(key);
  const wait = 1150 - (Date.now() - last);       // Nominatim asks for max 1 request / second
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  last = Date.now();
  let name = null;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=en&lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`);
    if (r.ok) {
      const a = (await r.json()).address || {};
      name = a.city || a.town || a.village || a.suburb || a.county || a.state_district || a.state || null;
    }
  } catch { /* offline: no place names, dates are used instead */ }
  cache.set(key, name);
  return name;
}

const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

export async function namePlaces(chapters, onEach) {
  for (const ch of chapters) {
    const pts = ch.photos.filter(p => p.gps);
    if (!pts.length || pts.length < Math.max(1, ch.photos.length * 0.4)) continue;
    const name = await placeFor(median(pts.map(p => p.gps[0])), median(pts.map(p => p.gps[1])));
    if (name) { ch.place = name; ch.title = name.toLowerCase(); ch.sub = ch.dateTitle; ch.emoji = '📍'; onEach?.(ch); }
  }
}

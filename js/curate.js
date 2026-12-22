// Smart picking (no AI): drop screenshots/blurry/dark shots, merge near-duplicates,
// find "events" from gaps in time, then choose the best + most varied photos from each event.
import { MONTHS, MONTH_EMOJI, clamp } from './util.js';
import { hamming } from './photos.js';

const DAY = 864e5;
export const MAX_PICKS = 80;

// cut a date-sorted list into K chapters at the biggest time gaps, then absorb tiny ones
function segmentByGaps(sorted, K) {
  if (sorted.length <= 1) return [sorted.slice()];
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) gaps.push({ i, g: sorted[i].date - sorted[i - 1].date });
  // real "events" are separated by a day and a half or more; only fall back to smaller gaps if a dense gallery has too few
  const ranked = gaps.filter(x => x.g >= 6 * 3600e3).sort((a, b) => b.g - a.g);
  const big = ranked.filter(x => x.g >= 36 * 3600e3).slice(0, Math.max(0, K - 1));
  const need = Math.min(Math.max(0, K - 1), 3);
  const cutList = big.length >= need ? big : ranked.slice(0, need);
  const cuts = cutList.map(x => x.i).sort((a, b) => a - b);
  const out = []; let s = 0;
  for (const c of cuts) { out.push(sorted.slice(s, c)); s = c; }
  out.push(sorted.slice(s));
  const minSize = sorted.length >= 12 ? 3 : 2;
  while (out.length > 1) {
    let idx = -1, small = Infinity;
    out.forEach((c, i) => { if (c.length < minSize && c.length < small) { small = c.length; idx = i; } });
    if (idx < 0) break;
    const left = idx > 0 ? out[idx][0].date - out[idx - 1][out[idx - 1].length - 1].date : Infinity;
    const right = idx < out.length - 1 ? out[idx + 1][0].date - out[idx][out[idx].length - 1].date : Infinity;
    if (left === Infinity && right === Infinity) break;
    if (left <= right) { out[idx - 1] = out[idx - 1].concat(out[idx]); out.splice(idx, 1); }
    else { out[idx + 1] = out[idx].concat(out[idx + 1]); out.splice(idx, 1); }
  }
  return out;
}

function titleFor(a, b) {
  const same = a.toDateString() === b.toDateString();
  const m1 = MONTHS[a.getMonth()], m2 = MONTHS[b.getMonth()];
  if (same) return { title: `${m1} ${a.getDate()}`, sub: 'one day' };
  const days = Math.round((b - a) / DAY) + 1;
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    if (days <= 4) return { title: `${m1} ${a.getDate()}–${b.getDate()}`, sub: `${days} ${days === 1 ? 'day' : 'days'}` };
    const mid = (a.getDate() + b.getDate()) / 2;
    const part = days > 20 ? 'all of' : mid <= 10 ? 'early' : mid <= 20 ? 'mid' : 'late';
    return { title: `${part} ${m1}`, sub: `${m1.slice(0, 3)} ${a.getDate()}–${b.getDate()}` };
  }
  return { title: `${m1.slice(0, 3)} → ${m2.slice(0, 3)}`, sub: `${days} ${days === 1 ? 'day' : 'days'}` };
}

// turn picked photos into story chapters; `pool` (all candidates) tells us how busy each stretch really was
export function groupChapters(picks, pool = picks) {
  const sorted = [...picks].sort((a, b) => a.date - b.date);
  if (!sorted.length) return [];
  const K = clamp(Math.round(sorted.length / 5), 1, 9);
  return segmentByGaps(sorted, K).map((photos, i) => {
    const start = photos[0].date, end = photos[photos.length - 1].date;
    const span = Math.max(1, (end - start) / DAY + 1);
    const inRange = pool.filter(p => p.date >= start && p.date <= new Date(+end + DAY)).length || photos.length;
    const perDay = inRange / span;
    const sat = photos.reduce((s, p) => s + p.sat, 0) / photos.length;
    const energy = 0.6 * clamp(Math.log2(1 + perDay) / 3.5, 0, 1) + 0.4 * clamp(sat / 0.3, 0, 1);
    const mood = energy > 0.68 ? 'energetic' : energy < 0.42 ? 'calm' : 'normal';
    const t = titleFor(start, end);
    const mid = new Date((+start + +end) / 2);
    const hero = photos.reduce((a, b) => (b.score > a.score ? b : a));
    photos.forEach(p => { p.chapter = i; });
    return { index: i, photos, start, end, mood, energy, hero, dateTitle: t.title, dateSub: t.sub, title: t.title, sub: t.sub, emoji: MONTH_EMOJI[mid.getMonth()], place: null };
  });
}

function pickFrom(ch, n) {
  const byScore = [...ch].sort((a, b) => b.score - a.score), sel = [];
  for (const p of byScore) {
    if (sel.length >= n) break;
    if (sel.every(q => hamming(p.hash, q.hash) > 12 && Math.abs(p.date - q.date) > 90e3)) sel.push(p);
  }
  for (const p of byScore) { if (sel.length >= n) break; if (!sel.includes(p)) sel.push(p); }
  return sel;
}

export function curate(pool, { target = 40 } = {}) {
  target = clamp(target, 6, MAX_PICKS);
  const sorted = [...pool].sort((a, b) => a.date - b.date);
  if (!sorted.length) return { picks: [], chapters: [] };

  let usable = sorted.filter(p => !p.screenshot);
  if (usable.length < Math.min(8, sorted.length)) usable = sorted;

  // quality floor: only cut the weakest 15% when we have plenty to choose from
  const sc = usable.map(p => p.score).sort((a, b) => a - b);
  const floor = sc[Math.floor(sc.length * 0.15)];
  const good = usable.length > target * 1.5 ? usable.filter(p => p.score >= floor) : usable;

  // near-duplicates (bursts / same shot twice): keep the better one
  const kept = [];
  for (const p of good) {
    let dup = -1;
    for (let j = kept.length - 1; j >= 0 && j >= kept.length - 40; j--) {
      const q = kept[j], dt = Math.abs(p.date - q.date), hd = hamming(p.hash, q.hash);
      if ((hd <= 9 && dt < 30 * 60e3) || (hd <= 4 && dt < 3 * DAY)) { dup = j; break; }
    }
    if (dup < 0) kept.push(p); else if (p.score > kept[dup].score) kept[dup] = p;
  }
  kept.sort((a, b) => a.date - b.date);

  let picks;
  if (kept.length <= target) picks = kept;
  else {
    // events from time gaps; every event gets a fair (square-root) share so one big party doesn't eat the reel
    const K = clamp(Math.round(target / 5), 2, 9);
    const chs = segmentByGaps(kept, K);
    const w = chs.map(c => Math.sqrt(c.length)), W = w.reduce((a, b) => a + b, 0);
    const counts = chs.map((c, i) => Math.min(c.length, Math.max(2, Math.round(target * w[i] / W))));
    let total = counts.reduce((a, b) => a + b, 0);
    while (total > target) {
      let bi = -1; counts.forEach((c, i) => { if (c > 2 && (bi < 0 || counts[i] > counts[bi])) bi = i; });
      if (bi < 0) break; counts[bi]--; total--;
    }
    while (total < target) {
      let bi = -1; chs.forEach((c, i) => { if (c.length > counts[i] && (bi < 0 || w[i] / (counts[i] + 1) > w[bi] / (counts[bi] + 1))) bi = i; });
      if (bi < 0) break; counts[bi]++; total++;
    }
    picks = chs.flatMap((c, i) => pickFrom(c, counts[i]));
  }
  picks.sort((a, b) => a.date - b.date);
  return { picks, chapters: groupChapters(picks, sorted) };
}

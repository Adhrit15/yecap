import { S, active, candidates, usingAllYears } from './state.js';
import { scanFiles, loadFull, fileKey } from './photos.js';
import { curate, groupChapters, MAX_PICKS } from './curate.js';
import { namePlaces } from './geo.js';
import { Player, buildTimeline, THEME_LIST } from './reel.js';
import { TRACKS, startMusic, decodeCustom } from './music.js';
import { analyzeBeats } from './beats.js';
import { findSongs, loadBuffer } from './songs.js';
import { drawCollage, LAYOUTS, randomSeed } from './collage.js';
import { createMemeMaker } from './memes.js';
import { generateCards } from './cards.js';
import { createSongPicker } from './songui.js';
import { PALETTES, MONTHS, downloadCanvas } from './util.js';

const $ = id => document.getElementById(id);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ------------------------------------------------------------ fonts + bg */
const fontsReady = Promise.all(['700 40px Fredoka', '400 40px Fredoka', '700 40px Caveat', '400 40px Anton', '400 40px Pacifico', '400 40px VT323']
  .map(x => document.fonts.load(x).catch(() => {}))).then(() => {});

(function floaties() {
  const box = $('floaties'), em = ['🍓', '✨', '💖', '🌸', '⭐', '🎀', '🧸', '🦋', '☁️', '🍒'];
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('span');
    s.textContent = em[i % em.length];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.fontSize = 18 + Math.random() * 30 + 'px';
    s.style.animationDuration = 16 + Math.random() * 20 + 's';
    s.style.animationDelay = -Math.random() * 30 + 's';
    box.appendChild(s);
  }
})();

function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms);
}
function busy(text, frac) {
  $('loading').hidden = false;
  $('loadingText').textContent = text;
  $('loadingBar').style.width = ((frac ?? 0) * 100) + '%';
}
const idle = () => { $('loading').hidden = true; };

function confetti() {
  const c = $('confetti'), g = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const em = ['💖', '✨', '🌸', '⭐', '🎀', '🍓', '🎉'];
  const ps = Array.from({ length: 60 }, () => ({ x: Math.random() * c.width, y: -40 - Math.random() * 300, vy: 3 + Math.random() * 5, vx: (Math.random() - 0.5) * 3, r: Math.random() * 6, s: 22 + Math.random() * 22, e: em[Math.floor(Math.random() * em.length)] }));
  let n = 0;
  (function tick() {
    g.clearRect(0, 0, c.width, c.height);
    ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.r += 0.05; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.font = `${p.s}px serif`; g.fillText(p.e, 0, 0); g.restore(); });
    if (++n < 170) requestAnimationFrame(tick); else g.clearRect(0, 0, c.width, c.height);
  })();
}

/* ------------------------------------------------------------ welcome + loading a gallery */
const yearSel = $('yearInput'), thisYear = new Date().getFullYear();
for (let y = thisYear; y >= thisYear - 5; y--) yearSel.add(new Option(y, y));
S.year = thisYear;
yearSel.value = thisYear;

// folder picking only makes sense with a mouse; phones can't pick folders in a web page
if (matchMedia('(pointer: fine)').matches) $('pickFolderBtn').hidden = false;
function pickStatus(msg) { $('pickStatus').textContent = msg; }
const pickerLabels = { pickBtn: 'photo picker', pickFilesBtn: 'file browser', pickFolderBtn: 'folder picker', batchMore: 'photo picker', batchMore2: 'file browser', addMoreBtn: 'photo picker', addFilesBtn: 'file browser' };
// Chrome can take ~10s to hand over 400+ photos after "done", during which the page would look frozen.
// So: remember the chooser was opened, and the moment the user comes back show a "reading" screen.
let chooserOpen = false, readingTimer = 0;
const READING = 'reading your selection… 📖\nbig picks take a few seconds — please don\'t pick again!';
function showReading() { busy(READING, 0.08); $('loading').classList.add('reading'); clearTimeout(readingTimer); readingTimer = setTimeout(stopReading, 40000); }
function stopReading() { clearTimeout(readingTimer); $('loading').classList.remove('reading'); if ($('loadingText').textContent === READING) idle(); }
for (const [id, name] of Object.entries(pickerLabels)) $(id).addEventListener('click', () => { chooserOpen = true; pickStatus(`opening the ${name}… 📂 (if nothing opens, try opening this link in Chrome itself)`); });
const backFromChooser = () => { if (chooserOpen && !document.hidden) { chooserOpen = false; showReading(); } };
addEventListener('focus', () => setTimeout(backFromChooser, 150));
document.addEventListener('visibilitychange', () => setTimeout(backFromChooser, 150));
for (const id of ['fileInput', 'fileInput2', 'folderInput']) {
  $(id).onchange = e => {
    chooserOpen = false;
    showReading();
    const list = [...e.target.files]; e.target.value = '';
    pickStatus(list.length ? `received ${list.length} file${list.length > 1 ? 's' : ''} ✅ reading them…` : 'the chooser closed with nothing selected');
    if (!list.length) stopReading();
    // let the "reading" screen paint before the heavy work starts
    requestAnimationFrame(() => setTimeout(async () => { clearTimeout(readingTimer); try { await handleFiles(list); } finally { stopReading(); } }, 30));
  };
  $(id).addEventListener('cancel', () => { chooserOpen = false; stopReading(); pickStatus('you closed the chooser without picking anything 🤔'); });
}

// in-app browsers (Instagram, WhatsApp, Facebook, Snapchat, Line...) often break file pickers + video saving
if (/Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Snapchat|Line\/|MicroMessenger|GSA\//i.test(navigator.userAgent)) $('inApp').hidden = false;
$('copyLink').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); toast('link copied — paste it in Chrome or Safari 💖', 4000); }
  catch { prompt('copy this link and open it in Chrome or Safari:', location.href); }
};
$('batchGo').onclick = async () => {
  S.name = $('nameInput').value.trim() || S.name;
  S.year = +yearSel.value || S.year;
  busy('picking your best moments… ✨', 0.3);
  await recurate(); idle();
  if (!active().length) return toast("couldn't read those photos 🥺");
  openStudio();
  toast(`${S.all.length} scanned → ${S.picked.size} best picked 💖`, 3500);
};
const drop = $('drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => handleFiles([...e.dataTransfer.files]));
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { if (!drop.contains(e.target)) { e.preventDefault(); if ($('studio').classList.contains('active')) handleFiles([...e.dataTransfer.files]); } });

async function handleFiles(files) {
  if (!files.length) return toast('nothing was selected 🤔 — try again', 3500);
  const known = new Set(S.all.map(p => p.key));
  const isImg = f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|gif|avif)$/i.test(f.name);
  const imgs = files.filter(isImg);
  if (!imgs.length) return toast(`got ${files.length} file${files.length > 1 ? 's' : ''} but none look like photos (${files[0].name.slice(0, 28)}) 🥺`, 5000);
  files = imgs.filter(f => !known.has(fileKey(f)));
  if (!files.length) return toast(`those ${imgs.length} photos are already added ✅ — pick different ones`, 4000);
  S.name = $('nameInput').value.trim() || S.name;
  S.year = +yearSel.value || S.year;
  busy('scanning your gallery… 0/' + files.length, 0);
  const t0 = performance.now();
  const done = await scanFiles(files, (i, n) => {
    const eta = i > 5 ? Math.round((performance.now() - t0) / i * (n - i) / 1000) : null;
    busy(`finding your best moments… ${i}/${n}${eta > 8 ? ` · ~${eta}s left` : ''}`, i / n);
  });
  await fontsReady;
  if (!done.length) { idle(); return toast("couldn't read those photos 🥺 try jpg/png"); }
  S.all.push(...done);
  if (!$('studio').classList.contains('active')) {
    // still on the welcome screen: keep collecting batches until they say go
    idle();
    $('batchBar').hidden = false;
    $('batchText').textContent = `✓ ${S.all.length} photos ready${done.length < files.length ? ` (${files.length - done.length} couldn't be read)` : ''}`;
    $('batchBar').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  await recurate();
  idle();
  toast(`${S.all.length} scanned → ${S.picked.size} best picked 💖`, 3500);
}

// pick the best photos for me
async function recurate() {
  const { picks, chapters } = curate(candidates(), { target: S.target });
  S.picked = new Set(picks.map(p => p.id));
  S.chapters = chapters;
  await settle();
}
// picks were edited by hand
async function regroup() {
  S.chapters = groupChapters(S.all.filter(p => S.picked.has(p.id)), candidates());
  await settle();
}
let placeToken = 0;
async function settle() {
  S.all.forEach(p => { if (!S.picked.has(p.id)) p.canvas = null; });
  const need = S.all.filter(p => S.picked.has(p.id) && !p.canvas);
  let n = 0;
  const queue = [...need];
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
    while (queue.length) {
      const p = queue.shift();
      try { await loadFull(p); } catch (e) { console.warn('could not load', p.name, e); S.picked.delete(p.id); }
      busy(`polishing your picks… ${++n}/${need.length}`, n / need.length);
    }
  }));
  if (need.some(p => !S.picked.has(p.id))) { S.chapters = groupChapters(S.all.filter(p => S.picked.has(p.id)), candidates()); }
  if (S.mix && S.chapters.length) await buildMix();
  if ($('studio').classList.contains('active')) renderTab();
  if (S.place) {
    const tok = ++placeToken;
    namePlaces(S.chapters, () => { if (tok === placeToken && tab === 'reel') rebuildReel(); });
  }
}

/* ------------------------------------------------------------ studio shell */
function openStudio() {
  $('welcome').classList.remove('active'); $('studio').classList.add('active');
  $('studioHello').textContent = S.name ? `· hi ${S.name} 💕` : '';
  renderTab();
}

$('startOverBtn').onclick = () => {
  if (!confirm('start over? your photos will be cleared from this page (nothing is saved anywhere).')) return;
  player.stop(); S.all = []; S.picked = new Set(); S.chapters = []; mixData = null; $('batchBar').hidden = true;
  $('studio').classList.remove('active'); $('welcome').classList.add('active');
};

let tab = 'reel';
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  setTab(b.dataset.tab);
});
function setTab(t) {
  if (tab === 'reel' && t !== 'reel') { player.stop(); setPlayLabel(); }
  if (tab === 'music' && t !== 'music') songs.hide();
  tab = t;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.panel').forEach(p => p.classList.toggle('on', p.id === 'tab-' + t));
  renderTab();
}
function renderTab() {
  ({ reel: rebuildReel, collage: renderCollage, memes: () => memes.refresh(), cards: renderCards, music: () => songs.onShow(), photos: renderPhotos })[tab]?.();
}

/* ------------------------------------------------------------ music state */
let music = { type: 'synth', id: 'pastel' };      // synth | song | none
let customSong = null, actx = null;               // customSong: {name, buffer, song?}
let mixData = null;                               // {sig, items:[{song, buffer}]} one per chapter
let reelSel = { type: 'synth', id: 'pastel' };    // what the audio engine plays for the current timeline

function getCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

const songs = createSongPicker({
  getCtx, toast,
  onUse: (song, buffer) => {
    customSong = { name: `${song.title} — ${song.artist}`, buffer, song };
    music = { type: 'song' };
    if (S.mix) { S.mix = false; $('optMix').checked = false; }
    renderMusicChips(); updateSongBar();
    if (tab === 'reel') rebuildReel();
  },
});
function updateSongBar() {
  const mixOn = S.mix && mixData;
  $('songBarText').textContent = mixOn
    ? '🎶 mix: ' + mixData.items.map(i => i.song.title).join(' → ')
    : customSong?.song ? `${customSong.song.title} — ${customSong.song.artist}` : customSong ? `${customSong.name} (your upload)` : 'no song yet — your reel uses a built-in tune';
}
$('songBarShuffle').onclick = async () => { await songs.autoPick(); };
$('songBarChange').onclick = () => setTab('music');

$('songInput').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const buffer = await decodeCustom(getCtx(), file);
    customSong = { name: file.name.replace(/\.[^.]+$/, ''), buffer };
    music = { type: 'song' }; if (S.mix) { S.mix = false; $('optMix').checked = false; }
    renderMusicChips(); updateSongBar(); rebuildReel(); toast('using your song 🎵');
  } catch { toast("couldn't read that song 🥺 try mp3 or m4a"); }
  e.target.value = '';
};

/* ------------------------------------------------------------ mix: a different song for every chapter */
const sigOf = chs => chs.map(c => c.photos.length + ':' + +c.start).join(',');
async function buildMix() {
  const chs = S.chapters; if (!chs.length) return;
  const sig = sigOf(chs);
  if (mixData && mixData.sig === sig) return;
  const { lang, vibe } = songs.prefs();
  const moodVibe = { calm: 'chill', energetic: 'party', normal: vibe };
  busy('mixing a song for every chapter… 🎶', 0.2);
  try {
    const pools = {};
    for (const mood of new Set(chs.map(c => c.mood))) pools[mood] = await findSongs({ lang, vibe: moodVibe[mood] });
    const any = Object.values(pools).flat();
    const used = new Set(), items = [];
    for (const ch of chs) {
      const pool = (pools[ch.mood] || []).filter(x => !used.has(x.id));
      const top = (pool.length ? pool : any).slice(0, 8);
      const song = top[Math.floor(Math.random() * top.length)];
      if (!song) throw new Error('no songs');
      used.add(song.id); items.push({ song });
    }
    let n = 0;
    await Promise.all(items.map(async it => { it.buffer = await loadBuffer(getCtx(), it.song); busy('mixing a song for every chapter… 🎶', 0.3 + 0.7 * (++n / items.length)); }));
    mixData = { sig, items };
  } catch (e) {
    console.warn(e);
    toast("couldn't build the mix 🥺 (check internet) — using one song", 3500);
    S.mix = false; $('optMix').checked = false; mixData = null;
  }
  updateSongBar();
}

/* ------------------------------------------------------------ reel */
const reelCanvas = $('reelCanvas');
const player = new Player(reelCanvas);
player.onTick = t => { $('reelBar').style.width = (t / player.tl.total * 100) + '%'; };
const reel = { theme: 'scrapbook', pace: 0.45, monthCards: true, auto: true };

$('themeChips').innerHTML = THEME_LIST.map(t => `<button class="chip ${t.id === reel.theme ? 'on' : ''}" data-id="${t.id}">${t.emoji} ${t.name}</button>`).join('');
$('themeChips').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  reel.theme = b.dataset.id; player.theme = reel.theme;
  $$('#themeChips .chip').forEach(c => c.classList.toggle('on', c === b));
  if (!player.playing) player.draw();
};

function renderMusicChips() {
  $('musicChips').innerHTML = TRACKS.map(t => `<button class="chip ${music.type === 'synth' && music.id === t.id ? 'on' : ''}" data-id="${t.id}">${t.emoji} ${t.name}</button>`).join('')
    + (customSong ? `<button class="chip ${music.type === 'song' ? 'on' : ''}" data-id="custom">🎵 ${escapeHtml(customSong.name.slice(0, 18))}</button>` : '')
    + `<button class="chip ${music.type === 'none' ? 'on' : ''}" data-id="none">🔇 no music</button>`;
}
renderMusicChips();
$('musicChips').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.id;
  music = id === 'none' ? { type: 'none' } : id === 'custom' ? { type: 'song' } : { type: 'synth', id };
  if (S.mix) { S.mix = false; $('optMix').checked = false; }
  renderMusicChips(); updateSongBar();
  rebuildReel();
  if (id !== 'none') startPlay(0);
};

// toggles
const bind = (id, fn) => { $(id).onchange = e => fn(e.target.checked); };
$('paceRange').oninput = e => { reel.pace = +e.target.value; rebuildReel(); };
bind('optMonth', v => { reel.monthCards = v; rebuildReel(); });
bind('optCaps', v => { reel.auto = v; rebuildReel(); });
bind('optStory', v => { S.story = v; rebuildReel(); });
bind('optBeat', v => { S.beat = v; rebuildReel(); });
bind('optMix', async v => {
  S.mix = v;
  if (v) { await buildMix(); idle(); } else { updateSongBar(); }
  rebuildReel();
  if (v && S.mix) startPlay(0);
});
bind('optPlace', async v => {
  S.place = v; placeToken++;
  if (v) { toast('looking up place names… 📍 (only works for photos that have location)', 4000); await regroup(); idle(); }
  else { await regroup(); idle(); }
});

// work out beats / cues for the current music + chapters
function planMusic() {
  const chs = S.chapters;
  if (S.mix && mixData && mixData.sig === sigOf(chs)) {
    const cues = mixData.items.map(it => { const an = analyzeBeats(it.buffer); return { period: an.period, first: an.first, buffer: it.buffer, bpm: an.bpm }; });
    return { mode: 'mix', cues };
  }
  if (music.type === 'song' && customSong) {
    const an = analyzeBeats(customSong.buffer);
    return { mode: 'song', an, beat: S.beat ? { period: an.period, first: an.first } : null, bpm: an.bpm };
  }
  if (music.type === 'synth') {
    const tr = TRACKS.find(t => t.id === music.id) || TRACKS[0];
    return { mode: 'synth', beat: S.beat ? { period: 60 / tr.bpm, first: 0 } : null, bpm: tr.bpm };
  }
  return { mode: 'none', beat: null };
}

function rebuildReel() {
  const photos = active();
  if (!photos.length) return;
  player.stop();
  const plan = planMusic();
  const story = S.story && S.chapters.length > 0;
  const o = {
    ...reel, name: S.name, year: S.year, story, chapters: S.chapters,
    beat: plan.beat || null,
    cues: plan.mode === 'mix' ? plan.cues : null,
    noSnap: plan.mode === 'mix' && !S.beat,
  };
  const tl = buildTimeline(photos, o);
  // what the audio engine should play for this exact timeline
  if (plan.mode === 'synth') reelSel = { type: 'synth', id: music.id };
  else if (plan.mode === 'none') reelSel = { type: 'none' };
  else if (plan.mode === 'song') reelSel = { type: 'score', cues: [{ t0: 0, t1: tl.total, buffer: customSong.buffer, bo: S.beat ? plan.an.first : 0, period: plan.an.period }] };
  else reelSel = { type: 'score', cues: tl.spans.map(sp => ({ t0: sp.t0, t1: sp.t1, buffer: sp.cue.buffer, bo: sp.cue.first, period: sp.cue.period })) };
  player.theme = reel.theme;
  player.setTimeline(tl);
  $('reelBar').style.width = '0%';
  setPlayLabel();
  $('optMonth').disabled = story; $('optMonth').parentElement.classList.toggle('off', story);
  $('optMix').disabled = S.chapters.length < 2; $('optMix').parentElement.classList.toggle('off', S.chapters.length < 2);
  const bits = [];
  if (story) bits.push(`${new Set(tl.segs.filter(s => s.type === 'chapter').map(s => s.num)).size} chapters`);
  bits.push(tl.used === tl.of ? `${tl.of} photos` : `${tl.used} of ${tl.of} photos`);
  bits.push(`${Math.round(tl.total)}s`);
  if (S.beat && plan.mode === 'mix') bits.push('cuts on the beat · a song per chapter');
  else if (plan.bpm && S.beat) bits.push(`cuts on the beat · ${Math.round(plan.bpm)} bpm`);
  if (usingAllYears() && S.all.some(p => p.date.getFullYear() !== S.year)) bits.push('includes other years');
  $('reelNote').textContent = bits.join(' · ');
  renderOutline(tl, story);
}
function renderOutline(tl, story) {
  const box = $('storyOutline');
  if (!story) { box.innerHTML = ''; return; }
  const moods = { calm: '☁️', normal: '🌷', energetic: '⚡' };
  box.innerHTML = '<h3>story</h3>' + tl.segs.filter(s => s.type === 'chapter').map(s =>
    `<span class="ch-chip">${s.num}. ${escapeHtml(s.ch.title)} ${moods[s.ch.mood]}${mixData && S.mix ? ' 🎵' : ''}</span>`).join('');
}

function audioFor() { return { start: off => { const c = getCtx(); return startMusic(c, c.destination, reelSel, { offset: off, dur: Math.max(1, player.tl.total - off) }); } }; }
function startPlay(from = 0) {
  player.play(from, { audio: audioFor(), onEnd: () => setPlayLabel() });
  setPlayLabel();
}
function setPlayLabel() { $('playBtn').textContent = player.playing ? '⏸ pause' : '▶ play'; }
$('playBtn').onclick = () => {
  getCtx();
  if (player.playing) { player.stop(); setPlayLabel(); } else startPlay(player.t);
};
reelCanvas.onclick = () => $('playBtn').click();

function pickMime() {
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}
$('saveReelBtn').onclick = async () => {
  if (!player.tl) return;
  if (!window.MediaRecorder || !reelCanvas.captureStream) return toast('this browser can\'t record video — try Chrome or Safari 17+ 🥺', 4000);
  player.stop(); setPlayLabel();
  const mime = pickMime();
  const stream = reelCanvas.captureStream(30);
  const ex = new (window.AudioContext || window.webkitAudioContext)();
  await ex.resume();
  const dest = ex.createMediaStreamDestination();
  dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  let rec;
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 160000 } : undefined); }
  catch { rec = new MediaRecorder(stream); }
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    ex.close(); player.onTick = tickBar;
    showResult(chunks, rec.mimeType || mime, `yecap-${S.year}`);
  };
  $('recording').hidden = false; $('recBar').style.width = '0%';
  player.onTick = t => { tickBar(t); $('recBar').style.width = (t / player.tl.total * 100) + '%'; };
  player.t = 0; player.draw();
  rec.start(250);
  player.play(0, {
    audio: { start: off => startMusic(ex, dest, reelSel, { offset: off, dur: player.tl.total - off }) },
    onEnd: () => setTimeout(() => rec.state !== 'inactive' && rec.stop(), 600),
  });
};
function showResult(chunks, mimeType, base) {
  $('recording').hidden = true;
  const type = (mimeType || 'video/webm').split(';')[0];
  const blob = new Blob(chunks, { type });
  const url = URL.createObjectURL(blob), ext = type.includes('mp4') ? 'mp4' : 'webm';
  $('resultVideo').src = url;
  const a = $('resultDownload'); a.href = url; a.download = `${base}.${ext}`;
  $('resultNote').textContent = ext === 'webm' ? 'tip: this browser saves .webm — Chrome on desktop/Android plays it everywhere; for Instagram use Safari or convert it.' : 'on iPhone: tap download, then "save to photos" from the share sheet.';
  $('result').hidden = false; confetti();
  $('resultVideo').play().catch(() => {});
}

// turn any still image (collage / meme / card) into a short video with the chosen song
async function exportStill(src, base) {
  if (!customSong) { toast('pick a song first 🎵', 3000); setTab('music'); return; }
  if (!window.MediaRecorder) return toast("this browser can't record video 🥺", 4000);
  const dur = 12, sc = Math.min(1, 1080 / src.width);
  const w = Math.round(src.width * sc / 2) * 2, h = Math.round(src.height * sc / 2) * 2;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(c);
  const g = c.getContext('2d');
  const mime = pickMime(), stream = c.captureStream(30);
  const ex = new (window.AudioContext || window.webkitAudioContext)(); await ex.resume();
  const dest = ex.createMediaStreamDestination(); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  let rec; try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5e6 } : undefined); } catch { rec = new MediaRecorder(stream); }
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => { ex.close(); c.remove(); showResult(chunks, rec.mimeType || mime, base); };
  $('recording').hidden = false; $('recBar').style.width = '0%';
  const an = analyzeBeats(customSong.buffer);
  const handle = startMusic(ex, dest, { type: 'score', cues: [{ t0: 0, t1: dur, buffer: customSong.buffer, bo: an.first, period: an.period }] }, { offset: 0, dur });
  rec.start(250);
  const t0 = performance.now();
  (function frame(now) {
    const t = (now - t0) / 1000, k = Math.min(1, t / dur);
    const beatPh = ((t % an.period) / an.period), pulse = Math.pow(Math.max(0, 1 - beatPh * 4), 2);   // little thump on the beat
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); const z = 1 + 0.05 * k + 0.012 * pulse; g.scale(z, z);
    g.translate(-w / 2 - Math.sin(k * 3) * w * 0.008, -h / 2); g.drawImage(src, 0, 0, w, h); g.restore();
    const fade = Math.min(1, t / 0.4, (dur - t) / 0.4);
    if (fade < 1) { g.fillStyle = `rgba(255,255,255,${1 - Math.max(0, fade)})`; g.fillRect(0, 0, w, h); }
    $('recBar').style.width = (k * 100) + '%';
    if (t < dur) requestAnimationFrame(frame); else { handle.stop(); setTimeout(() => rec.state !== 'inactive' && rec.stop(), 400); }
  })(t0);
}
$('collageVideo').onclick = () => exportStill($('collageCanvas'), `yecap-collage-${S.year}`);
$('memeVideo').onclick = () => exportStill($('memeCanvas'), 'yecap-meme');

function tickBar(t) { $('reelBar').style.width = (t / player.tl.total * 100) + '%'; }
$('resultClose').onclick = () => { $('result').hidden = true; $('resultVideo').pause(); };

/* ------------------------------------------------------------ collage */
const col = { layout: 'monthly', palette: 0, size: 'post', seed: 7, title: '' };
$('collageLayouts').innerHTML = LAYOUTS.map(l => `<button class="chip ${l.id === col.layout ? 'on' : ''}" data-id="${l.id}">${l.emoji} ${l.name}</button>`).join('');
$('collagePalettes').innerHTML = PALETTES.map((p, i) => `<button class="swatch ${i === col.palette ? 'on' : ''}" data-i="${i}" title="${p.name}" style="background:${p.accent}"></button>`).join('');
$('collageLayouts').onclick = e => { const b = e.target.closest('button'); if (!b) return; col.layout = b.dataset.id; $$('#collageLayouts .chip').forEach(c => c.classList.toggle('on', c === b)); renderCollage(); };
$('collagePalettes').onclick = e => { const b = e.target.closest('button'); if (!b) return; col.palette = +b.dataset.i; $$('#collagePalettes .swatch').forEach(c => c.classList.toggle('on', c === b)); renderCollage(); };
$('collageSizes').onclick = e => { const b = e.target.closest('button'); if (!b) return; col.size = b.dataset.v; $$('#collageSizes .chip').forEach(c => c.classList.toggle('on', c === b)); renderCollage(); };
$('collageTitle').oninput = e => { col.title = e.target.value; renderCollage(); };
$('collageShuffle').onclick = () => { col.seed = randomSeed(); col.palette = (col.palette + 1) % PALETTES.length; $$('#collagePalettes .swatch').forEach((c, i) => c.classList.toggle('on', i === col.palette)); renderCollage(); };
$('collageSave').onclick = () => downloadCanvas($('collageCanvas'), `yecap-collage-${S.year}.png`);
function renderCollage() {
  const photos = active(); if (!photos.length) return;
  drawCollage($('collageCanvas'), photos, { ...col, name: S.name, year: S.year });
}

/* ------------------------------------------------------------ memes */
const memes = createMemeMaker(() => active());

/* ------------------------------------------------------------ cards */
let cardSeed = 3, cardPal = 0;
function renderCards() {
  const photos = active(); if (!photos.length) return;
  const cards = generateCards(photos, { seed: cardSeed, palette: cardPal, name: S.name, year: S.year, all: candidates() });
  const grid = $('cardsGrid'); grid.innerHTML = '';
  cards.forEach(card => {
    const el = document.createElement('div'); el.className = 'mini-card';
    el.appendChild(card.c);
    const b = document.createElement('button'); b.className = 'btn small'; b.textContent = `save ${card.name} 💾`;
    b.onclick = () => downloadCanvas(card.c, `yecap-${card.id}-${S.year}.png`);
    el.appendChild(b);
    const v = document.createElement('button'); v.className = 'btn small ghost'; v.textContent = '🎵 video';
    v.onclick = () => exportStill(card.c, `yecap-${card.id}-${S.year}`);
    el.appendChild(v); grid.appendChild(el);
  });
  grid._cards = cards;
}
$('cardsShuffle').onclick = () => { cardSeed = randomSeed(); cardPal = (cardPal + 1) % PALETTES.length; renderCards(); };
$('cardsSaveAll').onclick = () => {
  const cards = $('cardsGrid')._cards || [];
  cards.forEach((c, i) => setTimeout(() => downloadCanvas(c.c, `yecap-${c.id}-${S.year}.png`), i * 450));
  if (cards.length) toast(`saving ${cards.length} cards… (allow multiple downloads if asked)`);
};

/* ------------------------------------------------------------ photos tab */
let showAll = false;
const tileDate = p => `${MONTHS[p.date.getMonth()].slice(0, 3)} ${p.date.getDate()}`;
function pickedTile(p) {
  return `<div class="pg" data-id="${p.id}">
    <button class="x" title="take out of recap">✕</button>
    <img src="${p.thumb}" alt="" loading="lazy">
    <div class="meta">
      <select title="month (fix a wrong date)">${MONTHS.map((m, i) => `<option value="${i}" ${i === p.date.getMonth() ? 'selected' : ''}>${m.slice(0, 3)}${p.date.getFullYear() !== S.year && i === p.date.getMonth() ? ' ' + String(p.date.getFullYear()).slice(2) : ''}</option>`).join('')}</select>
      <button class="ed" title="add a caption">✏️</button>
    </div>
    <div class="cap">${p.caption ? escapeHtml(p.caption) : ''}</div>
  </div>`;
}
function renderPhotos() {
  const total = candidates().length, picks = S.picked.size;
  $('photoCount').textContent = `${picks} picked from ${total} scanned ✨ ${S.chapters.length ? `· ${S.chapters.length} chapters` : ''}`;
  const others = S.all.filter(p => p.date.getFullYear() !== S.year).length;
  $('otherYearsWrap').hidden = !others;
  $('otherYears').checked = S.includeOther;
  $('pickCount').value = S.target; $('pickCountLabel').textContent = S.target;
  const moods = { calm: '☁️ calm', normal: '🌷 easy', energetic: '⚡ busy' };
  let html = S.chapters.map(ch => `
    <h4 class="chhead"><b>${ch.index + 1}. ${escapeHtml(ch.title)}</b> <small>${escapeHtml(ch.sub)} · ${ch.photos.length} pics · ${moods[ch.mood]}</small></h4>
    <div class="photo-grid">${ch.photos.map(pickedTile).join('')}</div>`).join('');
  const rest = candidates().filter(p => !S.picked.has(p.id)).sort((a, b) => a.date - b.date);
  if (rest.length) {
    html += `<h4 class="chhead"><b>not picked (${rest.length})</b> <button class="btn small ghost" id="toggleRest">${showAll ? 'hide' : 'show them'}</button></h4>`;
    if (showAll) html += `<div class="photo-grid">${rest.slice(0, 400).map(p => `<div class="pg dim" data-id="${p.id}"><img src="${p.thumb}" alt="" loading="lazy"><div class="meta"><span class="d">${tileDate(p)}</span><button class="add" title="add to recap">＋</button></div></div>`).join('')}</div>${rest.length > 400 ? '<p class="note">showing the first 400</p>' : ''}`;
  }
  $('photoGrid').innerHTML = html;
}
$('photoGrid').addEventListener('click', async e => {
  if (e.target.id === 'toggleRest') { showAll = !showAll; renderPhotos(); return; }
  const el = e.target.closest('.pg'); if (!el) return;
  const p = S.all.find(x => x.id === +el.dataset.id); if (!p) return;
  if (e.target.closest('.x')) {
    if (S.picked.size <= 3) return toast('keep at least 3 photos 💖');
    S.picked.delete(p.id); await regroup(); idle(); renderPhotos();
  } else if (e.target.closest('.add')) {
    if (S.picked.size >= MAX_PICKS) return toast(`that's the max (${MAX_PICKS}) — take one out first 💖`);
    S.picked.add(p.id); await regroup(); idle(); renderPhotos();
  } else if (e.target.closest('.ed')) {
    const c = prompt('caption for this photo (shows in your reel):', p.caption || '');
    if (c !== null) { p.caption = c.trim().slice(0, 60); renderPhotos(); }
  }
});
$('photoGrid').addEventListener('change', async e => {
  const el = e.target.closest('.pg'); if (!el || e.target.tagName !== 'SELECT') return;
  const p = S.all.find(x => x.id === +el.dataset.id);
  const d = new Date(p.date); d.setDate(1); d.setMonth(+e.target.value); d.setDate(Math.min(p.date.getDate(), 28));
  p.date = d; await regroup(); idle(); renderPhotos();
});
$('otherYears').onchange = async e => { S.includeOther = e.target.checked; await recurate(); idle(); renderPhotos(); };
$('pickCount').oninput = e => { $('pickCountLabel').textContent = e.target.value; };
$('pickCount').onchange = async e => { S.target = +e.target.value; await recurate(); idle(); renderPhotos(); };
$('repick').onclick = async () => { S.target = +$('pickCount').value; await recurate(); idle(); renderPhotos(); toast('re-picked ✨'); };

/* test hook (handy for dev) */
window.__yecap = { S, handleFiles, active, player, regroup, recurate, getReelSel: () => reelSel };

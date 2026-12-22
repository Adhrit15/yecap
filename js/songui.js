// The "music" tab: pick language + vibe, we find songs, you preview and use one.
import { LANGS, VIBES, findSongs, loadBuffer } from './songs.js';

export function createSongPicker({ getCtx, onUse, toast }) {
  const $ = id => document.getElementById(id);
  let lang = 'hindi', vibe = 'cute', results = [], current = null, loading = false, searched = false;
  const audio = new Audio(); audio.volume = 0.8;
  let previewing = null;
  audio.onended = () => { previewing = null; render(); };

  $('langChips').innerHTML = LANGS.map(l => `<button class="chip" data-id="${l.id}">${l.emoji} ${l.name}</button>`).join('');
  $('vibeChips').innerHTML = VIBES.map(v => `<button class="chip" data-id="${v.id}">${v.emoji} ${v.name}</button>`).join('');
  const mark = () => {
    [...$('langChips').children].forEach(b => b.classList.toggle('on', b.dataset.id === lang));
    [...$('vibeChips').children].forEach(b => b.classList.toggle('on', b.dataset.id === vibe));
  };
  $('langChips').onclick = e => { const b = e.target.closest('button'); if (b) { lang = b.dataset.id; mark(); search(); } };
  $('vibeChips').onclick = e => { const b = e.target.closest('button'); if (b) { vibe = b.dataset.id; mark(); search(); } };
  $('songSearchBtn').onclick = () => search($('songSearch').value.trim());
  $('songSearch').onkeydown = e => { if (e.key === 'Enter') $('songSearchBtn').click(); };
  $('autoSong').onclick = () => autoPick();

  async function search(query = '') {
    if (loading) return;
    loading = true; searched = true; stopPreview();
    $('songList').innerHTML = '<p class="note">looking for songs… 🎧</p>';
    try {
      results = await findSongs({ lang, vibe, query });
      if (!results.length) $('songList').innerHTML = '<p class="note">no songs found 🥺 try another vibe or search by artist</p>';
      else render();
    } catch {
      results = [];
      $('songList').innerHTML = '<p class="note">couldn\'t reach the music search 🥺 check your internet and try again</p>';
    }
    loading = false;
    return results;
  }

  async function use(song) {
    toast('getting the song ready… 🎵', 6000);
    try {
      const buffer = await loadBuffer(getCtx(), song);
      current = song; onUse(song, buffer); render();
      toast(`using “${song.title}” 💖`);
    } catch { toast("couldn't load that one 🥺 try another"); }
  }

  async function autoPick() {
    if (!results.length || loading) await search();
    if (!results.length) return;
    const pool = results.slice(0, 8).filter(s => !current || s.id !== current.id);
    use(pool[Math.floor(Math.random() * pool.length)]);
  }

  function stopPreview() { audio.pause(); previewing = null; }
  function render() {
    $('songList').innerHTML = results.map(s => `
      <div class="song ${current && current.id === s.id ? 'on' : ''}" data-id="${s.id}">
        <img src="${s.art}" alt="" loading="lazy">
        <div class="si"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></div>
        <button class="btn small ghost pv" title="preview">${previewing === s.id ? '⏸' : '▶'}</button>
        <button class="btn small alt use">${current && current.id === s.id ? '✓ using' : 'use 🎵'}</button>
      </div>`).join('');
  }
  $('songList').addEventListener('click', e => {
    const el = e.target.closest('.song'); if (!el) return;
    const s = results.find(x => x.id === +el.dataset.id); if (!s) return;
    if (e.target.closest('.pv')) {
      if (previewing === s.id) { stopPreview(); } else { audio.src = s.preview; audio.play().catch(() => toast('tap again to play 🎧')); previewing = s.id; }
      render();
    } else if (e.target.closest('.use')) { stopPreview(); use(s); }
  });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  mark();
  return {
    onShow() { stopPreview(); if (!searched) search(); },
    hide() { stopPreview(); render(); },
    autoPick, current: () => current, prefs: () => ({ lang, vibe }),
  };
}

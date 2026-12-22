// Real songs via Apple's free iTunes Search API (no key, works from the browser).
// It only gives 30-second previews, so the reel loops/crossfades them.

export const LANGS = [
  { id: 'english',   name: 'english',   emoji: '🌎', country: 'us', genre: /pop|rock|hip|r&b|soul|alternative|dance|singer|indie|electronic/i },
  { id: 'hindi',     name: 'hindi',     emoji: '🪔', country: 'in', genre: /bollywood|hindi|indian/i },
  { id: 'punjabi',   name: 'punjabi',   emoji: '🪘', country: 'in', genre: /punjabi/i },
  { id: 'tamil',     name: 'tamil',     emoji: '🌴', country: 'in', genre: /tamil/i },
  { id: 'telugu',    name: 'telugu',    emoji: '🌾', country: 'in', genre: /telugu/i },
  { id: 'malayalam', name: 'malayalam', emoji: '🥥', country: 'in', genre: /malayalam/i },
  { id: 'kannada',   name: 'kannada',   emoji: '🌺', country: 'in', genre: /kannada/i },
  { id: 'bengali',   name: 'bengali',   emoji: '🐟', country: 'in', genre: /bengali/i },
  { id: 'korean',    name: 'korean',    emoji: '🧋', country: 'kr', genre: /k-?pop|korean/i },
  { id: 'japanese',  name: 'japanese',  emoji: '🌸', country: 'jp', genre: /j-?pop|japan|anime/i },
  { id: 'spanish',   name: 'spanish',   emoji: '💃', country: 'mx', genre: /latin|latino|reggaet|urbano|spanish/i },
  { id: 'french',    name: 'french',    emoji: '🥐', country: 'fr', genre: /french|chanson|pop/i },
];

export const VIBES = [
  { id: 'cute',      name: 'cute & bubbly', emoji: '🍓', terms: ['cute happy', 'feel good', 'sweet love'] },
  { id: 'chill',     name: 'chill',         emoji: '☁️', terms: ['chill', 'lofi', 'acoustic'] },
  { id: 'party',     name: 'party',         emoji: '🪩', terms: ['party', 'dance', 'club'] },
  { id: 'romantic',  name: 'romantic',      emoji: '💘', terms: ['romantic', 'love song', 'heart'] },
  { id: 'nostalgic', name: 'nostalgic',     emoji: '📼', terms: ['nostalgia', 'throwback', 'classic hits'] },
  { id: 'dreamy',    name: 'dreamy',        emoji: '🌙', terms: ['dreamy', 'soft', 'aesthetic'] },
  { id: 'hype',      name: 'hype',          emoji: '🔥', terms: ['hype', 'energy', 'workout'] },
  { id: 'summer',    name: 'summer trip',   emoji: '🏖️', terms: ['summer', 'road trip', 'beach'] },
];

const JUNK = /karaoke|tribute|made famous|originally performed|instrumental|lullaby|8[- ]?bit|cover version|in the style of|workout remix/i;

async function search(term, country, limit = 25) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${limit}&country=${country}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('search failed');
  return (await r.json()).results || [];
}

export async function findSongs({ lang, vibe, query }) {
  const L = LANGS.find(l => l.id === lang) || LANGS[0];
  const V = VIBES.find(v => v.id === vibe) || VIBES[0];
  const terms = query ? [query] : V.terms.map(t => (L.id === 'english' ? t : `${L.name} ${t}`));
  const lists = await Promise.all(terms.map(t => search(t, L.country).catch(() => [])));
  const seen = new Set(), out = [];
  const maxLen = Math.max(...lists.map(l => l.length), 0);
  // interleave so every search term gets a say
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const x = list[i]; if (!x || !x.previewUrl) continue;
      if (JUNK.test(x.trackName + ' ' + x.artistName + ' ' + (x.collectionName || ''))) continue;
      const key = (x.trackName + '|' + x.artistName).toLowerCase();
      if (seen.has(x.trackId) || seen.has(key)) continue;
      seen.add(x.trackId); seen.add(key);
      out.push({
        id: x.trackId, title: x.trackName.replace(/\s*\(.*?\)\s*$/, '') || x.trackName, artist: x.artistName,
        art: (x.artworkUrl100 || '').replace('100x100', '300x300'), preview: x.previewUrl, url: x.trackViewUrl,
        match: query ? 0 : (L.genre.test(x.primaryGenreName || '') ? 1 : 0),
      });
    }
  }
  if (!query) out.sort((a, b) => b.match - a.match);   // stable: language-matching genre first
  return out.slice(0, 24);
}

const cache = new Map();
export async function loadBuffer(ctx, song) {
  if (cache.has(song.id)) return cache.get(song.id);
  const r = await fetch(song.preview);
  if (!r.ok) throw new Error('preview download failed');
  const buf = await ctx.decodeAudioData(await r.arrayBuffer());
  cache.set(song.id, buf);
  return buf;
}

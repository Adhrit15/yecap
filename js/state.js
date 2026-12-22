// One tiny shared state object for the whole app.
export const S = {
  name: '',
  year: new Date().getFullYear(),
  all: [],              // every scanned photo (light: thumbnail + scores only)
  picked: new Set(),    // ids of the photos in your recap
  chapters: [],         // story chapters built from the picks
  target: 40,           // how many photos to pick
  includeOther: false,  // include photos from other years
  story: true,          // reel follows chapters
  beat: true,           // cut on the beat
  place: false,         // name chapters by GPS place (opt-in, asks OpenStreetMap)
  mix: false,           // different song per chapter
};

// photos that are candidates for the recap (this year, unless there are hardly any)
export function candidates() {
  const inYear = S.all.filter(p => p.date.getFullYear() === S.year);
  return (S.includeOther || inYear.length < 3) ? S.all : inYear;
}
export function usingAllYears() {
  const inYear = S.all.filter(p => p.date.getFullYear() === S.year);
  return S.includeOther || inYear.length < 3;
}
// the recap photos, oldest -> newest, ready to draw
export function active() {
  return S.all.filter(p => S.picked.has(p.id) && p.canvas).sort((a, b) => a.date - b.date);
}

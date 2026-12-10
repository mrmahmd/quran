import { monthlyRangeText, SURAHS } from './monthly-model.mjs?v=periods3c';
import { isSurahRevision, surahListText, validSurahList } from './revision-surahs.mjs?v=periods3c';

// Tanzil Quran Metadata (CC BY), https://tanzil.net/docs/quran_metadata
// Each pair is the opening surah and ayah of the corresponding juz.
const juzStarts = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148],
  [5, 82], [6, 111], [7, 88], [8, 41], [9, 93], [11, 6],
  [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1],
  [25, 21], [27, 56], [29, 46], [33, 31], [36, 28], [39, 32],
  [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

const offsets = [0];
for (const { verses } of SURAHS) offsets.push(offsets.at(-1) + verses);
const verseIndex = (surah, ayah) => offsets[surah - 1] + ayah;
const juzBoundaries = juzStarts.map(([surah, ayah]) => verseIndex(surah, ayah));
juzBoundaries.push(offsets.at(-1) + 1);

export function recordedAyahRanges(value) {
  if (value?.absent) return null;
  const text = typeof value?.text === 'string' ? value.text.trim() : '';
  if (value?.none === true && !text) return [];
  // A second-period revision: whole surahs (revision-surahs.mjs).
  if (value?.none === false && isSurahRevision(value)) {
    if (!validSurahList(value.surahs) || !value.surahs.length || text !== surahListText(value.surahs)) return null;
    return value.surahs.map(n => [offsets[n - 1] + 1, offsets[n]]);
  }
  const range = value?.range;
  const label = monthlyRangeText(range);
  if (value?.none !== false || !label || text !== label) return null;

  const { from_surah: from, to_surah: to, from_ayah: first, to_ayah: last } = range;
  const ranges = from <= to ? [[verseIndex(from, first), verseIndex(to, last)]]
    // A descending selection still reads the ayat of each surah forward.
    : [
      [verseIndex(to, 1), verseIndex(to, last)],
      [offsets[to] + 1, offsets[from - 1]],
      [verseIndex(from, first), offsets[from]],
    ].filter(([start, end]) => start <= end);
  return relearnClip(ranges, value.continuation);
}

// «إعادة حفظ مقطع سابق»: the teacher started the student again before his last recorded point.
// Only the ayat past that point count as new memorization; the part he memorized again does not.
function relearnClip(ranges, continuation) {
  const previous = continuation?.previous;
  if (continuation?.source !== 'manual' || continuation.reason !== 'relearn' || !previous) return ranges;
  const surah = SURAHS[previous.surah - 1];
  if (!surah || !Number.isInteger(previous.ayah) || previous.ayah < 1 || previous.ayah > surah.verses) return ranges;
  const after = verseIndex(previous.surah, previous.ayah) + 1;
  // The ayat that come after the last point in the student's direction.
  const fresh = continuation.direction === 'asc' ? [[after, offsets.at(-1)]]
    : continuation.direction === 'desc' ? [[after, offsets[previous.surah]], [1, offsets[previous.surah - 1]]]
    : null;
  if (!fresh) return ranges;
  return ranges.flatMap(([a, b]) => fresh.map(([c, d]) => [Math.max(a, c), Math.min(b, d)])).filter(([a, b]) => a <= b);
}

export function completedJuz(ranges) {
  const merged = [];
  for (const [start, end] of ranges.slice().sort((a, b) => a[0] - b[0])) {
    const previous = merged.at(-1);
    if (previous && start <= previous[1] + 1) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  return juzStarts.flatMap((_, index) => merged.some(([start, end]) =>
    start <= juzBoundaries[index] && end >= juzBoundaries[index + 1] - 1) ? [index + 1] : []);
}

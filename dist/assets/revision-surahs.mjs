// Second-period revision: a list of whole surahs (report-periods.sql checks the same shape).
import { SURAHS } from './quran-surahs.mjs';

// Tanzil Quran Metadata (CC BY): the juz in which each surah begins.
const juzStarts = [[1,1],[2,142],[2,253],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],[9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],[29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
export function surahJuz(number) {
  let juz = 1;
  juzStarts.forEach(([surah, ayah], index) => { if (surah < number || (surah === number && ayah === 1)) juz = index + 1; });
  return juz;
}

export const validSurahList = list => Array.isArray(list) && list.length <= 114 &&
  list.every((n, i) => Number.isInteger(n) && n >= 1 && n <= 114 && (i === 0 || n > list[i - 1]));

export const normalizeSurahs = list => [...new Set((list || []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 114))].sort((a, b) => a - b);

export const surahAyat = list => (list || []).reduce((sum, n) => sum + (SURAHS[n - 1]?.verses || 0), 0);

// Runs of three or more neighbouring surahs read "النبأ إلى الناس"; others are listed by name.
export function surahListText(list) {
  const sorted = normalizeSurahs(list);
  if (!sorted.length) return '';
  const runs = [];
  for (const n of sorted) {
    const run = runs.at(-1);
    if (run && n === run[1] + 1) run[1] = n; else runs.push([n, n]);
  }
  const name = n => SURAHS[n - 1].name;
  const parts = runs.flatMap(([a, b]) => b - a >= 2 ? [`${name(a)} إلى ${name(b)}`] : Array.from({ length: b - a + 1 }, (_, i) => name(a + i)));
  return `سور: ${parts.join('، ')}`;
}

export const revisionFromSurahs = list => {
  const surahs = normalizeSurahs(list);
  return { none: false, text: surahListText(surahs), surahs };
};

export const isSurahRevision = value => Array.isArray(value?.surahs);

// The surahs of each juz, for the picker (a surah is listed in the juz where it begins).
export function surahGroups() {
  const groups = new Map();
  for (const surah of SURAHS) {
    const juz = surahJuz(surah.number);
    if (!groups.has(juz)) groups.set(juz, []);
    groups.get(juz).push(surah);
  }
  return [...groups].map(([juz, surahs]) => ({ juz, surahs })).reverse();
}

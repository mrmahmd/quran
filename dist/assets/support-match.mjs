// Suggests the platform student a parent meant in a support request («طلبات أولياء الأمور»).
// The same rules that linked the iqama spreadsheet: Arabic spelling variants are unified, compound
// names (عبد/أبو …) are joined, and long words may differ by one letter. The first name must agree,
// and the parent's chosen class is searched first. Nothing is linked automatically.

const DIACRITICS = /[ً-ْـٰ]/g;
const LETTERS = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي', 'ک': 'ك' };

export function normalizeName(value) {
  let text = String(value ?? '').normalize('NFKC').replace(DIACRITICS, '');
  text = text.replace(/[أإآٱىیةؤئک]/g, ch => LETTERS[ch]);
  text = text.replace(/[^ء-ي\s]/g, ' ').replace(/\s+/g, ' ').trim();
  // يحيى / يحيي / يحي are one name: a doubled final ي is written once.
  text = text.replace(/يي(?= |$)/g, 'ي');
  text = text.replace(/(^| )(عبد|ابو) /g, '$1$2');
  text = text.replace(/ (الله|الرحمن|الرحيم|العزيز|الدين)(?= |$)/g, '$1');
  return text ? text.split(' ') : [];
}

export const normalizeClass = value => String(value ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

function distanceAtMostOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i += 1; else if (b.length > a.length) j += 1; else { i += 1; j += 1; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// Long words (5+ letters) may differ by one letter; short ones must match exactly (زياد ≠ اياد).
export const sameWord = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && distanceAtMostOne(a, b));

// Words of `a` found in order inside `b`.
function orderedMatches(a, b) {
  let count = 0, from = 0;
  for (const word of a) {
    const at = b.findIndex((other, index) => index >= from && sameWord(word, other));
    if (at === -1) continue;
    count += 1; from = at + 1;
  }
  return count;
}

const LEVELS = { exact: 4, strong: 3, possible: 2, first: 1 };
export const LEVEL_LABELS = { exact: 'مطابق تمامًا', strong: 'تطابق قوي', possible: 'تطابق محتمل', first: 'الاسم الأول فقط' };

export function matchLevel(requestWords, studentWords) {
  if (!requestWords.length || !studentWords.length || !sameWord(requestWords[0], studentWords[0])) return null;
  const shorter = Math.min(requestWords.length, studentWords.length);
  const matched = Math.max(orderedMatches(requestWords, studentWords), orderedMatches(studentWords, requestWords));
  const secondAgrees = shorter < 2 || sameWord(requestWords[1], studentWords[1]);
  if (requestWords.length === studentWords.length && requestWords.every((word, i) => word === studentWords[i])) return 'exact';
  if (secondAgrees && matched === shorter && shorter >= 2) return shorter >= 3 || requestWords.length === studentWords.length ? 'strong' : 'possible';
  if (secondAgrees && matched >= 2) return 'possible';
  return 'first';
}

/**
 * Ranked suggestions for one request.
 * request: { student_name, class_name }; directory: [{ id, name, teacher, ring_class, school_class, linked }].
 * Students in the chosen class come first within each level; «first name only» matches are shown only
 * in the chosen class, and only when nothing better was found.
 */
export function rankCandidates(request, directory, limit = 5) {
  const words = normalizeName(request?.student_name);
  const wanted = normalizeClass(request?.class_name);
  if (!words.length) return [];
  const scored = [];
  for (const student of directory || []) {
    const level = matchLevel(words, normalizeName(student.name));
    if (!level) continue;
    const classes = [student.ring_class, student.school_class].map(normalizeClass).filter(Boolean);
    const sameClass = Boolean(wanted) && classes.includes(wanted);
    scored.push({ ...student, level, label: LEVEL_LABELS[level], sameClass });
  }
  const better = scored.some(item => item.level !== 'first');
  return scored
    .filter(item => item.level !== 'first' || (!better && item.sameClass))
    .sort((a, b) => LEVELS[b.level] - LEVELS[a.level] || Number(b.sameClass) - Number(a.sameClass) || a.name.localeCompare(b.name, 'ar'))
    .slice(0, limit);
}

/**
 * Every active student of the class the parent wrote, with how well each name matches the written name.
 * Used to answer «is the student the parent named in this class?». The school class decides, not the halaqa. Matches come first, then the rest
 * alphabetically. Returns [] when no class was written.
 */
export function classRoster(request, directory) {
  const wanted = normalizeClass(request?.class_name);
  if (!wanted) return [];
  const words = normalizeName(request?.student_name);
  return (directory || [])
    // A halaqa mixes school classes, so its label is only used for students with no school class recorded.
    .filter(student => normalizeClass(student.school_class || student.ring_class) === wanted)
    .map(student => {
      const level = words.length ? matchLevel(words, normalizeName(student.name)) : null;
      const match = level && level !== 'first' ? level : null;
      return { ...student, level: match, label: match ? LEVEL_LABELS[match] : '', firstOnly: level === 'first' };
    })
    .sort((a, b) => (LEVELS[b.level] || 0) - (LEVELS[a.level] || 0) || a.name.localeCompare(b.name, 'ar'));
}

// Does the student the number points to now carry the name the parent wrote?
export function currentMatches(request, current) {
  if (!current?.name) return null;
  const level = matchLevel(normalizeName(request?.student_name), normalizeName(current.name));
  return Boolean(level && level !== 'first');
}

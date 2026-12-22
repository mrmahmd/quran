// Pure rules of the weekly sheet: who is on it, and how two devices' edits are joined.
import { emptyScores, scoreTotal, validateScores } from '../assets/evaluation-model.mjs';

export const FIELDS = ['memorization', 'revision', 'improvement', 'commitment', 'bonus_memorization', 'bonus_revision'];
const pick = row => Object.fromEntries(['student_id', ...FIELDS].map(key => [key, row[key]]));
export const isComplete = row => validateScores(row, true);
export const sameRow = (a, b) => FIELDS.every(key => (a?.[key] ?? null) === (b?.[key] ?? null));
export { scoreTotal, emptyScores };

// A draft lists today's active students; an approved week keeps the students it was approved with.
// The database applies the same rule and refuses any other list.
export function sheetStudents(students, evaluations, review) {
  const saved = new Set(evaluations.filter(row => row.review_id === review?.id).map(row => row.student_id));
  return students.filter(student => saved.has(student.id) || (review?.status !== 'submitted' && student.active));
}
export function sheetRows(students, evaluations, review) {
  const saved = new Map(evaluations.filter(row => row.review_id === review?.id).map(row => [row.student_id, row]));
  return new Map(sheetStudents(students, evaluations, review).map(student => [student.id, saved.has(student.id) ? pick(saved.get(student.id)) : emptyScores(student.id)]));
}

// base: what this device last saw saved; mine: its edits; theirs: what is saved now.
// Different students or different marks join silently. The same mark changed to two values is a conflict.
export function mergeSheets(base, mine, theirs) {
  const rows = new Map(), conflicts = [];
  for (const [id, their] of theirs) {
    const my = mine.get(id), old = base.get(id) || emptyScores(id);
    if (!my) { rows.set(id, { ...their }); continue; }
    const row = { student_id: id };
    for (const key of FIELDS) {
      const changed = my[key] !== old[key], changedThere = their[key] !== old[key];
      row[key] = changed ? my[key] : their[key];
      if (changed && changedThere && my[key] !== their[key]) conflicts.push({ student_id: id, key, mine: my[key], theirs: their[key] });
    }
    rows.set(id, row);
  }
  return { rows, conflicts };
}
export const takeTheirs = (rows, conflicts) => {
  const next = new Map([...rows].map(([id, row]) => [id, { ...row }]));
  for (const { student_id, key, theirs } of conflicts) next.get(student_id)[key] = theirs;
  return next;
};
export const isDirty = (base, mine) => [...mine].some(([id, row]) => !sameRow(row, base.get(id) || emptyScores(id)));

// «عبد الله» stays whole; a repeated first name takes the next name's first letter, then the whole next names if still repeated.
export function shortNames(students) {
  const words = name => { const [a, b, ...rest] = name.trim().split(/\s+/); return /^(عبد|أبو|ابو)$/.test(a) && b ? [`${a} ${b}`, ...rest] : [a, b, ...rest].filter(Boolean); };
  const forms = [w => w[0], w => w[1] ? `${w[0]} ${w[1].replace(/^ال/, '')[0]}` : w[0], w => w.slice(0, 2).join(' '), w => w.slice(0, 3).join(' '), w => w.join(' ')];
  const names = new Map(); let left = students;
  for (const form of forms) {
    const count = new Map(); for (const s of left) { const text = form(words(s.full_name)); names.set(s.id, text); count.set(text, (count.get(text) || 0) + 1); }
    left = left.filter(s => count.get(names.get(s.id)) > 1);
  }
  return names;
}

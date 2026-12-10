import { monthlyAbsent, monthlyProblem, monthlyRangeText } from './monthly-model.mjs?v=periods3c';
import { recordedAyahRanges } from './quran-juz.mjs?v=periods3c';

export const comparisonKinds = { memorization: 'الحفظ', revision: 'المراجعة' };
// A month's memorization above this many ayat (about a sixth of the Quran) is flagged for review:
// in the saved reports it usually means a revision range was typed in the memorization field.
export const memorizationOutlierLimit = 1000;

export function monthlyAmount(value) {
  // A whole first period (period-one-model.mjs combinePeriodOne): its count is already the union of both months.
  if (value?.combined === true) {
    if (value.state === 'absent') return { count: null, label: 'غائب' };
    if (value.state === 'none') return { count: 0, label: 'لا يوجد' };
    if (value.state === 'missing') return { count: null, label: 'غير مسجّل' };
    return value.count === null ? { count: null, label: value.label, legacy: true } : { count: value.count, label: value.label };
  }
  if (value?.absent === true) return { count: null, label: 'غائب' };
  const text = typeof value?.text === 'string' ? value.text.trim() : '';
  if (value?.none === true && !text) return { count: 0, label: 'لا يوجد' };
  const range = value?.range;
  // A second-period revision is a list of whole surahs: its text names them.
  const label = Array.isArray(value?.surahs) ? text : monthlyRangeText(range);
  const intervals = recordedAyahRanges(value);
  if (intervals) return { count: intervals.reduce((sum, [start, end]) => sum + end - start + 1, 0), label };
  if (text && (!range || label)) return { count: null, label: text, legacy: true };
  const started = text || Object.values(range ?? {}).some(part => part != null && part !== '');
  return { count: null, label: started ? 'مقدار غير مكتمل' : 'غير مسجّل' };
}

const isRecorded = detail => detail.count !== null || detail.legacy === true;
export const hasRecordedComparison = ({ first, second }) => isRecorded(first) || isRecorded(second);

// weeks [first, second]: periods of different lengths are compared by their average ayat per week;
// change stays the difference in total ayat, weeklyChange is the difference per week.
export function compare(first, second, weeks = null) {
  if (first.count === null || second.count === null) {
    return { first, second, change: null, weeklyChange: null, percent: null, state: 'unavailable' };
  }
  const change = second.count - first.count;
  const [a, b] = weeks ? [first.count / weeks[0], second.count / weeks[1]] : [first.count, second.count];
  const weeklyChange = weeks ? Math.round((b - a) * 10) / 10 : null;
  const moved = weeks ? weeklyChange : change;
  if (!first.count && second.count > 0) return { first, second, change, weeklyChange, percent: null, state: 'new' };
  const percent = a ? (b - a) * 100 / a : 0;
  const state = moved > 0 ? 'up' : moved < 0 ? 'down' : 'same';
  return { first, second, change, weeklyChange, percent, state };
}

// The first period as saved entries of one "month": each amount is the combined record of both months.
export function periodOneEntries(firstEntries, secondEntries, combine) {
  const owners = new Map([...firstEntries, ...secondEntries].map(entry => [entry.student_id, entry.teacher_username]));
  return [...combine(firstEntries, secondEntries).values()].map(row => {
    const amount = value => ({ ...value, absent: value.state === 'absent' });
    return { student_id: row.student_id, teacher_username: owners.get(row.student_id), memorization: amount(row.memorization),
      revision: amount(row.revision), note: '', is_complete: row.memorization.state !== 'missing' && row.revision.state !== 'missing' };
  });
}

export function buildMonthlyComparison(students, firstEntries, secondEntries, { weeks = null } = {}) {
  const first = new Map(firstEntries.map(row => [row.student_id, row]));
  const second = new Map(secondEntries.map(row => [row.student_id, row]));
  const known = new Map(students.map(student => [student.id, student]));
  const included = new Set([...first.keys(), ...second.keys()]);
  return [...included].flatMap(id => {
    const firstEntry = first.get(id), secondEntry = second.get(id);
    // The inputs are persisted entries. is_complete describes the whole row,
    // so it must not gate either of the two amounts.
    const memorization = compare(monthlyAmount(firstEntry?.memorization), monthlyAmount(secondEntry?.memorization), weeks);
    const revision = compare(monthlyAmount(firstEntry?.revision), monthlyAmount(secondEntry?.revision), weeks);
    memorization.outlier = [memorization.first.count, memorization.second.count].some(count => count > memorizationOutlierLimit);
    revision.outlier = false;
    if (!hasRecordedComparison(memorization) && !hasRecordedComparison(revision)) return [];
    return [{
      id,
      name: known.get(id)?.full_name || 'طالب من السجلات السابقة',
      className: known.get(id)?.source_class,
      memorization,
      revision,
    }];
  }).sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }));
}

// Saved revision that repeats the memorization text word for word (the "copy" button).
function revisionCopies(entries) {
  const recorded = entries.filter(entry => !monthlyAbsent(entry) && entry.memorization?.none === false && entry.memorization.text?.trim());
  return { copies: recorded.filter(entry => entry.revision?.none === false && entry.revision.text?.trim() === entry.memorization.text.trim()).length, recorded: recorded.length };
}

// Ayat totals per month for one teacher's saved reports (any number of months).
export function ayatByMonth(entriesByMonth) {
  return entriesByMonth.map(entries => Object.fromEntries(Object.keys(comparisonKinds).map(kind => {
    const counted = entries.map(entry => monthlyAmount(entry[kind]).count).filter(count => count !== null);
    return [kind, { ayat: counted.reduce((sum, count) => sum + count, 0), students: counted.length }];
  })));
}

// excludeOutliers: leave flagged students out of the change rate (they still show in the tables).
// historyMonths: per month, true when it was recorded before the ring's class change, so only its saved students count.
export function summarizeMonthlyComparison(students, firstEntries, secondEntries, rows, { excludeOutliers = false, historyMonths = [false, false], weeks = null } = {}) {
  const active = students.filter(student => student.active).map(student => student.id);
  const months = [firstEntries, secondEntries].map((entries, index) => {
    const roster = new Set([...(historyMonths[index] ? [] : active), ...entries.map(entry => entry.student_id)]);
    const absent = new Set(entries.filter(monthlyAbsent).map(entry => entry.student_id));
    const total = roster.size - absent.size;
    const completed = entries.filter(entry => !absent.has(entry.student_id)
      && (entry.is_complete ?? !monthlyProblem(entry))).length;
    return { total, completed, absent: absent.size, rate: total ? completed / total : null };
  });
  const average = months.every(month => month.rate !== null)
    ? (months[0].rate + months[1].rate) / 2
    : null;

  const changes = Object.fromEntries(Object.keys(comparisonKinds).map(kind => {
    const registeredInBoth = rows.map(row => row[kind]).filter(({ first, second }) => isRecorded(first) && isRecorded(second));
    const countable = registeredInBoth.filter(({ first, second }) => first.count !== null && second.count !== null);
    const outliers = countable.filter(pair => pair.outlier).length;
    const pairs = excludeOutliers ? countable.filter(pair => !pair.outlier) : countable;
    const first = pairs.reduce((sum, pair) => sum + pair.first.count, 0);
    const second = pairs.reduce((sum, pair) => sum + pair.second.count, 0);
    const difference = second - first;
    const weekly = weeks ? { first: first / weeks[0], second: second / weeks[1] } : null;
    const [a, b] = weekly ? [weekly.first, weekly.second] : [first, second];
    const rate = a ? (b - a) / a : pairs.length && b === 0 ? 0 : null;
    const moved = pair => weeks ? pair.weeklyChange : pair.change;
    const improved = pairs.filter(pair => moved(pair) > 0).length, declined = pairs.filter(pair => moved(pair) < 0).length;
    return [kind, { compared: pairs.length, total: registeredInBoth.length, first, second, difference, rate, ...(weeks ? { weekly, weeks } : {}),
      improved, declined, unchanged: pairs.length - improved - declined, outliers, excluded: excludeOutliers ? outliers : 0 }];
  }));
  const monthlyTotals = Object.fromEntries(Object.keys(comparisonKinds).map(kind => [kind,
    ['first', 'second'].map(month => {
      const counted = rows.map(row => row[kind][month].count).filter(count => count !== null);
      return { ayat: counted.reduce((sum, count) => sum + count, 0), students: counted.length };
    }),
  ]));
  return { months, average, changes, monthlyTotals, revisionCopies: [firstEntries, secondEntries].map(revisionCopies) };
}

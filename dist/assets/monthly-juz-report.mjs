import { completedJuz, recordedAyahRanges } from './quran-juz.mjs?v=periods3c';

export const juzCategories = {
  one: 'جزء واحد بالضبط',
  two: 'جزآن بالضبط',
  many: '٣ أجزاء فأكثر',
  zero: 'دون جزء كامل',
  unresolved: 'بيانات تحتاج استكمالًا',
  absent: 'غياب مسجّل',
  missing: 'بلا سجل حفظ',
};

function studentIdentities(students) {
  const links = new Map(students.map(student => [student.id,
    /^TRANSFER-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.exec(student.student_code || '')?.[1].toLowerCase(),
  ]));
  return new Map(students.map(({ id }) => {
    const visited = new Set();
    let identity = id;
    while (links.get(identity) && !visited.has(identity)) {
      visited.add(identity);
      identity = links.get(identity);
    }
    // A malformed cycle must not merge unrelated students.
    return [id, visited.has(identity) ? id : identity];
  }));
}

function describePeriod(entries) {
  const recorded = entries.map(entry => entry.memorization).filter(value => value && !value.absent);
  const started = recorded.filter(value => value.none === true || (typeof value.text === 'string' && value.text.trim())
    || Object.values(value.range ?? {}).some(part => part != null && part !== ''));
  const ranges = started.map(recordedAyahRanges);
  return {
    ranges: ranges.flatMap(value => value || []),
    numeric: ranges.some(value => value !== null),
    unresolved: ranges.some(value => value === null),
    absent: entries.some(entry => entry.memorization?.absent === true) && !recorded.length,
  };
}

function categorize(juz, { numeric, unresolved, absent }) {
  if (unresolved) return 'unresolved';
  if (!numeric) return absent ? 'absent' : 'missing';
  if (juz.length > 2) return 'many';
  return ['zero', 'one', 'two'][juz.length];
}

// historyMonths: per month, true when it was recorded before the ring's class change; the current
// roster is then not listed for that month (those students have it with their former teacher).
export function buildJuzReport(students, firstEntries, secondEntries, { historyMonths = [false, false] } = {}) {
  const identities = studentIdentities(students);
  const profiles = new Map();
  const profileFor = id => {
    const identity = identities.get(id) || id;
    if (!profiles.has(identity)) profiles.set(identity, { student: {}, entries: [[], []] });
    return profiles.get(identity);
  };
  for (const student of students) {
    const profile = profileFor(student.id);
    if (student.active || !profile.student.id) profile.student = student;
  }
  for (const [month, entries] of [firstEntries, secondEntries].entries()) {
    for (const entry of entries) profileFor(entry.student_id).entries[month].push(entry);
  }

  const periods = Array.from({ length: 3 }, () => ({
    buckets: Object.fromEntries(Object.keys(juzCategories).map(key => [key, []])), total: 0, measurable: 0,
  }));
  const add = (index, student, entries, data) => {
    const juz = completedJuz(data.ranges);
    const category = categorize(juz, data);
    const period = periods[index];
    period.total++;
    if (data.numeric && !data.unresolved) period.measurable++;
    const teachers = entries.length ? entries.map(row => row.teacher_username || student.teacher_username) : [student.teacher_username];
    period.buckets[category].push({
      name: student.full_name || 'طالب من السجلات السابقة',
      className: student.source_class,
      teachers: [...new Set(teachers.filter(Boolean))],
      juz,
    });
  };

  for (const { student, entries } of profiles.values()) {
    const listed = index => !!student.active && !historyMonths[index];
    if (!listed(0) && !listed(1) && !entries.some(month => month.length)) continue;
    const monthly = entries.map(describePeriod);
    for (const [index, data] of monthly.entries()) {
      if (listed(index) || entries[index].length) add(index, student, entries[index], data);
    }
    const numeric = monthly.some(data => data.numeric);
    add(2, student, entries.flat(), {
      ranges: monthly.flatMap(data => data.ranges), numeric,
      unresolved: monthly.some((data, index) => data.unresolved || (numeric && listed(index) && !data.numeric && !data.absent)),
      absent: monthly.some(data => data.absent),
    });
  }
  for (const { buckets } of periods) {
    for (const rows of Object.values(buckets)) rows.sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }));
  }
  return periods;
}

// «مستوى الطالب»: pure logic for the teacher's sheet and the administration's report (student-levels.sql).

export const LEVELS = [
  { key: 'excellent', label: 'ممتاز', tone: 'excellent', rank: 3 },
  { key: 'average', label: 'متوسط', tone: 'average', rank: 2 },
  { key: 'struggling', label: 'متعثر', tone: 'struggling', rank: 1 },
];
const byKey = new Map(LEVELS.map(level => [level.key, level]));
export const levelLabel = key => byKey.get(key)?.label || 'لم يُقدَّر';
export const levelRank = key => byKey.get(key)?.rank || 0;
export const NOTE_MAX = 300;

// Weekly average (of 12) that suggests each level. A hint only: the teacher decides.
export const SUGGESTION_RULES = { excellent: 10, average: 7 };

export const emptyLevel = studentId => ({ student_id: studentId, level: null, note: '' });

// The message for a row that cannot be saved, or ''.
export function levelProblem(row) {
  if (!row?.level) return '';
  if (!byKey.has(row.level)) return 'مستوى غير معروف';
  if ((row.note || '').length > NOTE_MAX) return `الملاحظة أطول من ${NOTE_MAX} حرف`;
  if (row.level === 'struggling' && !(row.note || '').trim()) return 'اكتب سبب التعثر';
  return '';
}

// The ring's sheet: active students plus any student already rated in this period
// (a student archived after being rated keeps his rating). Drafts win over saved rows.
export function mergeLevelRoster(students, saved = [], drafts = []) {
  const savedRows = new Map(saved.map(row => [row.student_id, row]));
  const draftRows = new Map(drafts.map(row => [row.student_id, row]));
  return new Map(students.filter(student => student.active || savedRows.has(student.id)).map(student => {
    const row = draftRows.get(student.id) || savedRows.get(student.id);
    return [student.id, row ? { student_id: student.id, level: row.level || null, note: row.note || '' } : emptyLevel(student.id)];
  }));
}

const same = (a, b) => (a?.level || null) === (b?.level || null) && (a?.note || '').trim() === (b?.note || '').trim();

// Rows that differ from what is saved, as the RPC payload (a null level clears a saved rating).
export function changedLevels(rows, saved = []) {
  const savedRows = new Map(saved.map(row => [row.student_id, row]));
  return [...rows.values()]
    .filter(row => !same(row, savedRows.get(row.student_id)) && (row.level || savedRows.has(row.student_id)))
    .map(row => ({ student_id: row.student_id, level: row.level || null, note: (row.note || '').trim() }));
}

export function levelProgress(rows) {
  const list = [...rows.values()];
  const counts = Object.fromEntries(LEVELS.map(level => [level.key, list.filter(row => row.level === level.key).length]));
  const rated = list.filter(row => row.level).length;
  return { total: list.length, rated, missing: list.length - rated, counts, complete: list.length > 0 && rated === list.length };
}

const inPeriod = (day, period) => !!day && day >= period.starts_on && day <= period.ends_on;

// Each student's weekly average (of 12) over the approved weeks inside the period.
export function weeklyAveragesInPeriod({ reviews = [], evaluations = [], period }) {
  const reviewIds = new Set(reviews.filter(review => review.status === 'submitted' && inPeriod(review.week_start, period)).map(review => review.id));
  const totals = new Map();
  for (const row of evaluations) {
    if (!reviewIds.has(row.review_id) || row.total == null) continue;
    const entry = totals.get(row.student_id) || { sum: 0, weeks: 0 };
    entry.sum += Number(row.total); entry.weeks += 1;
    totals.set(row.student_id, entry);
  }
  return new Map([...totals].map(([id, { sum, weeks }]) => [id, { average: sum / weeks, weeks }]));
}

export function suggestLevel(average) {
  if (average == null || Number.isNaN(average)) return null;
  if (average >= SUGGESTION_RULES.excellent) return 'excellent';
  if (average >= SUGGESTION_RULES.average) return 'average';
  return 'struggling';
}

// Fill unrated students with the suggestion (struggling ones still need the teacher's note).
export function applySuggestions(rows, averages) {
  const next = new Map([...rows].map(([id, row]) => [id, { ...row }]));
  let applied = 0;
  for (const row of next.values()) {
    if (row.level) continue;
    const suggestion = suggestLevel(averages.get(row.student_id)?.average);
    if (suggestion) { row.level = suggestion; applied++; }
  }
  return { rows: next, applied };
}

// Follow a student across ring transfers (student_code 'TRANSFER-<old id>') to one identity.
export function studentIdentities(students) {
  const byId = new Map(students.map(student => [student.id, student]));
  const identity = new Map();
  const root = student => {
    const seen = new Set();
    let current = student;
    while (current?.student_code?.startsWith('TRANSFER-') && !seen.has(current.id)) {
      seen.add(current.id);
      const previous = byId.get(current.student_code.slice(9));
      if (!previous) break;
      current = previous;
    }
    return current.id;
  };
  for (const student of students) identity.set(student.id, root(student));
  return identity;
}

// Administration summary of one period: per ring and for the school.
export function summarizeLevels({ teachers, students, levels, sheets = [] }) {
  const rows = teachers.map(teacher => {
    const ringStudents = students.filter(student => student.teacher_username === teacher.username);
    const ringLevels = levels.filter(row => row.teacher_username === teacher.username);
    const roster = mergeLevelRoster(ringStudents, ringLevels);
    const progress = levelProgress(roster);
    const sheet = sheets.find(row => row.teacher_username === teacher.username);
    const status = !progress.total ? 'empty' : progress.complete ? 'complete' : progress.rated ? 'partial' : 'missing';
    return { ...teacher, ...progress, status, updated_at: sheet?.updated_at || null };
  });
  const assigned = rows.filter(row => row.status !== 'empty');
  const counts = Object.fromEntries(LEVELS.map(level => [level.key, assigned.reduce((sum, row) => sum + row.counts[level.key], 0)]));
  const rated = assigned.reduce((sum, row) => sum + row.rated, 0);
  const total = assigned.reduce((sum, row) => sum + row.total, 0);
  return {
    rows, counts, rated, total,
    percents: Object.fromEntries(LEVELS.map(level => [level.key, rated ? counts[level.key] / rated : 0])),
    teachersComplete: assigned.filter(row => row.status === 'complete').length,
    teachersTotal: assigned.length,
  };
}

// Struggling students with the teacher's reason, ordered by ring then name.
export function followUpList({ teachers, students, levels }) {
  const names = new Map(students.map(student => [student.id, student]));
  const order = new Map(teachers.map((teacher, index) => [teacher.username, index]));
  return levels.filter(row => row.level === 'struggling').map(row => ({
    student_id: row.student_id,
    name: names.get(row.student_id)?.full_name || 'طالب',
    className: names.get(row.student_id)?.source_class || '',
    teacher: teachers.find(teacher => teacher.username === row.teacher_username),
    note: row.note || '',
  })).sort((a, b) => (order.get(a.teacher?.username) ?? 99) - (order.get(b.teacher?.username) ?? 99) || a.name.localeCompare(b.name, 'ar'));
}

// How students moved between two periods (the same student across transfers).
export function levelMovement({ students, previous = [], current = [] }) {
  const identity = studentIdentities(students);
  const before = new Map(previous.map(row => [identity.get(row.student_id) || row.student_id, row.level]));
  const pairs = current.map(row => ({ from: before.get(identity.get(row.student_id) || row.student_id), to: row.level }))
    .filter(pair => pair.from && pair.to);
  const transitions = {};
  for (const { from, to } of pairs) transitions[`${from}>${to}`] = (transitions[`${from}>${to}`] || 0) + 1;
  return {
    compared: pairs.length,
    improved: pairs.filter(pair => levelRank(pair.to) > levelRank(pair.from)).length,
    declined: pairs.filter(pair => levelRank(pair.to) < levelRank(pair.from)).length,
    same: pairs.filter(pair => pair.to === pair.from).length,
    transitions,
  };
}

// «التحكم في الطلاب والحلقات» — pure helpers (student-control-center.sql supplies the rows).
// A student who moved rings has several records linked by student_code 'TRANSFER-<old id>' (`prev`).
// buildPeople joins them into one person with his whole journey; the work in each ring stays
// with the record (and the teacher) it was done for.

export const normalizeArabic = value => String(value ?? '')
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ').trim().toLowerCase();

const COUNTS = ['weekly', 'monthly', 'levels', 'honors', 'khairkom', 'knight'];

export function buildPeople(students = []) {
  const byId = new Map(students.map(row => [row.id, row]));
  const rootOf = row => {
    let current = row; const seen = new Set();
    while (current?.prev && byId.has(current.prev) && !seen.has(current.id)) { seen.add(current.id); current = byId.get(current.prev); }
    return current.id;
  };
  const groups = new Map();
  for (const row of students) {
    const key = rootOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()].map(([key, records]) => {
    records.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const current = records.find(row => row.active) || records.at(-1);
    const totals = Object.fromEntries(COUNTS.map(field => [field, records.reduce((sum, row) => sum + (Number(row[field]) || 0), 0)]));
    const journey = records.map(row => row.teacher).filter((teacher, i, list) => i === 0 || teacher !== list[i - 1]);
    return { key, id: current.id, name: current.name, teacher: current.teacher, active: records.some(row => row.active),
      class: current.class || '', records, totals, journey, linked: records.some(row => row.linked),
      search: normalizeArabic(current.name) };
  });
}

export const matchesQuery = (person, query) => {
  const words = normalizeArabic(query).split(' ').filter(Boolean);
  return words.every(word => person.search.replace(/ /g, '').includes(word.replace(/ /g, '')) || person.search.includes(word));
};

// Active students whose names are the same after normalisation, in any ring.
export function duplicateGroups(people) {
  const groups = new Map();
  for (const person of people.filter(row => row.active)) {
    const key = person.search.replace(/ /g, '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(person);
  }
  return [...groups.values()].filter(list => list.length > 1).sort((a, b) => a[0].name.localeCompare(b[0].name, 'ar'));
}

export const totalWork = totals => COUNTS.reduce((sum, field) => sum + (totals?.[field] || 0), 0);

export function impactText(people) {
  const sum = field => people.reduce((total, person) => total + (person.totals[field] || 0), 0);
  const parts = [[sum('weekly'), 'تقييم أسبوعي'], [sum('monthly'), 'تقرير شهري'], [sum('levels'), 'تقدير مستوى'],
    [sum('honors'), 'تكريم فصلي'], [sum('khairkom'), 'ترشيح خيركم'], [sum('knight'), 'فارس أسبوع']]
    .filter(([n]) => n > 0).map(([n, label]) => `${new Intl.NumberFormat('ar-EG').format(n)} ${label}`);
  const links = people.filter(person => person.linked).length;
  if (links) parts.push(`${new Intl.NumberFormat('ar-EG').format(links)} رابط تقرير ولي أمر`);
  return parts.length ? parts.join('، ') : 'لا توجد له تقارير محفوظة';
}

export const DELETE_REASONS = ['ليس طالبًا في المدرسة', 'انتقل من المدرسة', 'اسم مكرر', 'أُدخل بالخطأ'];
export const ARCHIVE_REASONS = ['انقطع عن الحلقة', 'انتقل من المدرسة', 'إجازة طويلة'];

export const ACTION_LABELS = { delete: 'حذف نهائي', restore: 'استرجاع', transfer: 'نقل', archive: 'أرشفة', unarchive: 'إعادة من الأرشيف', rename: 'تعديل الاسم' };

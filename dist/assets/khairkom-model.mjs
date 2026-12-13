import { compareByClass } from './class-order.mjs?v=1';
const arabicNumber = value => new Intl.NumberFormat('ar-EG').format(value);

export const nominationRoundLabels = { 1: 'الترشيح الأول', 2: 'الترشيح الثاني', 3: 'الترشيح الثالث', 4: 'الترشيح الرابع' };
const fromNasToDuha = 31;
// Rounds 3 and 4: memorization or recitation, and the extra choice «من الناس للضحى».
export const openRound = period => period === 3 || period === 4;

// The juz as teachers call them: by their opening words (جزء عمّ، جزء تبارك …).
export const JUZ_NAMES = ['الم', 'سيقول', 'تلك الرسل', 'لن تنالوا', 'والمحصنات', 'لا يحب الله', 'وإذا سمعوا', 'ولو أننا',
  'قال الملأ', 'واعلموا', 'يعتذرون', 'وما من دابة', 'وما أبرئ', 'ربما', 'سبحان', 'قال ألم', 'اقترب', 'قد أفلح',
  'وقال الذين', 'أمن خلق', 'اتل ما أوحي', 'ومن يقنت', 'وما لي', 'فمن أظلم', 'إليه يرد', 'حم', 'قال فما خطبكم',
  'قد سمع', 'تبارك', 'عمّ'];
// The surah each juz opens with (Tanzil metadata, as in quran-juz.mjs).
export const JUZ_OPENING = ['الفاتحة', 'البقرة ١٤٢', 'البقرة ٢٥٣', 'آل عمران ٩٣', 'النساء ٢٤', 'النساء ١٤٨', 'المائدة ٨٢',
  'الأنعام ١١١', 'الأعراف ٨٨', 'الأنفال ٤١', 'التوبة ٩٣', 'هود ٦', 'يوسف ٥٣', 'الحجر', 'الإسراء', 'الكهف ٧٥', 'الأنبياء',
  'المؤمنون', 'الفرقان ٢١', 'النمل ٥٦', 'العنكبوت ٤٦', 'الأحزاب ٣١', 'يس ٢٨', 'الزمر ٣٢', 'فصلت ٤٧', 'الأحقاف',
  'الذاريات ٣١', 'المجادلة', 'الملك', 'النبأ'];

export function juzName(part) {
  return part === fromNasToDuha ? 'من الناس للضحى' : `جزء ${JUZ_NAMES[part - 1] || arabicNumber(part)}`;
}

export function testPartOptions(period) {
  return Array.from({length:openRound(period) ? fromNasToDuha : 30}, (_, index) => index + 1);
}

export function testPartLabel(part, period = 1) {
  if (part === fromNasToDuha) return 'من الناس للضحى';
  return period === 4 ? `${juzName(part)} (${arabicNumber(part)})` : `الجزء ${arabicNumber(part)}`;
}

export function nominationType(period, parts) {
  return openRound(period) && Array.isArray(parts) && parts.length === 0 ? 'recitation' : 'memorization';
}

export function nominationGroups(rows, period) {
  const sections = [{ title: 'الحفظ', type: 'memorization', rows: [] }];
  if (openRound(period)) sections.push({ title: 'تحسين التلاوة', type: 'recitation', rows: [] });
  for (const row of rows) {
    const type = nominationType(period, row.test_parts);
    sections[type === 'recitation' ? 1 : 0].rows.push(row);
  }
  return sections;
}

// The RPC commits the entire batch in one transaction and returns its saved set.
// Keep the acknowledged rows visible without reloading unrelated dashboard data.
export function applySavedNominations(data, saved, teacher, term, rows) {
  if (!saved?.id || saved.teacher_username !== teacher || saved.term_id !== term || !Number.isInteger(saved.version) || saved.version < 1) {
    throw new Error('لم يصل تأكيد واضح للحفظ. اضغط تحديث البيانات للتحقق قبل إعادة المحاولة.');
  }
  return {
    ...data,
    sets: [...data.sets.filter(s=>s.teacher_username!==teacher || data.rows.some(r=>r.external && r.set_id===s.id)), {...saved}],
    rows: [...data.rows.filter(r=>r.teacher_username!==teacher || r.external), ...rows.map(r=>({...r,test_parts:[...r.test_parts],set_id:saved.id,teacher_username:teacher,nominated:true}))],
  };
}

export function normalizeIdentityNumber(value) {
  return String(value ?? '')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s-]/g, '');
}

export function validIdentityNumber(value) {
  return /^[0-9]{6,20}$/.test(normalizeIdentityNumber(value));
}

export function validTestParts(parts, period = 1) {
  const max = openRound(period) ? fromNasToDuha : 30;
  return Array.isArray(parts) && parts.length > 0 && parts.length <= max
    && parts.every(part => Number.isInteger(part) && part >= 1 && part <= max)
    && new Set(parts).size === parts.length;
}

export function formatTestParts(parts, period = 1) {
  if (!validTestParts(parts, period)) return 'لم تُحدَّد أجزاء الاختبار بعد';
  const ordered = [...parts].sort((a, b) => a - b);
  const ranges = [];
  for (const part of ordered) {
    const last = ranges.at(-1);
    if (part !== fromNasToDuha && last && part === last[1] + 1) last[1] = part;
    else ranges.push([part, part]);
  }
  return ranges.map(([start, end]) => start === end
    ? testPartLabel(start, period)
    : period === 4 ? `من ${testPartLabel(start, 4)} إلى ${testPartLabel(end, 4)}`
    : `من الجزء ${arabicNumber(start)} إلى ${arabicNumber(end)}`).join('، ');
}

export function filterNominations(data, teachers, filters = {}, period = 1) {
  const students = new Map((data.students || []).map(s => [s.id, s]));
  const owners = new Map(teachers.map(t => [t.username, t]));
  const allowed = testPartOptions(period);
  const parts = [...new Set((filters.parts || []).map(Number))].filter(part => allowed.includes(part));
  return (data.rows || []).filter(row => {
    if (filters.teacher && row.teacher_username !== filters.teacher) return false;
    const className = students.get(row.student_id)?.source_class || owners.get(row.teacher_username)?.class_name || '';
    if (filters.className && className !== filters.className) return false;
    if (!parts.length) return true;
    const selected = row.test_parts || [];
    return filters.mode === 'any' ? parts.some(p => selected.includes(p)) : parts.every(p => selected.includes(p));
  }).sort((a,b) => compareByClass(owners.get(a.teacher_username) || { full_name: a.teacher_username }, owners.get(b.teacher_username) || { full_name: b.teacher_username }) || (students.get(a.student_id)?.full_name || '').localeCompare(students.get(b.student_id)?.full_name || '', 'ar'));
}

export function nominationFilterLabel(filters, teachers, period = 1) {
  const labels = [];
  if (filters.teacher) labels.push('المعلم: ' + (teachers.find(t=>t.username===filters.teacher)?.full_name || filters.teacher));
  if (filters.className) labels.push('الفصل: ' + filters.className);
  if (filters.parts?.length) labels.push((filters.mode === 'any' ? 'أي جزء من: ' : 'جميع الأجزاء معًا: ') + formatTestParts(filters.parts, period));
  return labels.length ? labels.join(' · ') : 'جميع المرشحين · دون فلترة';
}

// Apply a confirmed edit before a separate network refresh can fail.
export function applyEditedNominee(data, saved, args) {
  if (saved?.saved !== true || saved.version !== args.p_version + 1) throw new Error('لم يصل تأكيد واضح للحفظ. حدّث البيانات للتحقق.');
  return {...data,
    sets:data.sets.map(s=>s.id===args.p_set?{...s,version:saved.version}:s),
    rows:data.rows.map(r=>r.set_id===args.p_set&&r.student_id===args.p_student?{...r,identity_number:args.p_identity,test_parts:[...args.p_parts]}:r),
    students:data.students.map(s=>s.id===args.p_student?{...s,full_name:args.p_name}:s)
  };
}

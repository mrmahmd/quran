import {SURAHS} from './quran-surahs.mjs';
import {validSurahList, isSurahRevision} from './revision-surahs.mjs?v=periods1';
import {periodTwoMemorizationProblem} from './period-two-model.mjs?v=periods1';
export {SURAHS};
export const emptyMonthly = student_id => ({ student_id, memorization: { none: false, text: '', range: {from_surah:null,from_ayah:null,to_surah:null,to_ayah:null} }, revision: { none: false, text: '', range: {from_surah:null,from_ayah:null,to_surah:null,to_ayah:null} }, note: '' });
const monthlyAmounts = [['memorization', 'الحفظ'], ['revision', 'المراجعة']];
// A written amount saved as free text, without start and end verses.
export const monthlyFreeText = value => value?.none === false && typeof value.text === 'string' && !!value.text.trim() && (!value.range || typeof value.range !== 'object') && !isSurahRevision(value);
// requireRange: the school asked this teacher, for this month, to give start and end verses
// instead of free text. Legacy free-written amounts then count as incomplete.
// periodTwo: the second period (report-periods.sql): memorization continues from the first period,
// revision is a list of whole surahs. Amounts saved before that rule count as incomplete.
export function monthlyProblem(row, {requireRange = false, periodTwo = false} = {}) {
  for (const [key, label] of monthlyAmounts) {
    const value = row?.[key];
    if (typeof value?.none !== 'boolean' || typeof value.text !== 'string' || value.text.length > 1000) return label;
    if (value.none ? value.text !== '' : !value.text.trim()) return label;
    if (!value.none && value.range && !validMonthlyRange(value.range)) return label;
    if (!value.none && isSurahRevision(value) && (key !== 'revision' || value.range || !validSurahList(value.surahs) || !value.surahs.length)) return label;
    if (requireRange && monthlyFreeText(value)) return label;
    if (periodTwo && !value.none && value.absent !== true) {
      if (key === 'revision' && !isSurahRevision(value)) return label;
      if (key === 'memorization' && (!value.range || periodTwoMemorizationProblem(value))) return label;
    }
  }
  return typeof row.note !== 'string' || row.note.length > 500 ? 'الملاحظة' : '';
}
export function monthlyDraftProblem(row) {
  for (const [key, label] of monthlyAmounts) {
    const value = row[key];
    if (typeof value?.none !== 'boolean' || typeof value.text !== 'string' || value.text.length > 1000) return label;
    if (value.none) {
      if (value.text) return label;
      continue;
    }
    if (isSurahRevision(value)) { if (key !== 'revision' || Object.hasOwn(value, 'range') || !validSurahList(value.surahs)) return label; continue; }
    if (!Object.hasOwn(value, 'range')) continue;
    const range = value.range;
    if (!range || typeof range !== 'object' || Array.isArray(range)) return label;
    for (const side of ['from', 'to']) {
      const surah = range[`${side}_surah`], ayah = range[`${side}_ayah`];
      if (surah != null && (!Number.isInteger(surah) || surah < 1 || surah > SURAHS.length)) return label;
      if (ayah != null && (!Number.isInteger(ayah) || ayah < 1 || ayah > (SURAHS[surah - 1]?.verses ?? 286))) return label;
    }
    if (range.from_surah != null && range.from_surah === range.to_surah && range.to_ayah != null && range.from_ayah > range.to_ayah) return label;
  }
  return typeof row.note !== 'string' || row.note.length > 500 ? 'الملاحظة' : '';
}
export function termMonths(term) {
  if (!term) return [];
  const months=[];let date=new Date(`${term.starts_on.slice(0,7)}-01T00:00:00Z`);
  for(let i=0;i<4;i++){months.push(date.toISOString().slice(0,10));date.setUTCMonth(date.getUTCMonth()+1);}
  return months;
}
// Report periods (report-periods.sql): the first two months are the first period; the third month
// holds the second period; the fourth month is not used.
export const monthlyLabel = (term, month) => ['الفترة الأولى · الشهر الأول','الفترة الأولى · الشهر الثاني','الفترة الثانية','الشهر الرابع'][termMonths(term).indexOf(month)] || 'تقرير الفترة';
export const reportMonths = term => termMonths(term).slice(0, 3);
export const periodOneMonths = term => termMonths(term).slice(0, 2);
export const isPeriodTwo = (term, month) => !!month && termMonths(term)[2] === month;
export function validMonthlyRange(r) {
 const from=SURAHS.find(s=>s.number===r?.from_surah),to=SURAHS.find(s=>s.number===r?.to_surah);
 return !!from && !!to && Number.isInteger(r.from_ayah)&&r.from_ayah>=1&&r.from_ayah<=from.verses&&Number.isInteger(r.to_ayah)&&r.to_ayah>=1&&r.to_ayah<=to.verses&&(r.from_surah!==r.to_surah||r.from_ayah<=r.to_ayah);
}
export function monthlyRangeText(r) {
 if(!validMonthlyRange(r))return '';
 return `من سورة ${SURAHS[r.from_surah-1].name} آية ${r.from_ayah} إلى سورة ${SURAHS[r.to_surah-1].name} آية ${r.to_ayah}`;
}

export function monthlyProgress(rows, options) {
 const list=[...rows], total=list.length, completed=list.filter(row=>!monthlyProblem(row,options)).length;
 return {total,completed,remaining:total-completed,percent:total?Math.floor(completed*100/total):0,complete:total>0&&completed===total};
}

export function applyMonthlyAmounts(rows, studentIds, amounts, options) {
 const ids=new Set(studentIds), kinds=Object.keys(amounts);
 if(!ids.size || !kinds.length || kinds.some(k=>!['memorization','revision'].includes(k))) throw new Error('اختر الطلاب والمقدار المطلوب تطبيقه.');
 const source=new Map(rows.map(r=>[r.student_id,r]));
 if([...ids].some(id=>!source.has(id))) throw new Error('أحد الطلاب ليس ضمن تقرير الحلقة.');
 for(const kind of kinds){const probe=emptyMonthly('check');probe.memorization={none:true,text:''};probe.revision={none:true,text:''};probe[kind]=amounts[kind];if(monthlyProblem(probe,options))throw new Error('أكمل السور والآيات الصحيحة للمقدار المحدد.');}
 if(rows.some(row=>ids.has(row.student_id)&&monthlyAbsent(row))) throw new Error('ألغِ الغياب قبل تطبيق مقدار لهذا الطالب.');
 return rows.map(row=>ids.has(row.student_id)?{...row,...structuredClone(amounts)}:row);
}

export function copyMonthlyAmounts(rows, sourceId, studentIds, options) {
 const source=rows.find(row=>row.student_id===sourceId);
 if(!source || monthlyAbsent(source) || monthlyProblem(source,options)) throw new Error('أكمل مقدار الحفظ والمراجعة للطالب أولًا، أو اختر «لا يوجد».');
 if(studentIds.includes(sourceId)) throw new Error('اختر طلابًا آخرين غير الطالب المصدر.');
 return applyMonthlyAmounts(rows,studentIds,{memorization:source.memorization,revision:source.revision},options);
}

export function copyMemorizationToRevision(row, options) {
 if (monthlyAbsent(row)) throw new Error('الطالب مسجل غائبًا.');
 if (!row) throw new Error('لم يتم العثور على بيانات الطالب.');
 return applyMonthlyAmounts([row],[row.student_id],{revision:row.memorization},options)[0];
}

// Attendance is stored inside the existing JSON amounts, through the same versioned save.
export const monthlyAbsent = row => row?.memorization?.absent === true && row?.revision?.absent === true;
export function setMonthlyAbsent(row, absent) {
 if (absent === monthlyAbsent(row)) return row;
 const next={...row};
 for(const kind of ['memorization','revision']) next[kind]=absent
  ? {none:true,text:'',absent:true,before_absence:structuredClone(row[kind])}
  : structuredClone(row[kind].before_absence || emptyMonthly(row.student_id)[kind]);
 return next;
}

// A student added to the ring after a month ended (Riyadh time) is not part of that month's report,
// unless something was saved for him in it. month: 'YYYY-MM-01'. Mirrors quran_private.save_monthly.
export function joinedByMonthEnd(student, month) {
 const parts=/^(\d{4})-(\d{2})-01$/.exec(month||'');
 if(!parts||!student?.created_at)return true;
 const end=Date.UTC(Number(parts[1]),Number(parts[2]),1)-3*3600*1000; // first day of next month, 00:00 Riyadh (UTC+3)
 return new Date(student.created_at).getTime()<end;
}

// The month passed to the join-date rule: none for a month listed in monthly_roster_exceptions
// (monthly-roster-exceptions.sql), where every active student of the teacher counts.
export const rosterMonth = (exceptions, username, month) =>
 (exceptions||[]).some(row=>row.teacher_username===username&&row.month_start===month) ? '' : month;

// historyOnly: a month recorded before the ring changed class (class-change.mjs) lists only the
// students saved in it; the students who joined at the change have that month with their former teacher.
export function mergeMonthlyRoster(students, entries, pending=[], {historyOnly=false,month=''}={}) {
 const saved=new Map(entries.map(row=>[row.student_id,row])),drafts=new Map(pending.map(row=>[row.student_id,row]));
 return new Map(students.filter(s=>(!historyOnly&&s.active&&joinedByMonthEnd(s,month))||saved.has(s.id)).map(s=>[s.id,structuredClone(drafts.get(s.id)||saved.get(s.id)||emptyMonthly(s.id))]));
}

const monthlyContent = row => JSON.stringify([row.memorization,row.revision,row.note]);
export const monthlySavedComplete = (row,saved,options) => !!saved && !monthlyProblem(row,options) && monthlyContent(row)===monthlyContent(saved);
export const monthlyHasChanges = (rows,entries) => {
 const saved=new Map(entries.map(r=>[r.student_id,r]));
 return [...rows].some(row=>monthlyContent(row)!==monthlyContent(saved.get(row.student_id)||emptyMonthly(row.student_id)));
};
// The existing versioned RPC requires the whole roster. Only the chosen student's
// draft is submitted; other students retain their last saved amounts.
export function monthlyStudentPayload(rows,entries,studentId,options) {
 const list=[...rows],selected=list.find(r=>r.student_id===studentId);
 if(!selected || monthlyProblem(selected,options))throw new Error('أكمل مقدار الحفظ والمراجعة للطالب أولًا، أو حدده غائبًا.');
 const saved=new Map(entries.map(r=>[r.student_id,r]));
 return list.map(row=>structuredClone(row.student_id===studentId?row:saved.get(row.student_id)||emptyMonthly(row.student_id)));
}

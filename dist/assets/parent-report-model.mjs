// Parent report model: the three periods of the term, their comparison and the advice for the parent.
// Pure functions (no DOM) so the page and the tests share them.
import { monthlyAmount, compare } from './monthly-comparison-model.mjs?v=periods3c';

export const PERIOD_NAMES = ['الفترة الأولى', 'الفترة الثانية', 'الفترة الثالثة'];
// School weeks of the second and third periods this term (period-one-model.mjs periodWeeks).
// The first period is compared by totals, as in the administration's comparison; later periods by the
// average ayat per week, because they differ in length.
export const PERIOD_WEEKS = [null, 4, 8];

const EMPTY = Object.freeze({ count: null, label: 'لم يُسجَّل' });

// Always three slots. A period after the last visible one is «locked» (not shown to parents yet);
// an earlier visible period with no record is «empty».
export function buildPeriods(months = []) {
  let last = months.length - 1;
  while (last >= 0 && !months[last]) last -= 1;
  const periods = PERIOD_NAMES.map((name, index) => {
    const month = months[index];
    if (index > last) return { index, name, state: 'locked', memorization: EMPTY, revision: EMPTY };
    if (!month) return { index, name, state: 'empty', memorization: EMPTY, revision: EMPTY };
    return { index, name, state: 'shown', memorization: monthlyAmount(month.memorization), revision: monthlyAmount(month.revision) };
  });
  periods.forEach((period, index) => {
    const previous = periods[index - 1];
    period.change = { memorization: null, revision: null };
    if (!previous || period.state === 'locked') return;
    const weeks = PERIOD_WEEKS[index - 1] && PERIOD_WEEKS[index] ? [PERIOD_WEEKS[index - 1], PERIOD_WEEKS[index]] : null;
    period.change.memorization = compare(previous.memorization, period.memorization, weeks);
    period.change.revision = compare(previous.revision, period.revision, weeks);
  });
  return periods;
}

export const visiblePeriods = periods => periods.filter(period => period.state !== 'locked');

// Sum of the recorded ayat; null when nothing is recorded as a number.
export function totalOf(periods, kind) {
  const counts = visiblePeriods(periods).map(period => period[kind].count).filter(count => count !== null);
  return counts.length ? counts.reduce((sum, count) => sum + count, 0) : null;
}

// Each visible period's share of the total, for the ring chart. Shares add up to 100 (largest remainder).
export function shares(periods, kind) {
  const rows = visiblePeriods(periods).map(period => ({ index: period.index, name: period.name, count: period[kind].count ?? 0 }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (!total) return { total: 0, rows: rows.map(row => ({ ...row, percent: 0 })) };
  const raw = rows.map(row => row.count * 100 / total);
  const percents = raw.map(Math.floor);
  let left = 100 - percents.reduce((a, b) => a + b, 0);
  raw.map((value, i) => [value - Math.floor(value), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { percents[i] += 1; left -= 1; } });
  return { total, rows: rows.map((row, i) => ({ ...row, percent: percents[i] })) };
}

// The memorization trend of the latest visible period against the one before it.
export function latestTrend(periods) {
  const shown = visiblePeriods(periods);
  if (shown.length < 2) return { state: 'single', period: shown.at(-1) || null, previous: null, result: null };
  const period = shown.at(-1), previous = shown.at(-2);
  return { state: period.change.memorization?.state || 'unavailable', period, previous, result: period.change.memorization };
}

// How much a comparison moved: ayat per week when the periods are compared by weeks, otherwise ayat.
export const movedBy = result => result.weeklyChange ?? result.change;
export const isUp = result => result.state === 'new' || (result.state === 'up');

const ADVICE = {
  up: {
    title: 'تقدّم واضح يستحق الاحتفاء',
    lead: name => `ما شاء الله! زاد حفظ ${name} في الفترة الأخيرة. هذا ثمرة جهده وتشجيعكم، فاحرصوا على أن يستمر هذا الإيقاع.`,
    tips: [
      ['احتفِ بإنجازه', 'كلمة ثناء أمام الأسرة أو مكافأة صغيرة عند إتمام سورة تزيد حبّه للقرآن.'],
      ['ثبّت ما حفظه', 'التقدّم السريع يحتاج مراجعة منتظمة؛ اطلب منه تسميع ورد قديم مرة في الأسبوع.'],
      ['هدف أعلى بهدوء', 'اتفقوا معه على هدف صغير للفترة القادمة يناسب قدرته دون ضغط.'],
    ],
  },
  new: {
    title: 'بداية مباركة',
    lead: name => `بدأ ${name} الحفظ في الفترة الأخيرة، وهي خطوة جميلة تستحق التشجيع حتى تصبح عادة يومية.`,
    tips: [
      ['وقت ثابت يوميًا', 'عشر دقائق في وقت محدد (بعد الفجر أو قبل النوم) تصنع عادة تدوم.'],
      ['استمع لورده', 'سماعكم لما حفظه يمنحه الثقة ويكشف مواضع التعثّر مبكرًا.'],
      ['احتفِ بالخطوة الأولى', 'الثناء على البداية يصنع الدافع لما بعدها.'],
    ],
  },
  same: {
    title: 'ثبات جميل على نفس المعدل',
    lead: name => `حافظ ${name} على معدّل حفظه في الفترة الأخيرة. الثبات نعمة، وبقليل من التشجيع يمكن أن يزيد بإذن الله.`,
    tips: [
      ['زيادة خفيفة', 'آية إضافية واحدة في الأسبوع كافية لنقلة ملحوظة في الفترة القادمة.'],
      ['القديم قبل الجديد', 'شجّعه على مراجعة ما حفظه قبل البدء في الحفظ الجديد.'],
      ['شاركه وردَه', 'اقرؤوا معه في الصلاة ما حفظه؛ فهذا أثبت للحفظ وأحبّ إليه.'],
    ],
  },
  down: {
    title: 'يحتاج دعمكم في البيت',
    lead: name => `قلّ معدّل حفظ ${name} قليلًا في الفترة الأخيرة. هذا أمر طبيعي يحدث للجميع، ومتابعتكم الهادئة تعيده إلى نشاطه بإذن الله.`,
    tips: [
      ['اسأله بلطف', 'تحدّث معه عن سبب التراجع (وقت، صعوبة، انشغال) دون لوم، واسمع منه.'],
      ['ورد يومي قصير', 'خمس إلى عشر دقائق يوميًا أفضل من جلسة طويلة متقطعة.'],
      ['تواصل مع المعلم', 'المعلم شريككم؛ اتفقوا معًا على خطة بسيطة للفترة القادمة.'],
    ],
  },
  single: {
    title: 'بداية الرحلة',
    lead: name => `هذا أول تقرير لـ ${name} في هذا الفصل. ستظهر المقارنة بين الفترات عند إضافة الفترة التالية.`,
    tips: [
      ['استمع لورده يوميًا', 'عشر دقائق تسمع فيها ما حفظه تصنع فرقًا كبيرًا في ثباته.'],
      ['القديم قبل الجديد', 'شجّعه على مراجعة ما حفظه سابقًا قبل البدء في الحفظ الجديد.'],
      ['احتفِ بإنجازه', 'كلمة ثناء أو مكافأة صغيرة عند إتمام سورة تزيد حبّه للقرآن.'],
    ],
  },
};
ADVICE.unavailable = { ...ADVICE.single, lead: name => `نتابع مع ${name} حفظه ومراجعته في كل فترة. استمرار التشجيع في البيت هو سرّ الثبات.` };

export function adviceFor(periods, firstName = 'ابنكم') {
  const { state } = latestTrend(periods);
  const advice = ADVICE[state] || ADVICE.unavailable;
  const revisionTotal = totalOf(periods, 'revision');
  const tips = advice.tips.map(([title, text]) => ({ title, text }));
  // No recorded revision at all: make revision the first tip.
  if (revisionTotal === 0) tips.splice(0, 1, { title: 'المراجعة أساس الحفظ', text: 'لم تُسجَّل مراجعة في هذه الفترات؛ خصّصوا معه يومين في الأسبوع لمراجعة ما حفظه.' });
  return { tone: state, title: advice.title, lead: advice.lead(firstName), tips };
}

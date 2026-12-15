import test from 'node:test';
import assert from 'node:assert/strict';
import { JUZ_NAMES, JUZ_SURAHS, juzName, juzSurahs, juzFullLabel, testPartLabel, testPartOptions, formatTestParts, validTestParts, nominationType, nominationGroups, nominationRoundLabels } from '../dist/assets/khairkom-model.mjs';
import { studentState, priorLines, roundsText, draftRows, draftProblems, initials, choicesText, nomineesText } from '../dist/assets/khairkom-round-four.mjs';
import { filterIssues, teacherMessage, splitBlocked, studentsCount } from '../dist/assets/platform-issues-view.mjs';

test('round 4 names the juz by their opening words', () => {
  assert.equal(JUZ_NAMES.length, 30);
  assert.equal(juzName(30), 'جزء عمّ');
  assert.equal(juzName(29), 'جزء تبارك');
  assert.equal(JUZ_SURAHS.length, 30);
  assert.equal(testPartLabel(29, 4), 'الجزء ٢٩: من سورة الملك إلى سورة المرسلات — جزء تبارك');
  assert.equal(juzFullLabel(30), 'الجزء ٣٠: من سورة النبأ إلى سورة الناس — جزء عمّ');
  assert.equal(juzSurahs(2), 'سورة البقرة من آية ١٤٢ إلى ٢٥٢');
  assert.equal(juzSurahs(17), 'من سورة الأنبياء إلى سورة الحج');
  assert.equal(juzSurahs(28, 30), 'من سورة المجادلة إلى سورة الناس');
  assert.equal(testPartLabel(29, 2), 'الجزء ٢٩');
  assert.equal(testPartLabel(31, 4), 'من الناس للضحى');
  assert.equal(testPartLabel(31, 3), 'من الناس للضحى');
  assert.equal(nominationRoundLabels[4], 'الترشيح الرابع');
});

test('round 4 ranges read with names and keep earlier rounds unchanged', () => {
  assert.equal(formatTestParts([30, 29, 28], 4), 'الأجزاء من ٢٨ إلى ٣٠: من سورة المجادلة إلى سورة الناس — من جزء قد سمع إلى جزء عمّ');
  assert.equal(formatTestParts([30, 1], 4), 'الجزء ١: من سورة الفاتحة إلى سورة البقرة — جزء الم؛ الجزء ٣٠: من سورة النبأ إلى سورة الناس — جزء عمّ');
  assert.equal(formatTestParts([31, 30], 4), 'من الناس للضحى؛ الجزء ٣٠: من سورة النبأ إلى سورة الناس — جزء عمّ');
  assert.equal(formatTestParts([29, 30], 2), 'من الجزء ٢٩ إلى ٣٠');
});

test('round 4 accepts recitation and the Nas–Duha choice like round 3', () => {
  assert.equal(testPartOptions(4).length, 31);
  assert.equal(validTestParts([31], 4), true);
  assert.equal(validTestParts([31], 2), false);
  assert.equal(nominationType(4, []), 'recitation');
  assert.deepEqual(nominationGroups([{ test_parts: [] }, { test_parts: [30] }], 4).map(g => g.rows.length), [1, 1]);
});

test('student cards follow nomination, block, report and lifted block', () => {
  const prior = [{ period_no: 2, teacher_name: 'أ. سالم', ring: '5A', kind: 'memorization', how: 'student' }];
  assert.equal(studentState({ prior: [] }, false), 'available');
  // Round 4 is open to every student: an earlier nomination is information, not a lock.
  assert.equal(studentState({ prior }, false), 'previous');
  assert.equal(studentState({ prior, issue: { status: 'open' } }, false), 'previous');
  assert.equal(studentState(undefined, false), 'unknown');
  assert.equal(studentState({ prior }, true), 'chosen');
  assert.deepEqual(priorLines(prior), ['الترشيح الثاني · أ. سالم (\u20685A\u2069) · حفظ']);
  assert.equal(roundsText([{ period_no: 3 }, { period_no: 1 }, { period_no: 3 }]), 'الترشيح الأول والترشيح الثالث');
  assert.equal(initials('محمد أحمد علي'), 'مأ');
});

test('draft rows are normalized and problems name the student', () => {
  const draft = new Map([
    ['a', { type: 'memorization', parts: new Set([30, 29]), identity: '٢٣٠١٢٣٤٥٦٧' }],
    ['b', { type: 'recitation', parts: new Set([5]), identity: '1234567', level: 3 }],
    ['c', { type: 'memorization', parts: new Set(), identity: '1234567' }],
    ['d', { type: 'recitation', parts: new Set(), identity: '1234568', level: null }],
  ]);
  const rows = draftRows(draft);
  assert.deepEqual(rows[0], { student_id: 'a', nomination_type: 'memorization', test_parts: [29, 30], identity_number: '2301234567' });
  assert.deepEqual(rows[1].test_parts, []);
  assert.equal(rows[1].recitation_level, 3);
  assert.equal(rows[3].recitation_level, null);
  const problems = draftProblems(draft, new Map([['c', 'عمر'], ['d', 'زيد']]));
  assert.deepEqual(problems.map(p => p.id), ['c', 'd']);
  assert.match(problems[0].text, /عمر/);
  assert.match(problems[1].text, /مستوى تحسين التلاوة[\s\S]*زيد/);
});

test('issue inbox filters and the WhatsApp text carry the reply', () => {
  const rows = [{ category: 'khairkom_block', status: 'open' }, { category: 'account', status: 'resolved' }];
  assert.equal(filterIssues(rows, 'open').length, 1);
  assert.equal(filterIssues(rows, 'khairkom').length, 1);
  assert.equal(filterIssues(rows, 'other').length, 1);
  assert.equal(filterIssues(rows, 'closed').length, 1);
  assert.match(teacherMessage({ teacher_name: 'سالم', student_name: 'عمر', reply: 'جاهز' }), /عمر[\s\S]*جاهز/);
});

test('counts read as natural Arabic', () => {
  assert.deepEqual([1, 2, 3, 11].map(choicesText), ['اختيار واحد', 'اختياران', '٣ اختيارات', '١١ اختيارًا']);
  assert.deepEqual([1, 2, 5, 12].map(nomineesText), ['مرشح واحد', 'مرشحان', '٥ مرشحين', '١٢ مرشحًا']);
});

test('bulk unblock lists still-blocked students first and counts them in Arabic', () => {
  const { blocked, unblocked } = splitBlocked([{ student_id: 'a', unblocked: false }, { student_id: 'b', unblocked: true }, { student_id: 'c', unblocked: false }]);
  assert.deepEqual(blocked.map(r => r.student_id), ['a', 'c']);
  assert.deepEqual(unblocked.map(r => r.student_id), ['b']);
  assert.deepEqual(splitBlocked(null), { blocked: [], unblocked: [] });
  assert.equal(studentsCount(1), 'طالب واحد');
  assert.equal(studentsCount(2), 'طالبين');
  assert.equal(studentsCount(5), '٥ طلاب');
  assert.equal(studentsCount(15), '١٥ طالبًا');
});

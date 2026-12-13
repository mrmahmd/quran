import test from 'node:test';
import assert from 'node:assert/strict';
import { JUZ_NAMES, juzName, testPartLabel, testPartOptions, formatTestParts, validTestParts, nominationType, nominationGroups, nominationRoundLabels } from '../dist/assets/khairkom-model.mjs';
import { studentState, priorLines, roundsText, draftRows, draftProblems, initials, choicesText, nomineesText } from '../dist/assets/khairkom-round-four.mjs';
import { filterIssues, teacherMessage } from '../dist/assets/platform-issues-view.mjs';

test('round 4 names the juz by their opening words', () => {
  assert.equal(JUZ_NAMES.length, 30);
  assert.equal(juzName(30), 'جزء عمّ');
  assert.equal(juzName(29), 'جزء تبارك');
  assert.equal(testPartLabel(29, 4), 'جزء تبارك (٢٩)');
  assert.equal(testPartLabel(29, 2), 'الجزء ٢٩');
  assert.equal(testPartLabel(31, 4), 'من الناس للضحى');
  assert.equal(nominationRoundLabels[4], 'الترشيح الرابع');
});

test('round 4 ranges read with names and keep earlier rounds unchanged', () => {
  assert.equal(formatTestParts([30, 29, 28], 4), 'من جزء قد سمع (٢٨) إلى جزء عمّ (٣٠)');
  assert.equal(formatTestParts([30, 1], 4), 'جزء الم (١)، جزء عمّ (٣٠)');
  assert.equal(formatTestParts([31, 30], 4), 'جزء عمّ (٣٠)، من الناس للضحى');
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
  assert.equal(studentState({ prior }, false), 'blocked');
  assert.equal(studentState({ prior, issue: { status: 'open' } }, false), 'pending');
  assert.equal(studentState({ prior, issue: { status: 'rejected' } }, false), 'rejected');
  assert.equal(studentState({ prior, unblocked: true, issue: { status: 'resolved' } }, false), 'unblocked');
  assert.equal(studentState(undefined, false), 'unknown');
  assert.equal(studentState({ prior }, true), 'chosen');
  assert.deepEqual(priorLines(prior), ['الترشيح الثاني · أ. سالم (\u20685A\u2069) · حفظ']);
  assert.equal(roundsText([{ period_no: 3 }, { period_no: 1 }, { period_no: 3 }]), 'الترشيح الأول والترشيح الثالث');
  assert.equal(initials('محمد أحمد علي'), 'مأ');
});

test('draft rows are normalized and problems name the student', () => {
  const draft = new Map([
    ['a', { type: 'memorization', parts: new Set([30, 29]), identity: '٢٣٠١٢٣٤٥٦٧' }],
    ['b', { type: 'recitation', parts: new Set([5]), identity: '1234567' }],
    ['c', { type: 'memorization', parts: new Set(), identity: '1234567' }],
  ]);
  const rows = draftRows(draft);
  assert.deepEqual(rows[0], { student_id: 'a', nomination_type: 'memorization', test_parts: [29, 30], identity_number: '2301234567' });
  assert.deepEqual(rows[1].test_parts, []);
  const problems = draftProblems(draft, new Map([['c', 'عمر']]));
  assert.deepEqual(problems.map(p => p.id), ['c']);
  assert.match(problems[0].text, /عمر/);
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

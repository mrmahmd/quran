import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adminIsNew, boardCards, boardCounts, defaultFilter, excerpt, filterCards, lastDecision, ownerCanEdit, ownerCanSend,
  ownerHasNewReply, ownerStatusLine, reportStatus, threadEntries, threadMarkup, wordCount,
} from '../dist/assets/nimr-weekly-review-model.mjs';

test('status of a week: nothing saved, draft, and the four stages', () => {
  assert.equal(reportStatus(null), 'empty');
  assert.equal(reportStatus({ body: 'x' }), 'draft');
  for (const status of ['draft', 'submitted', 'returned', 'accepted']) assert.equal(reportStatus({ status }), status);
});

test('al-Nimr writes and sends only while the report is new, a draft or returned', () => {
  assert.equal(ownerCanEdit(null), true);
  assert.equal(ownerCanSend(null), false);
  assert.deepEqual(['draft', 'submitted', 'returned', 'accepted'].map(status => [ownerCanEdit({ status }), ownerCanSend({ status })]),
    [[true, true], [false, false], [true, true], [false, false]]);
});

test('new reply for him, new report for the administration', () => {
  assert.equal(ownerHasNewReply({ status: 'returned', owner_seen_at: null }), true);
  assert.equal(ownerHasNewReply({ status: 'accepted', owner_seen_at: '2026-12-06T10:00:00Z' }), false);
  assert.equal(ownerHasNewReply({ status: 'submitted' }), false);
  assert.equal(adminIsNew({ status: 'submitted', seen_at: null }), true);
  assert.equal(adminIsNew({ status: 'submitted', seen_at: '2026-12-06T10:00:00Z' }), false);
  assert.equal(adminIsNew({ status: 'accepted', seen_at: null }), false);
});

test('excerpt and word count ignore formatting marks', () => {
  const body = '## الحفظ\n- **أحمد** أتم جزء عمّ\n1. محمد راجع البقرة';
  assert.equal(excerpt(body), 'الحفظ أحمد أتم جزء عمّ محمد راجع البقرة');
  assert.equal(wordCount(body), 8);
  assert.ok(excerpt('كلمة '.repeat(80), 50).endsWith('…'));
  assert.ok(excerpt('كلمة '.repeat(80), 50).length <= 51);
});

test('board: drafts stay private, started weeks without a sent report show as missing, newest first', () => {
  const weeks = ['2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'];
  const rows = [
    { week_start: '2026-11-15', status: 'accepted', body: 'a' },
    { week_start: '2026-11-22', status: 'draft', body: 'private' },
    { week_start: '2026-11-29', status: 'submitted', body: 'b', seen_at: null },
  ];
  const cards = boardCards(weeks, rows, { today: '2026-12-06', weekNumberAt: index => index + 3 });
  assert.deepEqual(cards.map(card => [card.week, card.status, card.number]), [
    ['2026-12-06', 'missing', 6], ['2026-11-29', 'submitted', 5], ['2026-11-22', 'missing', 4], ['2026-11-15', 'accepted', 3],
  ]);
  assert.equal(cards.find(card => card.week === '2026-11-22').row, null);
  const counts = boardCounts(cards);
  assert.deepEqual(counts, { submitted: 1, returned: 0, accepted: 1, missing: 2, all: 4, fresh: 1 });
  assert.equal(defaultFilter(counts), 'submitted');
  assert.equal(defaultFilter({ ...counts, submitted: 0 }), 'all');
  assert.deepEqual(filterCards(cards, 'accepted').map(card => card.week), ['2026-11-15']);
});

test('thread reads as a conversation, and the last decision is the newest', () => {
  const messages = [
    { id: 3, kind: 'submitted', at: '2026-12-07T08:00:00Z' },
    { id: 1, kind: 'submitted', at: '2026-12-06T08:00:00Z' },
    { id: 2, kind: 'returned', body: 'أضف <أسماء>', at: '2026-12-06T09:00:00Z' },
    { id: 4, kind: 'accepted', body: null, at: '2026-12-07T09:00:00Z' },
  ];
  const owner = threadEntries(messages, { owner: true });
  assert.deepEqual(owner.map(entry => entry.title), ['أرسلتَ التقرير للإدارة', 'طلبت الإدارة تعديلًا', 'أعدتَ إرسال التقرير بعد التعديل', 'اعتمدت الإدارة التقرير']);
  assert.deepEqual(threadEntries(messages).map(entry => entry.side), ['teacher', 'admin', 'teacher', 'admin']);
  assert.equal(lastDecision(messages).id, 4);
  const html = threadMarkup(owner);
  assert.ok(html.includes('&lt;أسماء&gt;') && !html.includes('<أسماء>'), 'replies are escaped');
});

test('status line under the week', () => {
  assert.match(ownerStatusLine(null), /لم يُكتب/);
  assert.match(ownerStatusLine({ status: 'draft' }), /مسودة/);
  assert.match(ownerStatusLine({ status: 'submitted', submitted_at: '2026-12-06T08:41:00Z' }), /بانتظار مراجعة الإدارة/);
  assert.match(ownerStatusLine({ status: 'submitted', submitted_at: '2026-12-06T08:41:00Z', seen_at: '2026-12-06T09:00:00Z' }), /قرأته الإدارة/);
  assert.match(ownerStatusLine({ status: 'returned', decided_at: '2026-12-06T09:00:00Z' }), /أعد الإرسال/);
});

// Mohamed al-Nimr's weekly report as an exchange with the administration (nimr-weekly-review.sql).
// Pure helpers shared by his editor and the administration board.
import { narrativeBlock, parseNarrative } from './nimr-weekly-model.mjs?v=review1';

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
export const arabicNumber = value => new Intl.NumberFormat('ar-EG').format(value);

// empty: nothing saved yet for the week.
export const reportStatuses = {
  empty: { label: 'لم يُكتب', short: 'لم يُكتب', tone: 'empty', icon: '○' },
  draft: { label: 'مسودة', short: 'مسودة', tone: 'draft', icon: '✎' },
  submitted: { label: 'بانتظار المراجعة', short: 'مُرسل', tone: 'submitted', icon: '➤' },
  returned: { label: 'يحتاج تعديل', short: 'يحتاج تعديل', tone: 'returned', icon: '↩' },
  accepted: { label: 'معتمد', short: 'معتمد', tone: 'accepted', icon: '✓' },
};
export const reportStatus = row => (row && reportStatuses[row.status] ? row.status : row ? 'draft' : 'empty');
export const statusMeta = row => reportStatuses[reportStatus(row)];

// He may write while the report is new, a draft, or returned; sent and approved text is locked.
export const ownerCanEdit = row => ['empty', 'draft', 'returned'].includes(reportStatus(row));
export const ownerCanSend = row => ['draft', 'returned'].includes(reportStatus(row));
// A decision he has not opened yet.
export const ownerHasNewReply = row => ['accepted', 'returned'].includes(reportStatus(row)) && !row.owner_seen_at;
// A sent report the administration has not opened yet.
export const adminIsNew = row => reportStatus(row) === 'submitted' && !row.seen_at;

const riyadh = { timeZone: 'Asia/Riyadh', calendar: 'gregory' };
export const reportMoment = value => value ? new Intl.DateTimeFormat('ar-EG', {
  ...riyadh, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
}).format(new Date(value)) : '';
export const reportDay = value => value ? new Intl.DateTimeFormat('ar-EG', {
  ...riyadh, day: 'numeric', month: 'long', year: 'numeric',
}).format(new Date(value)) : '';

// Plain text of the report without formatting marks, for card excerpts.
export function plainText(body) {
  return parseNarrative(body || '').map(block => block.tokens.map(token => token.value).join('')).join(' ').replace(/\s+/gu, ' ').trim();
}
export function excerpt(body, limit = 150) {
  const text = plainText(body);
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  return (space > limit * .6 ? cut.slice(0, space) : cut) + '…';
}
export const wordCount = body => plainText(body).split(' ').filter(Boolean).length;

// Board filters: what the administration has to do first.
export const boardFilters = [
  { id: 'submitted', label: 'بانتظار المراجعة' },
  { id: 'returned', label: 'يحتاج تعديل' },
  { id: 'accepted', label: 'معتمد' },
  { id: 'all', label: 'الكل' },
];

// One card per week of the term, newest first. Drafts stay private: the administration sees
// «لم يُرسل بعد» for a week that has started and has no sent report.
export function boardCards(weeks, rows, { today, weekNumberAt }) {
  const byWeek = new Map((rows || []).map(row => [row.week_start, row]));
  return weeks.map((week, index) => {
    const row = byWeek.get(week);
    const status = reportStatus(row);
    const shared = !['empty', 'draft'].includes(status);
    return { week, number: weekNumberAt(index), row: shared ? row : null, status: shared ? status : 'missing', started: week <= today };
  }).filter(card => card.status !== 'missing' || card.started).reverse();
}
export function boardCounts(cards) {
  const counts = { submitted: 0, returned: 0, accepted: 0, missing: 0, all: cards.length, fresh: 0 };
  cards.forEach(card => { counts[card.status] += 1; if (card.row && adminIsNew(card.row)) counts.fresh += 1; });
  return counts;
}
export const filterCards = (cards, filter) => filter === 'all' ? cards : cards.filter(card => card.status === filter);
export const defaultFilter = counts => counts.submitted ? 'submitted' : 'all';

// The exchange under a report, oldest first.
const messageText = {
  submitted: (first, owner) => first ? (owner ? 'أرسلتَ التقرير للإدارة' : 'أرسل التقرير') : (owner ? 'أعدتَ إرسال التقرير بعد التعديل' : 'أعاد إرسال التقرير بعد التعديل'),
  accepted: () => 'اعتمدت الإدارة التقرير',
  returned: () => 'طلبت الإدارة تعديلًا',
};
export function threadEntries(messages, { owner = false } = {}) {
  let sent = 0;
  return (messages || []).slice().sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.id - b.id).map(message => {
    const first = message.kind === 'submitted' && sent++ === 0;
    return {
      kind: message.kind,
      side: message.kind === 'submitted' ? 'teacher' : 'admin',
      title: messageText[message.kind](first, owner),
      at: message.at,
      body: message.body || '',
    };
  });
}

// One line under the status, for his editor.
export function ownerStatusLine(row) {
  switch (reportStatus(row)) {
    case 'submitted': return row.seen_at
      ? 'قرأته الإدارة ' + reportMoment(row.seen_at) + ' · بانتظار قرارها'
      : 'أُرسل ' + reportMoment(row.submitted_at) + ' · بانتظار مراجعة الإدارة';
    case 'accepted': return 'اعتمدته الإدارة ' + reportMoment(row.decided_at);
    case 'returned': return 'طلبت الإدارة تعديلًا ' + reportMoment(row.decided_at) + ' · عدّل ثم أعد الإرسال';
    case 'draft': return 'محفوظ كمسودة، ولم يُرسل للإدارة بعد';
    default: return 'لم يُكتب تقرير لهذا الأسبوع بعد';
  }
}

export const formattedText = body => parseNarrative(body || '').map(block => narrativeBlock(block)).join('');

const threadIcons = { submitted: '➤', accepted: '✓', returned: '↩' };
export function threadMarkup(entries) {
  return '<ol class="nw-thread-list">' + entries.map(entry => `<li class="nw-msg" data-kind="${entry.kind}" data-side="${entry.side}">
    <span class="nw-msg-dot" aria-hidden="true">${threadIcons[entry.kind]}</span>
    <div class="nw-msg-card"><header><strong>${escapeHtml(entry.title)}</strong><time>${escapeHtml(reportMoment(entry.at))}</time></header>
    ${entry.body ? '<div class="nw-msg-body">' + formattedText(entry.body) + '</div>' : ''}</div></li>`).join('') + '</ol>';
}

// The administration's last word, shown above the report.
export function lastDecision(messages) {
  return (messages || []).filter(message => message.kind !== 'submitted').sort((a, b) => String(b.at).localeCompare(String(a.at)) || b.id - a.id)[0] || null;
}

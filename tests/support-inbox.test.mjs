import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location ??= { href: 'https://mrmahmd.github.io/quran/index.html' };
const { relativeTime, whatsappNumberFor, parentMessage, searchSeed } = await import('../dist/assets/support-inbox-view.mjs');

test('Saudi and international phone numbers become wa.me numbers', () => {
  assert.equal(whatsappNumberFor('0551234567'), '966551234567');
  assert.equal(whatsappNumberFor('551234567'), '966551234567');
  assert.equal(whatsappNumberFor('00201001234567'), '201001234567');
  assert.equal(whatsappNumberFor('+966 55 123 4567'), '966551234567');
  assert.equal(whatsappNumberFor('123'), '');
  assert.equal(whatsappNumberFor(null), '');
});

test('relative time reads naturally in Arabic', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(relativeTime('2026-12-06T11:59:40Z', now), 'الآن');
  assert.match(relativeTime('2026-12-06T11:30:00Z', now), /دقيقة$/);
  assert.match(relativeTime('2026-12-06T09:00:00Z', now), /ساعة$/);
  assert.equal(relativeTime('2026-12-05T12:00:00Z', now), 'منذ يوم');
  assert.equal(relativeTime('2026-12-04T12:00:00Z', now), 'منذ يومين');
});

test('search seed keeps the first two words of the name', () => {
  assert.equal(searchSeed('  عمر   أحمد محمد علي '), 'عمر أحمد');
  assert.equal(searchSeed(''), '');
});

test('parent message names the linked student and links the report page', () => {
  const text = parentMessage({ student_name: 'عمر أحمد' }, 'عمر أحمد محمد');
  assert.match(text, /عمر أحمد محمد/);
  assert.match(text, /https:\/\/mrmahmd\.github\.io\/quran\/parent-report\.html/);
});

test('suggestions show the class chip, the number state, and a link button only when useful', async () => {
  const { suggestionsHtml } = await import('../dist/assets/support-inbox-view.mjs');
  const { rankCandidates } = await import('../dist/assets/support-match.mjs');
  const directory = [
    { id: 'a', name: 'عمر أحمد محمد علي', teacher: 'ت١', ring_class: '6B', school_class: '6B', linked: false },
    { id: 'b', name: 'عمر أحمد محمد سالم', teacher: 'ت٢', ring_class: '9B', school_class: '7B', linked: true },
  ];
  const row = { id: 1, status: 'new', student_name: 'عمر احمد محمد', class_name: '6B', current: { id: 'b', name: 'عمر أحمد محمد سالم' } };
  const html = suggestionsHtml(row, rankCandidates(row, directory));
  assert.match(html, /نفس الفصل ✓/);
  assert.match(html, /فصل مختلف/);
  assert.match(html, /الفصل <bdi dir="ltr">7B<\/bdi>/, 'the school class is shown when it differs from the halaqa');
  assert.match(html, /مربوط بهذا الرقم الآن/);
  assert.equal((html.match(/data-support-pick=/g) || []).length, 1, 'no button for the student already holding this number');
  assert.match(suggestionsHtml(row, []), /ابحث يدويًا/);
  assert.match(suggestionsHtml(row, [], false), /جارٍ مقارنة/);
  assert.doesNotMatch(suggestionsHtml({ ...row, class_name: null }, rankCandidates({ ...row, class_name: null }, directory)), /نفس الفصل|فصل مختلف/);
});

test('the class check says whether the written name is in the written class, with the whole class folded', async () => {
  const { classCheckHtml, currentHtml } = await import('../dist/assets/support-inbox-view.mjs');
  const { classRoster } = await import('../dist/assets/support-match.mjs');
  const directory = [
    { id: 'y', name: 'يحي سامي خالد  6B', teacher: 'ت٣', ring_class: '6B', school_class: '', linked: false },
    { id: 'k', name: 'خالد علي', teacher: 'ت٣', ring_class: '6B', school_class: '6B', linked: true },
    { id: 'f', name: 'فارس سامي خالد ناصر الحربي', teacher: 'ت', ring_class: '4A', school_class: '4A', linked: true },
    { id: 'x', name: 'آدم كريم', teacher: 'ت', ring_class: '6B', school_class: '9A', linked: false },
  ];
  const row = { id: 9, status: 'new', student_name: 'يحيى سامي خالد ناصر الحربي', class_name: '6B', current: null };
  const roster = classRoster(row, directory);
  assert.deepEqual(roster.map(s => s.id), ['y', 'k'], 'only the class (school class first, not the halaqa), the match first');
  const html = classCheckHtml(row, roster);
  assert.match(html, /موجود<\/strong> في فصل/);
  assert.match(html, /<details[^>]*data-support-roster/);
  assert.match(html, /\(٢ طالبًا\)/);
  assert.match(classCheckHtml({ ...row, student_name: 'سعد ناصر' }, classRoster({ ...row, student_name: 'سعد ناصر' }, directory)), /غير موجود/);
  assert.match(classCheckHtml({ ...row, class_name: null }, []), /لم يكتب الفصل/);
  assert.match(currentHtml(row), /غير مربوط/);
  assert.match(currentHtml({ ...row, current: { id: 'f', name: 'فارس سامي خالد ناصر الحربي' } }), /اسم مختلف/);
  assert.match(currentHtml({ ...row, current: { id: 'y', name: 'يحيى سامي خالد ناصر الحربي' } }), /نفس الاسم/);
});

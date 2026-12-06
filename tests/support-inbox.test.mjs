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

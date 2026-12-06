import test from 'node:test';
import assert from 'node:assert/strict';
import { isWhatsappNumber, teacherMessage, teacherWhatsappLink } from '../dist/assets/parent-contact.mjs';

test('only Saudi mobile numbers in international form are accepted', () => {
  assert.equal(isWhatsappNumber('966512345678'), true);
  assert.equal(isWhatsappNumber('0512345678'), false);
  assert.equal(isWhatsappNumber('96651234567'), false);
  assert.equal(isWhatsappNumber(null), false);
});

test('the message greets the teacher and names the student and halaqa', () => {
  const text = teacherMessage({ teacher: 'محمد سعيد', className: '6B', student: 'أحمد علي' });
  assert.match(text, /الأستاذ محمد سعيد/);
  assert.match(text, /الطالب أحمد علي \(حلقة 6B\)/);
  assert.match(text, /يسّرناه/);
  assert.doesNotMatch(teacherMessage({ teacher: 'محمد', student: 'أحمد' }), /حلقة/);
});

test('the link opens WhatsApp with the encoded message, or nothing without a valid number', () => {
  const link = teacherWhatsappLink({ name: 'محمد سعيد', class: '6B', whatsapp: '966512345678' }, 'أحمد علي');
  assert.ok(link.startsWith('https://wa.me/966512345678?text='));
  assert.match(decodeURIComponent(link.split('text=')[1]), /أحمد علي/);
  assert.equal(teacherWhatsappLink({ name: 'محمد', whatsapp: '0512345678' }, 'أحمد'), '');
  assert.equal(teacherWhatsappLink(null, 'أحمد'), '');
});

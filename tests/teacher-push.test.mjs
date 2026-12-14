import test from 'node:test';
import assert from 'node:assert/strict';
import { appleVersionSupportsPush, englishDigits, isAppleMobile, keyBytes, pushState, sameKey, unreadCount } from '../dist/app/push-model.mjs';
import { pushBadge, pushTemplates } from '../dist/assets/teacher-push-view.mjs';

const iphone = v => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v.replace('_', '.')} Mobile/15E148 Safari/604.1`;

test('iPhone and iPad (also iPad as Mac) are Apple mobile; Android is not', () => {
  assert.equal(isAppleMobile(iphone('17_2')), true);
  assert.equal(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(isAppleMobile('Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/131.0 Mobile Safari/537.36'), false);
});

test('web push on iPhone needs iOS 16.4 or later', () => {
  assert.equal(appleVersionSupportsPush(iphone('16_3')), false);
  assert.equal(appleVersionSupportsPush(iphone('16_4')), true);
  assert.equal(appleVersionSupportsPush(iphone('18_1')), true);
  assert.equal(appleVersionSupportsPush('unknown'), null);
});

test('the push card shows the right step', () => {
  const base = { appleMobile: false, standalone: false, appleSupported: null, hasPush: true, permission: 'default', subscribed: false };
  assert.equal(pushState(base), 'ready');
  assert.equal(pushState({ ...base, permission: 'granted', subscribed: true }), 'enabled');
  assert.equal(pushState({ ...base, permission: 'granted', subscribed: false }), 'ready');
  assert.equal(pushState({ ...base, permission: 'denied' }), 'denied');
  assert.equal(pushState({ ...base, hasPush: false }), 'unsupported');
  // iPhone in Safari: add to home screen first, even though Safari lacks PushManager there.
  assert.equal(pushState({ ...base, appleMobile: true, appleSupported: true, hasPush: false }), 'ios-install');
  assert.equal(pushState({ ...base, appleMobile: true, appleSupported: true, standalone: true }), 'ready');
  assert.equal(pushState({ ...base, appleMobile: true, appleSupported: false, standalone: true }), 'ios-old');
});

test('VAPID key bytes and key comparison', () => {
  const key = 'BAECAwQ'; // 04 01 02 03 04
  assert.deepEqual([...keyBytes(key)], [4, 1, 2, 3, 4]);
  assert.equal(sameKey({ options: { applicationServerKey: new Uint8Array([4, 1, 2, 3, 4]).buffer } }, key), true);
  assert.equal(sameKey({ options: { applicationServerKey: new Uint8Array([4, 1, 2, 3, 5]).buffer } }, key), false);
  assert.equal(sameKey({ options: {} }, key), true);
});

test('Arabic digits in passwords and the unread count', () => {
  assert.equal(englishDigits('abc١٢٣۴'), 'abc1234');
  assert.equal(unreadCount([{ read_at: null }, { read_at: '2026-12-14' }, {}]), 2);
});

test('admin badges: enabled or not, and whether the last message was read', () => {
  assert.equal(pushBadge(undefined), '');
  assert.match(pushBadge({ devices: 0 }), /لم يفعّل التنبيهات/);
  assert.match(pushBadge({ devices: 1 }), /🔔 مفعّلة</);
  assert.match(pushBadge({ devices: 2 }), /على ٢ أجهزة/);
  assert.match(pushBadge({ devices: 1, last_sent_at: 'x', last_read_at: 'y' }), /قرأ آخر رسالة/);
  assert.match(pushBadge({ devices: 1, last_sent_at: 'x', last_read_at: null }), /لم تُقرأ/);
  assert.ok(pushTemplates.every(item => item.title.length <= 80 && item.body.length <= 500));
});

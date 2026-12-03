import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTeacherPassword, validTeacherPassword } from '../dist/assets/teacher-accounts-view.mjs';

test('generated teacher passwords are readable and always pass the server rule', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const password = generateTeacherPassword();
    assert.match(password, /^[a-hjkmnp-z]{5}-[2-9]{4}$/);
    assert.ok(validTeacherPassword(password));
    seen.add(password);
  }
  assert.ok(seen.size > 190, 'passwords should not repeat');
  assert.equal(generateTeacherPassword(n => new Uint32Array(n)), 'aaaaa-2222', 'uses the given random source');
});

test('typed passwords need 8 to 72 characters with letters and digits', () => {
  assert.equal(validTeacherPassword('abc12'), false);
  assert.equal(validTeacherPassword('abcdefgh'), false);
  assert.equal(validTeacherPassword('12345678'), false);
  assert.equal(validTeacherPassword('abcd1234'), true);
  assert.equal(validTeacherPassword('a1'.repeat(37)), false);
});

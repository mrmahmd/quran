import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, normalizeClass, sameWord, matchLevel, rankCandidates } from '../dist/assets/support-match.mjs';

const words = name => normalizeName(name);

test('Arabic spelling variants and compound names are unified', () => {
  assert.deepEqual(words('أحمد عبد الله مصطفى'), ['احمد', 'عبدالله', 'مصطفي']);
  assert.deepEqual(words('إيمان  أبو  العلا'), ['ايمان', 'ابوالعلا']);
  assert.deepEqual(words('حمزة سيف الدين'), ['حمزه', 'سيفالدين']);
  assert.deepEqual(words('مُحَمَّد'), ['محمد']);
  assert.deepEqual(words(''), []);
});

test('classes are compared without spaces or case', () => {
  assert.equal(normalizeClass(' 6 b '), '6B');
  assert.equal(normalizeClass(null), '');
});

test('long words may differ by one letter, short words may not', () => {
  assert.equal(sameWord('مصيلحي', 'مصليحي'), false);
  assert.equal(sameWord('عبدالرحمن', 'عبدالرحمان'), true);
  assert.equal(sameWord('زياد', 'اياد'), false);
});

test('match levels', () => {
  assert.equal(matchLevel(words('عمر احمد محمد'), words('عمر أحمد محمد')), 'exact');
  assert.equal(matchLevel(words('عمر احمد محمد علي'), words('عمر احمد محمد')), 'strong');
  assert.equal(matchLevel(words('عمر احمد'), words('عمر احمد محمد علي')), 'possible', 'two words alone are not strong evidence');
  assert.equal(matchLevel(words('عمر احمد علي'), words('عمر احمد محمد')), 'possible');
  assert.equal(matchLevel(words('عمر خالد'), words('عمر احمد محمد')), 'first');
  assert.equal(matchLevel(words('زياد احمد'), words('اياد احمد')), null);
});

const directory = [
  { id: 'a', name: 'عمر أحمد محمد علي', teacher: 'ت١', ring_class: '6B', school_class: '6B', linked: false },
  { id: 'b', name: 'عمر أحمد محمد سالم', teacher: 'ت٢', ring_class: '9B', school_class: '7B', linked: true },
  { id: 'c', name: 'عمر خالد يوسف', teacher: 'ت٣', ring_class: '6B', school_class: '6B', linked: false },
  { id: 'd', name: 'يوسف أحمد محمد', teacher: 'ت٤', ring_class: '6B', school_class: '6B', linked: false },
];

test('the chosen class comes first within the same level', () => {
  const ranked = rankCandidates({ student_name: 'عمر احمد محمد', class_name: '7B' }, directory);
  assert.deepEqual(ranked.map(r => r.id), ['b', 'a']);
  assert.equal(ranked[0].sameClass, true, 'the school class counts, not only the halaqa class');
  assert.equal(ranked[1].sameClass, false);
});

test('a better level wins over the chosen class', () => {
  const ranked = rankCandidates({ student_name: 'عمر احمد محمد علي', class_name: '9B' }, directory);
  assert.equal(ranked[0].id, 'a');
  assert.equal(ranked[0].level, 'exact');
});

test('first-name-only matches appear only in the chosen class when nothing better exists', () => {
  assert.deepEqual(rankCandidates({ student_name: 'عمر سمير', class_name: '6B' }, directory).map(r => r.id).sort(), ['a', 'c']);
  assert.deepEqual(rankCandidates({ student_name: 'عمر سمير', class_name: '' }, directory), []);
  assert.deepEqual(rankCandidates({ student_name: '', class_name: '6B' }, directory), []);
});

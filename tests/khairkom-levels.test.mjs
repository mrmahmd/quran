import test from 'node:test';
import assert from 'node:assert/strict';
import { RECITATION_LEVELS, LEVEL_STAGES, levelLabel, levelName, levelGridMarkup, levelChip, missingLevels, validLevel } from '../dist/assets/khairkom-levels.mjs';

test('the track has 14 levels in order, each in exactly one stage', () => {
  assert.deepEqual(RECITATION_LEVELS.map(l => l.no), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.deepEqual(LEVEL_STAGES.flatMap(s => s.levels), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.equal(RECITATION_LEVELS[0].syllabus, 'القاعدة النورانية');
  assert.equal(RECITATION_LEVELS[5].kind, 'memorize');
  assert.equal(RECITATION_LEVELS[6].kind, 'both');
});

test('labels read like the association table', () => {
  assert.equal(levelName(3), 'المستوى الثالث');
  assert.equal(levelLabel(3), 'المستوى الثالث: تلاوة من سورة المرسلات إلى سورة الملك');
  assert.equal(levelLabel(11), 'المستوى الحادي عشر: تلاوة من سورة النحل إلى سورة يونس');
  assert.equal(levelLabel(null), 'لم يُحدَّد المستوى');
  assert.equal(levelLabel(15), 'لم يُحدَّد المستوى');
});

test('only whole levels 1–14 are valid', () => {
  assert.ok(validLevel(1) && validLevel(14));
  assert.ok(!validLevel(0) && !validLevel(15) && !validLevel(2.5) && !validLevel('3') && !validLevel(null));
});

test('missing levels are recitation rows of teachers without a level', () => {
  const rows = [
    { student_id: 'a', test_parts: [], recitation_level: null },
    { student_id: 'b', test_parts: [], recitation_level: 4 },
    { student_id: 'c', test_parts: [30] },
    { student_id: 'd', test_parts: [], external: true },
  ];
  assert.deepEqual(missingLevels(rows).map(r => r.student_id), ['a']);
});

test('the grid marks the chosen level and escapes nothing unsafe', () => {
  const html = levelGridMarkup(7);
  assert.equal((html.match(/data-level="/g) || []).length, 14);
  assert.match(html, /data-level="7" role="radio" aria-checked="true"/);
  assert.equal((html.match(/aria-checked="true"/g) || []).length, 1);
  assert.match(levelGridMarkup(null, { disabled: true }), /disabled/);
  assert.match(levelChip(null), /لم يُحدَّد المستوى/);
  assert.match(levelChip(2), /المستوى الثاني/);
});

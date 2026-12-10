import test from 'node:test';
import assert from 'node:assert/strict';
import {reasonProblem, reasonText, transferDecision, reasonBlock, ARCHIVE_ONLY} from '../dist/assets/roster-request-reasons.mjs';
import {reviewRosterRequests} from '../dist/assets/roster-request-bulk.mjs';

test('the teacher must choose a reason, and write it for «سبب آخر»', () => {
  assert.match(reasonProblem('', ''), /اختر/);
  assert.match(reasonProblem('other', '  '), /اكتب/);
  assert.equal(reasonProblem('other', 'سافر مع أسرته'), '');
  assert.equal(reasonProblem('left_school', ''), '');
  assert.match(reasonProblem('mistake', 'x'.repeat(301)), /٣٠٠/);
});

test('the reason line shows the teacher note', () => {
  assert.equal(reasonText({kind:'archive', reason:'other_ring', reason_note:'حلقة أ. وائل'}), 'انتقل لحلقة أخرى — حلقة أ. وائل');
  assert.equal(reasonText({kind:'archive', reason:null}), '');
  assert.equal(reasonText({kind:'add', reason:'other'}), '');
});

test('a move needs a ring or «archive only»; other reasons need nothing', () => {
  const move = {kind:'archive', reason:'other_ring'};
  assert.deepEqual(transferDecision(move, ''), {transferTo:null, archiveOnly:false, missing:true});
  assert.deepEqual(transferDecision(move, 'quran05'), {transferTo:'quran05', archiveOnly:false, missing:false});
  assert.deepEqual(transferDecision(move, ARCHIVE_ONLY), {transferTo:null, archiveOnly:true, missing:false});
  assert.equal(transferDecision({kind:'archive', reason:'left_school'}, '').missing, false);
});

test('the ring picker lists other teachers only, for pending moves only', () => {
  const teachers = [{username:'quran11', full_name:'عبد الناصر', class_name:'7A'}, {username:'quran13', full_name:'محمد بكر', class_name:'7A'}];
  const req = {id:'r', kind:'archive', reason:'other_ring', reason_note:'', status:'pending', teacher_username:'quran13'};
  const html = reasonBlock(req, {teachers, decide:true});
  assert.match(html, /نضيفه في حلقة أي معلم/);
  assert.match(html, /value="quran11"/);
  assert.doesNotMatch(html, /value="quran13"/);
  assert.doesNotMatch(reasonBlock(req, {teachers}), /select/);
  assert.match(reasonBlock({...req, status:'approved', transfer_to:'quran11'}, {teachers}), /نُقل إلى حلقة عبد الناصر · 7A/);
});

test('bulk approval skips a move without a chosen ring and passes the choice through', async () => {
  const calls = [];
  const rows = [
    {id:'a', status:'pending', kind:'archive', reason:'other_ring', student_name:'أ'},
    {id:'b', status:'pending', kind:'archive', reason:'other_ring', student_name:'ب', transferTo:'quran05'},
    {id:'c', status:'pending', kind:'archive', reason:'left_school', student_name:'ج'},
  ];
  const result = await reviewRosterRequests(rows, true, async (id, approve, note, req) => { calls.push([id, req.transferTo || null]); return {id, status:'approved'}; });
  assert.deepEqual(calls, [['b','quran05'], ['c',null]]);
  assert.deepEqual(result.succeeded, ['b','c']);
  assert.equal(result.failed[0].id, 'a');
  assert.equal(result.uncertain, false);
});

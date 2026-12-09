import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyMonthly, monthlyProblem, monthlyDraftProblem, termMonths, monthlyLabel, SURAHS, validMonthlyRange, monthlyRangeText, monthlyProgress, applyMonthlyAmounts, copyMonthlyAmounts, copyMemorizationToRevision, monthlyAbsent, setMonthlyAbsent, mergeMonthlyRoster } from '../dist/assets/monthly-model.mjs';
test('monthly periods include the partial first and last months', () => {
  assert.deepEqual(termMonths({starts_on:'2026-09-27',ends_on:'2026-12-17'}), ['2026-09-01','2026-10-01','2026-11-01','2026-12-01']);
});
test('empty amounts fail; explicit no memorization and no revision is valid', () => {
  const row=emptyMonthly('student'); assert.equal(monthlyProblem(row),'الحفظ');
  row.memorization={none:true,text:''}; assert.equal(monthlyProblem(row),'المراجعة');
  row.revision={none:true,text:''}; assert.equal(monthlyProblem(row),'');
});
test('drafts distinguish missing fields from entries the save RPC would reject', () => {
 const row=emptyMonthly('student');
 assert.equal(monthlyProblem(row),'الحفظ');
 assert.equal(monthlyDraftProblem(row),'');
 row.memorization.range={from_surah:114,from_ayah:7};
 assert.equal(monthlyDraftProblem(row),'الحفظ');
 row.memorization.range.from_ayah=5;
 assert.equal(monthlyDraftProblem(row),'');
 Object.assign(row.memorization.range,{to_surah:114,to_ayah:4});
 assert.equal(monthlyDraftProblem(row),'الحفظ');
 row.memorization.range.to_ayah=6;
 row.memorization.text=monthlyRangeText(row.memorization.range);
 row.revision={none:true,text:''};
 assert.equal(monthlyDraftProblem(row),'');
 assert.equal(monthlyProblem(row),'');
});
test('teacher-written amounts cannot be empty or hidden behind none', () => {
  const row=emptyMonthly('student');
  row.memorization={none:false,text:'من سورة البقرة آية ١ إلى سورة البقرة آية ٢٠'};
  row.revision={none:true,text:''}; assert.equal(monthlyProblem(row),'');
  row.memorization.text=' '; assert.equal(monthlyProblem(row),'الحفظ');
  row.memorization.none=true; assert.equal(monthlyProblem(row),'الحفظ');
});

test('four ordinal periods are independent of term length',()=>{
 const term={starts_on:'2026-12-27',ends_on:'2027-01-01'};
 assert.deepEqual(termMonths(term),['2026-12-01','2027-01-01','2027-02-01','2027-03-01']);
 assert.deepEqual(termMonths(term).map(m=>monthlyLabel(term,m)),['الفترة الأولى · الشهر الأول','الفترة الأولى · الشهر الثاني','الفترة الثانية','الشهر الرابع']);
});
test('all 114 surahs enforce ayah boundaries',()=>{
 assert.equal(SURAHS.length,114);
 for(const s of SURAHS){const r={from_surah:s.number,to_surah:s.number,from_ayah:1,to_ayah:s.verses};assert.ok(validMonthlyRange(r));assert.ok(!validMonthlyRange({...r,to_ayah:s.verses+1}));}
 assert.ok(!validMonthlyRange({from_surah:2,to_surah:2,from_ayah:20,to_ayah:10}));assert.ok(!validMonthlyRange({}));
 assert.equal(monthlyRangeText({from_surah:114,from_ayah:1,to_surah:113,to_ayah:5}),'من سورة الناس آية 1 إلى سورة الفلق آية 5');
});

test('monthly progress counts students only when both amounts are complete',()=>{
 const a=emptyMonthly('a'), b=emptyMonthly('b');a.memorization={none:true,text:''};a.revision={none:true,text:''};
 assert.deepEqual(monthlyProgress([a,b]),{total:2,completed:1,remaining:1,percent:50,complete:false});
 b.memorization={none:false,text:'partial',range:{from_surah:2,from_ayah:1}};assert.equal(monthlyProgress([a,b]).percent,50);
 b.memorization={none:false,text:'old report'};b.revision={none:true,text:''};assert.equal(monthlyProgress([a,b]).complete,true);
 assert.equal(monthlyProgress([]).complete,false);
});

test('bulk amounts change selected fields only, preserve notes and isolate student copies',()=>{
 const rows=['a','b','c'].map(emptyMonthly);rows[0].note='keep note';rows[0].revision={none:false,text:'old revision'};
 const range={from_surah:2,to_surah:2,from_ayah:1,to_ayah:20},amount={none:false,text:monthlyRangeText(range),range};
 const next=applyMonthlyAmounts(rows,['a','b'],{memorization:amount});
 assert.equal(next[0].note,'keep note');assert.equal(next[0].revision.text,'old revision');assert.deepEqual(next[2],rows[2]);assert.equal(rows[0].memorization.text,'');
 next[0].memorization.range.to_ayah=10;assert.equal(next[1].memorization.range.to_ayah,20);assert.equal(amount.range.to_ayah,20);
 const both=applyMonthlyAmounts(rows,['a','b'],{memorization:amount,revision:amount});assert.equal(monthlyProgress(both).completed,2);
 assert.throws(()=>applyMonthlyAmounts(rows,[],{memorization:amount}));assert.throws(()=>applyMonthlyAmounts(rows,['outside'],{memorization:amount}));assert.throws(()=>applyMonthlyAmounts(rows,['a'],{memorization:{...amount,range:{...range,to_ayah:287}}}));
});

test('copy both amounts preserves source, target notes, other students and independent ranges',()=>{
 const rows=['source','target','other'].map(emptyMonthly),r={from_surah:2,to_surah:2,from_ayah:1,to_ayah:20};
 rows[0].memorization={none:false,text:monthlyRangeText(r),range:r};rows[0].revision={none:true,text:''};rows[1].note='personal note';
 const before=structuredClone(rows),next=copyMonthlyAmounts(rows,'source',['target']);
 assert.deepEqual(rows,before);assert.deepEqual(next[0],before[0]);assert.deepEqual(next[2],before[2]);assert.equal(next[1].note,'personal note');assert.equal(monthlyProblem(next[1]),'');
 next[1].memorization.range.to_ayah=10;assert.equal(rows[0].memorization.range.to_ayah,20);
 assert.throws(()=>copyMonthlyAmounts(rows,'source',['source']));assert.throws(()=>copyMonthlyAmounts(rows,'other',['target']));assert.throws(()=>copyMonthlyAmounts(rows,'source',[]));
 rows[0].memorization={none:false,text:'legacy saved amount'};assert.equal(copyMonthlyAmounts(rows,'source',['target'])[1].memorization.text,'legacy saved amount');
});

test('memorization to revision preserves source and notes and rejects partial memorization',()=>{
 const row=emptyMonthly('a'),range={from_surah:2,to_surah:2,from_ayah:1,to_ayah:20};
 row.note='keep';row.memorization={none:false,text:monthlyRangeText(range),range};
 const before=structuredClone(row),next=copyMemorizationToRevision(row);
 assert.deepEqual(row,before);assert.deepEqual(next.revision,row.memorization);assert.equal(next.note,'keep');
 next.revision.range.to_ayah=10;assert.equal(row.memorization.range.to_ayah,20);assert.equal(next.memorization.range.to_ayah,20);
 row.memorization={none:true,text:''};assert.equal(copyMemorizationToRevision(row).revision.none,true);
 row.memorization={none:false,text:'legacy amount'};assert.equal(copyMemorizationToRevision(row).revision.text,'legacy amount');
 assert.throws(()=>copyMemorizationToRevision(emptyMonthly('a')));
 row.memorization={none:false,text:'partial',range:{from_surah:2,from_ayah:1}};assert.throws(()=>copyMemorizationToRevision(row));
});

test('absent student completes monthly report, round trips JSON and restores previous amounts',()=>{
 const row=emptyMonthly('absent');row.note='keep';row.memorization.range.from_surah=2;
 const original=structuredClone(row),absent=setMonthlyAbsent(row,true);
 assert.deepEqual(row,original);assert.ok(monthlyAbsent(absent));assert.equal(monthlyProblem(absent),'');assert.equal(monthlyProgress([absent]).percent,100);
 const saved=JSON.parse(JSON.stringify(absent));assert.ok(monthlyAbsent(saved));assert.deepEqual(setMonthlyAbsent(saved,false),original);
 assert.throws(()=>copyMemorizationToRevision(absent));assert.throws(()=>copyMonthlyAmounts([absent,emptyMonthly('target')],'absent',['target']));
 assert.throws(()=>applyMonthlyAmounts([absent],['absent'],{memorization:{none:true,text:''}}));
});

test('roster refresh adds new students and preserves unsaved amounts, absence and saved version data',()=>{
 const saved=emptyMonthly('old'),draft=setMonthlyAbsent(saved,true);draft.note='unsaved note';
 const students=[{id:'old',active:true},{id:'new1',active:true},{id:'new2',active:true},{id:'archived',active:false}];
 const rows=mergeMonthlyRoster(students,[saved],[draft]);
 assert.equal(rows.size,3);assert.deepEqual(rows.get('old'),draft);assert.equal(monthlyProblem(rows.get('new1')),'الحفظ');assert.equal(rows.get('new2').student_id,'new2');
 rows.get('old').note='changed';assert.equal(draft.note,'unsaved note');assert.equal(saved.note,'');
 assert.ok(mergeMonthlyRoster(students,[emptyMonthly('archived')]).has('archived'));
 assert.ok(!mergeMonthlyRoster(students,[emptyMonthly('transferred')]).has('transferred'));
});

test('a month recorded before a class change lists only the students saved in it',()=>{
 // Jamal, October: his former class is archived with its saved rows; the students who joined
 // at the 20 November swap have October recorded with their former teacher.
 const students=[{id:'former',active:false},{id:'joined',active:true}];
 const saved=[emptyMonthly('former')];
 assert.deepEqual([...mergeMonthlyRoster(students,saved,[],{historyOnly:true}).keys()],['former']);
 assert.deepEqual([...mergeMonthlyRoster(students,saved).keys()],['former','joined'],'months after the change keep the current roster');
});

import {monthlySavedComplete,monthlyStudentPayload,monthlyHasChanges} from '../dist/assets/monthly-model.mjs';
test('student completion submits only that student and preserves other unsaved drafts',()=>{
 const a=setMonthlyAbsent(emptyMonthly('a'),true),b=setMonthlyAbsent(emptyMonthly('b'),true),blank=emptyMonthly('c');
 b.note='unsaved note';
 const oldB=emptyMonthly('b'),rows=[a,b,blank],original=structuredClone(rows);
 const payload=monthlyStudentPayload(rows,[oldB],'a');
 assert.deepEqual(rows,original);assert.deepEqual(payload[0],a);assert.deepEqual(payload[1],oldB);assert.deepEqual(payload[2],blank);
 assert.ok(!monthlySavedComplete(a,undefined));assert.ok(monthlySavedComplete(a,payload[0]));assert.ok(!monthlySavedComplete(b,payload[1]));
 assert.ok(monthlyHasChanges(rows,payload));assert.ok(!monthlyHasChanges([a,oldB,blank],payload));
 payload[0].note='independent saved snapshot';assert.equal(a.note,'');
 assert.throws(()=>monthlyStudentPayload(rows,[],'c'));assert.throws(()=>monthlyStudentPayload(rows,[],'missing'));
});
test('saved student becomes pending after edits and is complete again only after acknowledgment',()=>{
 const saved=setMonthlyAbsent(emptyMonthly('student'),true),draft=structuredClone(saved);
 assert.ok(monthlySavedComplete(draft,saved));draft.note='new note';assert.ok(!monthlySavedComplete(draft,saved));
 const payload=monthlyStudentPayload([draft],[saved],'student');
 assert.equal(saved.note,'');assert.ok(!monthlySavedComplete(draft,saved));assert.ok(monthlySavedComplete(draft,payload[0]));
});

test('a range-required month counts free-written amounts as incomplete', async () => {
  const { monthlyFreeText, monthlyStudentPayload, monthlySavedComplete } = await import('../dist/assets/monthly-model.mjs');
  const rule = { requireRange: true };
  const range = { from_surah: 78, from_ayah: 1, to_surah: 78, to_ayah: 40 };
  const ranged = { none: false, text: monthlyRangeText(range), range };
  const legacy = { ...emptyMonthly('s1'), memorization: { none: false, text: 'سورة النبأ كاملة' }, revision: { none: true, text: '' } };
  assert.equal(monthlyFreeText(legacy.memorization), true);
  assert.equal(monthlyFreeText(ranged), false);
  assert.equal(monthlyFreeText({ none: true, text: '' }), false);
  assert.equal(monthlyProblem(legacy), '', 'other months keep accepting legacy text');
  assert.equal(monthlyProblem(legacy, rule), 'الحفظ');
  assert.equal(monthlyProblem({ ...legacy, memorization: ranged, revision: { none: false, text: 'جزء عم' } }, rule), 'المراجعة');
  assert.equal(monthlyProblem({ ...legacy, memorization: ranged }, rule), '');
  assert.equal(monthlyProblem(setMonthlyAbsent(legacy, true), rule), '', 'absent students are complete');
  assert.deepEqual(monthlyProgress([legacy, { ...legacy, student_id: 's2', memorization: ranged }], rule), { total: 2, completed: 1, remaining: 1, percent: 50, complete: false });
  assert.equal(monthlySavedComplete(legacy, legacy, rule), false);
  assert.throws(() => monthlyStudentPayload([legacy], [], 's1', rule), /أكمل مقدار الحفظ والمراجعة/);
  assert.throws(() => copyMemorizationToRevision(legacy, rule), /أكمل السور والآيات/);
  assert.throws(() => copyMonthlyAmounts([legacy, { ...emptyMonthly('s2') }], 's1', ['s2'], rule), /أكمل مقدار الحفظ/);
});

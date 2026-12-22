import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeMonthlyTeachers} from '../dist/assets/monthly-progress-model.mjs';
import {buildMonthlyReport} from '../dist/assets/report-layout.mjs';
import {emptyMonthly,setMonthlyAbsent} from '../dist/assets/monthly-model.mjs';
test('monthly completion uses current roster, saved rows and absence rather than stale complete status',()=>{
 const teachers=['done','draft','missing','empty'].map(username=>({username,full_name:username,active:true}));
 const data={students:['done','draft','missing'].map(t=>({id:t,teacher_username:t,full_name:t,active:true})),reports:[{id:'r1',teacher_username:'done',status:'draft'},{id:'r2',teacher_username:'draft',status:'complete'}],entries:[{...setMonthlyAbsent(emptyMonthly('done'),true),teacher_username:'done',report_id:'r1'}]};
 let p=summarizeMonthlyTeachers(teachers,data);
 assert.equal(p.total,3);assert.equal(p.completed,1);assert.equal(p.percent,33);assert.equal(p.partial,1);assert.equal(p.pending,1);assert.equal(p.empty,1);assert.equal(p.rows[1].status,'draft');
 assert.equal(p.completed+p.partial+p.pending,p.total);
 data.students.push({id:'new',full_name:'new',teacher_username:'done',active:true});p=summarizeMonthlyTeachers(teachers,data);assert.equal(p.completed,0);assert.equal(p.rows[0].percent,50);
 const html=buildMonthlyReport({term:{name:'term'},label:'الشهر الأول',teachers,data});assert.match(html,/الشهر الأول/);assert.match(html,/تقارير الفترة/);assert.match(html,/logo-color/);assert.match(html,/school-color/);assert.match(html,/تقارير جزئية/);assert.match(html,/لم يحفظوا تقريرًا/);
 const detail=buildMonthlyReport({term:{name:'term'},label:'الشهر الأول',teachers,data,teacherUsername:'done'});assert.match(detail,/غائب — لم يحضر/);assert.match(detail,/new/);assert.doesNotMatch(detail,/>missing</);
});


test('a teacher with a range rule is not complete while free-written amounts remain',()=>{
 const teachers=[{username:'quran09',full_name:'جمال',active:true},{username:'quran06',full_name:'آخر',active:true}];
 const legacy=id=>({...emptyMonthly(id),memorization:{none:false,text:'سورة النبأ'},revision:{none:true,text:''}});
 const data={students:[{id:'a',teacher_username:'quran09',full_name:'طالب أ',active:true},{id:'b',teacher_username:'quran06',full_name:'طالب ب',active:true}],
  reports:[{id:'r1',teacher_username:'quran09'},{id:'r2',teacher_username:'quran06'}],
  entries:[{...legacy('a'),teacher_username:'quran09',report_id:'r1'},{...legacy('b'),teacher_username:'quran06',report_id:'r2'}],
  rangeRules:[{teacher_username:'quran09',month_start:'2026-09-01'}]};
 const p=summarizeMonthlyTeachers(teachers,data);
 assert.equal(p.rows[0].status,'draft');assert.equal(p.rows[1].status,'complete');
 const detail=buildMonthlyReport({term:{name:'term'},label:'الشهر الأول',teachers,data,teacherUsername:'quran09'});
 assert.match(detail,/بيانات ناقصة/);
 assert.equal(summarizeMonthlyTeachers(teachers,{...data,rangeRules:[]}).rows[0].status,'complete','without the rule legacy text still counts');
});

test('a month before a class change is complete when every saved student of the former class is',()=>{
 const teachers=[{username:'quran09',full_name:'جمال',active:true}];
 const done=id=>({...setMonthlyAbsent(emptyMonthly(id),true),teacher_username:'quran09',report_id:'oct'});
 const data={
  students:[{id:'f1',teacher_username:'quran09',active:false},{id:'f2',teacher_username:'quran09',active:false},
   {id:'j1',teacher_username:'quran09',active:true},{id:'j2',teacher_username:'quran09',active:true}],
  reports:[{id:'oct',teacher_username:'quran09',month_start:'2026-10-01',status:'complete'}],
  entries:[done('f1'),done('f2')],
  classChanges:[{teacher_username:'quran09',changed_on:'2026-11-20',class_before:'6B',class_after:'7B'}]};
 const before=summarizeMonthlyTeachers(teachers,data).rows[0];
 assert.equal(before.total,2);assert.equal(before.status,'complete');assert.equal(before.percent,100);
 const withoutChange=summarizeMonthlyTeachers(teachers,{...data,classChanges:[]}).rows[0];
 assert.equal(withoutChange.total,4,'without a class change the current roster still counts');
 const november={...data,reports:[{...data.reports[0],month_start:'2026-11-01'}]};
 assert.equal(summarizeMonthlyTeachers(teachers,november).rows[0].total,4,'the first month after the change uses the current roster');
});

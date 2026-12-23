// A throw-away database for the term-two trial: the platform's own SQL files on an in-process Postgres.
// Every name below is invented. Nothing here reads or reaches the live project.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const sql = name => readFileSync(new URL(`../../supabase/${name}.sql`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
// Local test accounts only (this server listens on 127.0.0.1).
export const TRIAL_PASSWORD = 'trial-2027';
const FIRST = ['يوسف', 'عمر', 'آدم', 'حمزة', 'سيف', 'زياد', 'مالك', 'أنس', 'ريان', 'ياسين', 'كريم', 'بلال', 'تميم', 'فارس', 'عبد الله', 'عمر', 'نوح', 'سليم', 'رامي', 'هادي', 'جاد', 'أدهم', 'وائل', 'باسل'];
const LAST = ['النموذجي', 'التجريبي', 'المثالي', 'الافتراضي'];
const CLASSES = ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B', '7A', '7B', '8A', '8B', '9A', '10A', 'بدون فصل'];
const TEACHERS = ['سامي', 'عادل', 'نادر', 'رأفت', 'ماهر', 'حسام', 'وليد', 'شادي', 'هاني', 'طارق', 'عماد', 'رامز', 'أيمن', 'باسل', 'مروان', 'جلال', 'صبري', 'فؤاد', 'فوزي'];

export async function createTrialDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text unique);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    create schema extensions; grant usage on schema extensions to anon, authenticated, service_role; create extension if not exists pgcrypto with schema extensions;`);
  await db.exec('create role authenticator nologin');
  // Every migration behind the platform's sections, in the order the school received them. Left out: one-off data
  // corrections, and the parents' report (its secret settings live only in the school's project).
  const FILES = ['teacher-onboarding', 'dashboard', 'roster-management', 'monthly-and-champions', 'independent-knight', 'khairkom-nominations', 'khairkom-identity-number', 'khairkom-test-parts',
    'week-workflow-control', 'khairkom-supervision', 'khairkom-supervisor-add', 'khairkom-nominee-edit', 'monthly-four-periods-lock', 'monthly-allow-teacher-edits', 'monthly-partial-drafts',
    'monthly-workflow-control', 'monthly-nimr-read', 'teacher-appearance', 'teacher-own-roster', 'roster-approval', 'weekly-teacher-edits', 'khairkom-periods', 'school-account-recovery',
    'khairkom-second-month-access', 'khairkom-third-round', 'khairkom-nas-duha', 'nimr-weekly-report', 'dashboard-viewers', 'teacher-profile', 'term-skipped-weeks', 'student-levels', 'act-as-teacher',
    'nimr-weekly-review', 'parent-support-requests', 'parent-support-suggestions', 'monthly-range-required', 'student-control-center', 'monthly-joined-students', 'monthly-roster-exceptions', 'class-changes', 'student-previous-records', 'report-periods', 'roster-request-reasons', 'khairkom-fourth-round',
    'platform-issues-bulk-unblock', 'khairkom-fourth-round-open', 'monthly-admin-edit', 'teacher-push-notifications', 'khairkom-recitation-levels', 'own-teacher-ring', 'own-teacher-switch', 'own-teacher-admin-link', 'new-look-trial'];
  // The school's own rows in three of them (real names) stay out; the tables and rules are the same.
  const only = { 'class-changes': text => text.split('insert into public.class_changes')[0] + 'commit;', 'monthly-range-required': text => text.split('do $$\ndeclare teachers')[0] + 'commit;',
    'monthly-roster-exceptions': text => text.replace(/insert into public\.monthly_roster_exceptions[\s\S]*?on conflict do nothing;/, ''),
    'term-skipped-weeks': text => text.split('do $$declare before_data')[0] + 'commit;', 'student-previous-records': text => text.split('-- parent_report_lookup: after')[0] + 'commit;' };
  for (const file of FILES) {
    try { await db.exec((only[file] || (text => text))(sql(file))); } catch (error) { throw new Error(`${file}.sql: ${error.message}`); }
    // Two supervisors that the Khairkom and weekly-report migrations look for by username.
    if (file === 'dashboard') await db.exec(`insert into teacher_accounts(username,full_name,class_name,activation_hash) values('quran17','نمر التجريبي','2C','-'),('quran19','عثمان التجريبي','3C','-');
      create table quran_private.parent_report_settings(singleton boolean primary key default true, hash_key bytea); create table quran_private.parent_report_links(iqama_hash bytea primary key, student_id uuid);`);
  }
  // From parent-visibility.sql, whose other half needs the live parent-report settings.
  await db.exec('alter table public.monthly_workflow_access add column parent_visible boolean not null default false');
  await db.exec(sql('parent-visibility').match(/create or replace function public\.set_month_parent_visible[\s\S]*?to authenticated;/)[0]);

  // The first term as the school runs it: week 4 to week 16 without the November break, and today is its next-to-last week.
  const { rows: [{ week }] } = await db.query(`select to_char(d - extract(dow from d)::int,'YYYY-MM-DD') week from (select (now() at time zone 'Asia/Riyadh')::date d) t`);
  const shift = days => new Date(Date.parse(`${week}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  const term = (await db.query(`insert into school_terms(name,starts_on,ends_on,first_week_number,skipped_weeks) values('الترم الأول (تجريبي)',$1,$2,4,array[$3::date]) returning id`, [shift(-84), shift(11), shift(-28)])).rows[0].id;
  const users = new Map();
  const addUser = async (login, email) => {
    const { rows: [{ id }] } = await db.query('insert into auth.users(email) values($1) returning id', [email]);
    users.set(login, { id, email }); return id;
  };
  await db.query(`insert into admin_accounts(email,activation_hash,auth_user_id,activated_at) values('trial-admin@example.invalid','-',$1,now())`, [await addUser('trial-admin', 'trial-admin@example.invalid')]);
  for (const [k, name] of [...TEACHERS, 'نمر', 'عثمان'].entries()) {
    const username = ['quran17', 'quran19'][k - TEACHERS.length] || `quran${k + 41}`, ring = CLASSES[k] || ['2C', '3C'][k - TEACHERS.length], size = k === 8 ? 14 : k === 9 ? 27 : 10 + (k * 5) % 8;
    const uid = await addUser(username, `${username}@quran-school.invalid`);
    await db.query(`insert into teacher_accounts(username,full_name,class_name,activation_hash,auth_user_id,activated_at) values($1,$2,$3,'-',$4,now()) on conflict (username) do update set auth_user_id=excluded.auth_user_id,activated_at=now()`, [username, `${name} التجريبي`, ring, uid]);
    const ids = [];
    for (let n = 0; n < size; n++) ids.push((await db.query(`insert into students(teacher_username,full_name,source_class,created_at) values($1,$2,$3,$4) returning id`,
      [username, `${FIRST[(n + k * 7) % FIRST.length]} ${LAST[(n + k) % 4]}`, ring, shift(-90)])).rows[0].id);
    const past = Array.from({ length: 12 }, (_, n) => shift(7 * n - 84)).filter(day => day !== shift(-28));
    for (const [n, start] of [...past, week].entries()) {
      const w = n + 9;
      const state = start !== week ? 'submitted' : k === 8 ? 'half' : [3, 6, 12, 15].includes(k) ? (k % 2 ? 'half' : '') : k === 9 ? '' : 'submitted';
      if (!state) continue;
      const done = state === 'submitted';
      const { rows: [{ id }] } = await db.query(`insert into weekly_reviews(teacher_username,term_id,week_start,status,submitted_at,knight_student_id) values($1,$2,$3,$4,$5,$6) returning id`,
        [username, term, start, done ? 'submitted' : 'draft', done ? new Date().toISOString() : null, done ? ids[(k + w) % size] : null]);
      const marks = ids.map((sid, n) => {
        const s = done || n < size * .6 ? [2 + (n + w + k) % 3, 1 + (n + w) % 2, 1 + (n + k) % 2, 2, n % 4 ? 0 : 1, 0] : [null, null, null, null, 0, 0];
        return [sid, ...s];
      });
      await db.query(`insert into weekly_evaluations(review_id,teacher_username,student_id,memorization,revision,improvement,commitment,bonus_memorization,bonus_revision)
        select $1,$2,(m->>0)::uuid,(m->>1)::int,(m->>2)::int,(m->>3)::int,(m->>4)::int,(m->>5)::int,(m->>6)::int from jsonb_array_elements($3::jsonb) m`, [id, username, JSON.stringify(marks)]);
    }
  }
  // The first two periods are written, so the third continues from each student's last point.
  const months = [0, 1].map(n => { const d = new Date(`${shift(-84).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); });
  const range = (fs, fa, ts, ta, text) => JSON.stringify({ none: false, text, range: { from_surah: fs, from_ayah: fa, to_surah: ts, to_ayah: ta } });
  for (const { username } of (await db.query('select username from teacher_accounts order by username')).rows) for (const [n, month] of months.entries()) {
    const { rows: [{ id }] } = await db.query(`insert into monthly_reports(teacher_username,term_id,month_start) values($1,$2,$3) returning id`, [username, term, month]);
    const memorized = n ? range(85, 1, 83, 20, 'من سورة البروج آية 1 إلى سورة المطففين آية 20') : range(93, 1, 86, 17, 'من سورة الضحى آية 1 إلى سورة الطارق آية 17');
    await db.query(`insert into monthly_entries(report_id,teacher_username,student_id,memorization,revision) select $1,$2,id,$3::jsonb,$4::jsonb from students where teacher_username=$2`, [id, username, memorized, range(114, 1, 114, 6, 'من سورة الناس آية 1 إلى سورة الناس آية 6')]);
  }
  // Two rings exchanged classes three weeks ago: their reports before it belong to the other class.
  await db.query(`insert into class_changes(teacher_username,changed_on,class_before,class_after,students_now_with,students_now_with_name,history_of_class_after,history_of_class_after_name)
    values('quran46',$1,'3A','3B','quran45','ماهر التجريبي','quran45','ماهر التجريبي'),('quran45',$1,'3B','3A','quran46','حسام التجريبي','quran46','حسام التجريبي')`, [shift(-20)]);
  // The owner's account has every section; «trial-office» is an ordinary administration account.
  await db.exec(`update admin_accounts set can_act_as_teacher=true, own_teacher_username='quran49'; insert into quran_private.support_inbox_owners select auth_user_id from admin_accounts`);
  await db.query(`insert into admin_accounts(email,activation_hash,auth_user_id,activated_at) values('trial-office@example.invalid','-',$1,now())`, [await addUser('trial-office', 'trial-office@example.invalid')]);
  await db.query(`insert into level_periods(term_id,name,starts_on,ends_on,is_open) values($1,'الفترة الأولى',$2,$3,false)`, [term, shift(-80), shift(-20)]);
  await db.exec(`update public.new_look_settings set audience='invited'; insert into public.new_look_teachers(teacher_username,invited) values('quran49',true),('quran50',true)`);
  // Messages waiting for the administration: parents whose number shows no report, and teachers' questions.
  const some = async (teacher, n) => (await db.query('select id,full_name,source_class from students where teacher_username=$1 order by full_name offset $2 limit 1', [teacher, n])).rows[0];
  await db.exec(`insert into quran_private.parent_report_settings(hash_key) values(decode(repeat('ab',32),'hex'))`);
  const [right, wrong, other, moved] = [await some('quran41', 2), await some('quran42', 1), await some('quran42', 5), await some('quran44', 3)];
  const hash = `extensions.hmac(convert_to($1,'UTF8'),decode(repeat('ab',32),'hex'),'sha256')`;
  await db.query(`insert into quran_private.parent_report_links values(${hash},$2)`, ['1000000002', other.id]);
  for (const [name, iqama, cls, phone, note, status, hours, linked] of [
    [right.full_name, '1000000001', '1A', '0500000001', 'لا يظهر لي تقرير ابني بعد كتابة الرقم', 'new', 2], [wrong.full_name, '1000000002', '1B', '0500000002', 'يظهر لي تقرير طالب آخر', 'new', 20],
    [moved.full_name, '1000000003', '1A', null, null, 'new', 50], ['صهيب المخترع', '1000000004', null, '0500000004', null, 'new', 75], [right.full_name, '1000000005', '1A', '0500000005', null, 'done', 120, right.id]])
    await db.query(`insert into quran_private.parent_support_requests(student_name,iqama,class_name,phone,note,status,created_at,resolved_at,linked_student_id) values($1,$2,$3,$4,$5,$6,now()-$7*interval '1 hour',case when $6='done' then now() end,$8)`, [name, iqama, cls, phone, note, status, hours, linked || null]);
  const { rows: [{ id: set }] } = await db.query(`insert into khairkom_nomination_sets(teacher_username,term_id,period_no) values('quran49',$1,1) returning id`, [term]), blocked = [await some('quran49', 0), await some('quran49', 4)];
  for (const [n, s] of blocked.entries()) await db.query(`insert into khairkom_nominations(set_id,teacher_username,student_id,memorization_amount,identity_number,test_parts) values($1,'quran49',$2,'جزء عم',$3,array[30]::smallint[])`, [set, s.id, `200000000${n}`]);
  await db.exec(`update teacher_accounts set phone='0500000049' where username='quran49'`);
  for (const [teacher, category, student, message, status, reply, hours] of [
    ['quran49', 'khairkom_block', blocked[0].id, 'الطالب لم يُختبر في الترشيح الأول، وأريد ترشيحه الآن', 'open', null, 3], ['quran52', 'evaluation', null, 'لا أستطيع اعتماد تقييم الأسبوع الماضي', 'open', null, 26],
    ['quran49', 'monthly', null, 'هل أكتب المراجعة للطالب الغائب؟', 'resolved', 'نعم، اختر «غائب» في التقرير.', 90]])
    await db.query(`insert into quran_private.platform_issues(teacher_username,actor_id,category,student_id,term_id,period_no,message,status,reply,created_at,resolved_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,now()-$10*interval '1 hour',case when $8<>'open' then now() end)`, [teacher, users.get(teacher).id, category, student, term, category === 'khairkom_block' ? 4 : null, message, status, reply, hours]);
  // Nominations: the third round closed, the fourth open; «quran49» has not reviewed the fourth, and «quran55» reviewed it without nominees.
  await db.query('update school_terms set khairkom_fourth_round_open=true where id=$1', [term]);
  await db.exec('set session_replication_role=replica'); // the guards ask for a signed-in teacher; these rows are seeds
  let number = 3000000000;
  for (const [round, teachers] of [[3, ['quran41', 'quran44', 'quran50']], [4, ['quran41', 'quran42', 'quran44', 'quran46', 'quran50', 'quran52', 'quran55']]]) for (const [n, teacher] of teachers.entries()) {
    const { rows: [{ id }] } = await db.query('insert into khairkom_nomination_sets(teacher_username,term_id,period_no) values($1,$2,$3) returning id', [teacher, term, round]);
    if (teacher !== 'quran55') for (let k = 0; k < 2 + n % 4; k++) {
      const s = await some(teacher, k * 2), parts = k % 3 === 1 ? [] : [[30], [29, 30], [26, 27, 28, 29, 30], [31]][(n + k) % 4], level = !parts.length && round === 4 && n % 2 ? 3 + n : null;
      await db.query("insert into khairkom_nominations(set_id,teacher_username,student_id,memorization_amount,identity_number,test_parts,recitation_level) values($1,$2,$3,'-',$4,$5::smallint[],$6)", [id, teacher, s.id, String(++number), parts, level]);
    }
  }
  await db.exec('set session_replication_role=origin');
  for (const [teacher, note] of [['quran41', 'التزام وتحسن مستمر'], ['quran44', ''], ['quran52', '']]) for (const n of [0, 3, 5]) await db.query('insert into semester_honors(term_id,teacher_username,student_id,note) values($1,$2,$3,$4)', [term, teacher, (await some(teacher, n)).id, note]);
  await db.exec(`insert into quran_private.push_subscriptions(teacher_username,endpoint,p256dh,auth) select username,'https://push.invalid/'||username,repeat('k',40),repeat('a',16) from teacher_accounts where username in ('quran41','quran49','quran50')`);
  return { db, users, term, week };
}

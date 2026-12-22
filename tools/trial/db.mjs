// A throw-away database for the term-two trial: the platform's own SQL files on an in-process Postgres.
// Every name below is invented. Nothing here reads or reaches the live project.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const sql = name => readFileSync(new URL(`../../supabase/${name}.sql`, import.meta.url), 'utf8');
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
    grant execute on function auth.uid() to anon, authenticated, service_role;`);
  for (const file of ['teacher-onboarding', 'dashboard', 'roster-management', 'monthly-and-champions', 'khairkom-nominations',
    'week-workflow-control', 'independent-knight', 'weekly-teacher-edits']) {
    try { await db.exec(sql(file)); } catch (error) { throw new Error(`${file}.sql: ${error.message}`); }
  }
  // term-skipped-weeks.sql without its one-off data change for the first term.
  await db.exec(sql('term-skipped-weeks').split('do $$declare before_data')[0] + 'commit;');

  // The rest of what the teacher's current dashboard reads. Files tied to named staff accounts stay out.
  await db.exec('create role authenticator nologin');
  for (const file of ['khairkom-identity-number', 'monthly-four-periods-lock', 'monthly-allow-teacher-edits', 'monthly-partial-drafts', 'monthly-workflow-control',
    'monthly-nimr-read', 'teacher-appearance', 'teacher-own-roster', 'roster-approval', 'dashboard-viewers', 'teacher-profile', 'student-levels',
    'monthly-joined-students', 'report-periods', 'roster-request-reasons', 'monthly-admin-edit', 'new-look-trial']) {
    try { await db.exec(sql(file)); } catch (error) { throw new Error(`${file}.sql: ${error.message}`); }
  }
  // From khairkom-periods.sql: enough for the current look to open. Saving nominations is not part of the trial.
  await db.exec('alter table public.khairkom_nomination_sets add column period_no integer not null default 1');
  // From parent-visibility.sql, whose other half needs the live parent-report settings.
  // The parts of student-control-center.sql that roster requests use; the control centre itself is the owner's.
  const part = (from, to, file = 'student-control-center') => { const text = sql(file).replaceAll('\r\n', '\n'), at = text.indexOf(from), end = text.indexOf(to, at); if (at < 0 || end < 0) throw new Error(`${file}.sql: ${from}`); return text.slice(at, end + to.length); };
  await db.exec(part('create table if not exists quran_private.student_previous_records', '\n);', 'student-previous-records'));
  await db.exec(part('create table if not exists quran_private.student_control_log', '\n);') + part('create or replace function quran_private.student_has_history', '$$;\n'));
  await db.exec("create function quran_private.control_bypass() returns boolean language sql stable as 'select false'");
  await db.exec('alter table public.monthly_workflow_access add column parent_visible boolean not null default false');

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
  for (const [k, name] of TEACHERS.entries()) {
    const username = `quran${k + 41}`, size = k === 8 ? 14 : k === 9 ? 27 : 10 + (k * 5) % 8;
    const uid = await addUser(username, `${username}@quran-school.invalid`);
    await db.query(`insert into teacher_accounts(username,full_name,class_name,activation_hash,auth_user_id,activated_at) values($1,$2,$3,'-',$4,now())`, [username, `${name} التجريبي`, CLASSES[k], uid]);
    const ids = [];
    for (let n = 0; n < size; n++) ids.push((await db.query(`insert into students(teacher_username,full_name,source_class,created_at) values($1,$2,$3,$4) returning id`,
      [username, `${FIRST[(n + k * 7) % FIRST.length]} ${LAST[(n + k) % 4]}`, CLASSES[k], shift(-90)])).rows[0].id);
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
  await db.query(`insert into level_periods(term_id,name,starts_on,ends_on,is_open) values($1,'الفترة الأولى',$2,$3,false)`, [term, shift(-80), shift(-20)]);
  await db.exec(`update public.new_look_settings set audience='invited'; insert into public.new_look_teachers(teacher_username,invited) values('quran49',true),('quran50',true)`);
  return { db, users, term, week };
}

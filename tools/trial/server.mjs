// Local trial server: the term-two pages plus just enough of Supabase's HTTP interface for them.
// Requests run in Postgres as the signed-in account, so row security and the save rules are the real ones.
import http from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createTrialDatabase, TRIAL_PASSWORD } from './db.mjs';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', webmanifest: 'application/manifest+json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', ttf: 'font/ttf', svg: 'image/svg+xml' };
const ident = name => { if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw Object.assign(new Error('اسم غير صالح'), { status: 400 }); return `"${name}"`; };
const b64 = value => Buffer.from(value).toString('base64url');

export async function startTrialServer(port = 0) {
  const { db, users, term, week } = await createTrialDatabase();
  const secret = randomBytes(32), refresh = new Map();
  let fault = null; // { mode: 'offline' | 'drop', match, times } — tests only
  const sign = text => createHmac('sha256', secret).update(text).digest('base64url');
  const session = user => {
    const now = Math.floor(Date.now() / 1000), body = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: user.id, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600 }))}`;
    const refresh_token = randomBytes(12).toString('hex'); refresh.set(refresh_token, user);
    return { access_token: `${body}.${sign(body)}`, refresh_token, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user: profile(user) };
  };
  const profile = user => ({ id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
  const userOf = header => {
    const [h, p, s] = (header || '').replace(/^Bearer /, '').split('.');
    if (!s) return null;
    const good = Buffer.from(sign(`${h}.${p}`)), given = Buffer.from(s);
    if (good.length !== given.length || !timingSafeEqual(good, given)) return null;
    const claims = JSON.parse(Buffer.from(p, 'base64url'));
    return claims.exp * 1000 > Date.now() ? [...users.values()].find(user => user.id === claims.sub) || null : null;
  };
  const asUser = (user, work) => db.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true)`, [user?.id || '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return work(tx);
  });
  // JSON like PostgREST: dates stay as text.
  const json = async (tx, query, values) => (await tx.query(`select coalesce(json_agg(to_json(q)),'[]'::json) data from (${query}) q`, values)).rows[0].data;

  async function rest(user, url, body, method, prefer) {
    const name = url.pathname.slice('/rest/v1/'.length);
    if (name.startsWith('rpc/')) {
      const fn = name.slice(4); ident(fn);
      return asUser(user, async tx => {
        const { rows: [meta] } = await tx.query(`select p.proretset "set", p.proargnames names, array(select format_type(t,null) from unnest(p.proargtypes) t) types from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1`, [fn]);
        if (!meta) throw Object.assign(new Error('الدالة غير موجودة'), { status: 404, code: 'PGRST202' });
        const keys = Object.keys(body || {}), type = key => meta.types[meta.names.indexOf(key)];
        const call = `public.${ident(fn)}(${keys.map((key, i) => `${ident(key)}=>$${i + 1}::${type(key)}`).join(',')})`;
        const values = keys.map(key => type(key) === 'jsonb' ? JSON.stringify(body[key]) : body[key]);
        if (meta.set) return json(tx, `select * from ${call}`, values);
        return (await tx.query(`select to_json(${call}) v`, values)).rows[0]?.v ?? null;
      });
    }
    const where = [], values = [];
    let order = '', limit = '';
    for (const [key, value] of url.searchParams) {
      if (key === 'select') continue;
      else if (key === 'order') order = ' order by ' + value.split(',').map(part => { const [column, way] = part.split('.'); return `${ident(column)} ${way === 'desc' ? 'desc' : 'asc'}`; }).join(',');
      else if (key === 'limit' || key === 'offset') limit += ` ${key} ${Number(value) || 0}`;
      else if (value.startsWith('eq.')) { values.push(value.slice(3)); where.push(`${ident(key)}::text=$${values.length}`); }
      else if (value.startsWith('in.(')) { values.push(value.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, ''))); where.push(`${ident(key)}::text=any($${values.length}::text[])`); }
      else if (/^(is|neq|gte|lte|gt|lt)\./.test(value)) {
        const dot = value.indexOf('.'), op = value.slice(0, dot), text = value.slice(dot + 1);
        if (op === 'is') where.push(`${ident(key)} is ${['true', 'false'].includes(text) ? text : 'null'}`);
        else { values.push(text); where.push(`${ident(key)}${({ neq: '<>', gte: '>=', lte: '<=', gt: '>', lt: '<' })[op]}$${values.length}`); }
      }
      else throw Object.assign(new Error(`مرشح غير مدعوم في الخادم التجريبي: ${key}`), { status: 400 });
    }
    const columns = (url.searchParams.get('select') || '*').split(',').map(c => c.trim() === '*' ? '*' : ident(c.trim())).join(',');
    // Plain table writes, still as the signed-in account: only the sent columns are named, so column permissions hold too.
    if (['POST', 'PATCH'].includes(method) && !prefer.includes('resolution=')) {
      const table = `public.${ident(name)}`, keys = Object.keys(Array.isArray(body) ? body[0] : body), names = keys.map(ident).join(',');
      if (method === 'PATCH' && !where.length) throw Object.assign(new Error('تعديل بلا مرشح'), { status: 400 });
      values.push(JSON.stringify([].concat(body)));
      const sent = `(select ${names} from json_populate_recordset(null::${table},$${values.length}::json))`;
      const write = method === 'POST' ? `insert into ${table}(${names}) ${sent}` : `update ${table} set (${names})=${sent} where ${where.join(' and ')}`;
      return asUser(user, async tx => (await tx.query(`with w as (${write} returning ${columns}) select coalesce(json_agg(to_json(w)),'[]'::json) data from w`, values)).rows[0].data);
    }
    return asUser(user, tx => json(tx, `select ${columns} from public.${ident(name)}${where.length ? ' where ' + where.join(' and ') : ''}${order}${limit}`, values));
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
    try {
      if (req.method === 'OPTIONS') return send(204);
      const slow = /(?:^|; )trial-delay=(\d+)/.exec(req.headers.cookie || '')?.[1]; // the distance to a real server
      if (slow && /^\/(rest|auth|functions)\//.test(url.pathname)) await new Promise(done => setTimeout(done, +slow));
      let raw = ''; for await (const part of req) raw += part;
      const body = raw ? JSON.parse(raw) : {};
      if (url.pathname === '/trial/fault') { fault = body.mode ? { ...body } : null; return send(200, {}); }
      const hit = fault && fault.times > 0 && url.pathname.includes(fault.match);
      if (hit) fault.times--;
      if (hit && fault.mode === 'offline') return req.socket.destroy();
      if (url.pathname === '/functions/v1/school-account') {
        if (body.action === 'switch_own_teacher') {
          const owner = userOf(`Bearer ${body.access_token}`), linked = owner && (await db.query('select * from public.begin_own_teacher_switch($1)', [owner.id])).rows[0];
          return linked ? send(200, { ...session([...users.values()].find(x => x.id === linked.auth_user_id)), teacher: linked.username }) : send(403, { message: 'هذا الحساب غير مربوط بحساب معلم.' });
        }
        const name = String(body.username || '').trim().toLowerCase().split('@')[0], user = users.get(name);
        if (body.action !== 'login') return send(400, { message: 'هذه الخدمة غير متاحة في النسخة التجريبية.' });
        return user && body.password === (user.password || TRIAL_PASSWORD) ? send(200, session(user)) : send(403, { message: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      }
      const user = userOf(req.headers.authorization);
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        const owner = users.get(String(body.email || '').split('@')[0]);
        return owner && body.password === (owner.password || TRIAL_PASSWORD) ? send(200, session(owner)) : send(400, { code: 'invalid_credentials', message: 'Invalid login credentials' });
      }
      if (url.pathname === '/auth/v1/token') { const owner = refresh.get(body.refresh_token); refresh.delete(body.refresh_token); return owner ? send(200, session(owner)) : send(400, { code: 'refresh_token_not_found', message: 'انتهت الجلسة' }); }
      if (url.pathname === '/auth/v1/user' && req.method === 'PUT' && user) { if (body.password === (user.password || TRIAL_PASSWORD)) return send(422, { code: 422, error_code: 'same_password', msg: 'same' }); user.password = body.password; return send(200, profile(user)); }
      if (url.pathname === '/auth/v1/user') return user ? send(200, profile(user)) : send(401, { code: 'bad_jwt', message: 'انتهت الجلسة' });
      if (url.pathname === '/auth/v1/logout') return send(204);
      // The two edge functions behind «حسابات المعلمين», with the same rules and records; no message leaves this computer.
      if (url.pathname === '/functions/v1/teacher-password' || url.pathname === '/functions/v1/send-teacher-push') {
        const boss = user && (await db.query('select 1 from admin_accounts where auth_user_id=$1 and active and can_act_as_teacher', [user.id])).rows[0];
        if (!boss) return send(403, { message: 'هذه الصلاحية لحساب الإدارة المخوّل فقط' });
        if (url.pathname.endsWith('teacher-password')) { users.get(body.teacher).password = body.password; await db.query('select public.record_teacher_password_change($1,$2)', [user.id, body.teacher]); return send(200, { ok: true }); }
        const { rows: [{ made }] } = await db.query('select public.push_create_message($1,$2,$3,$4) made', [user.id, body.teacher, body.title, body.body]), delivered = made.subscriptions.length;
        await db.query('select public.push_record_result($1,$2,$3)', [made.id, delivered, []]); return send(200, { id: made.id, devices: delivered, delivered, removed: 0 });
      }
      if (url.pathname.startsWith('/rest/v1/')) {
        const data = await rest(user, url, body, req.method, String(req.headers.prefer || ''));
        if (req.method === 'HEAD') { res.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Range': `*/${data.length}` }); return res.end(); } // a count only
        if (hit && fault.mode === 'drop') return req.socket.destroy(); // saved, but the answer never arrives
        if (req.headers.accept?.includes('vnd.pgrst.object')) return data.length === 1 ? send(200, data[0]) : send(406, { code: 'PGRST116', message: 'صفوف غير متوقعة' });
        return send(200, data);
      }
      // The trial talks to this server, never to the project in config.js.
      if (url.pathname === '/term2/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); return res.end(`window.YASSARNAHU_TERM2=Object.freeze({supabaseUrl:location.origin,supabasePublishableKey:'local-trial',trial:true});`); }
      // The current look runs here too, on the same trial database.
      if (url.pathname === '/assets/supabase-config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); return res.end(`window.QURAN_PLATFORM_CONFIG=Object.freeze({supabaseUrl:location.origin,supabasePublishableKey:'local-trial'});`); }
      let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
      if (!file.startsWith(DIST)) return send(403, {});
      if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': `${TYPES[path.extname(file).slice(1)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' }); res.end(data);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return send(404, { message: 'غير موجود' });
      send(error.status || (error.code === '42501' ? 403 : 400), { code: error.code || '', message: error.message, details: null, hint: null });
    }
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, db, term, week, close: async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); await db.close(); } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { url } = await startTrialServer(Number(process.env.PORT) || 5183);
  console.log(`الخادم التجريبي: ${url}/term2/`);
}

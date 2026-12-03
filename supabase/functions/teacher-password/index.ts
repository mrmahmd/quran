// The administration account allowed to act as a teacher (admin_accounts.can_act_as_teacher, see
// act-as-teacher.sql) sets a new password for one teacher. Only that teacher's existing auth user is
// changed; no account is created and no role is altered. Each change is recorded in quran_private.admin_audit.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.1'

const origin = 'https://mrmahmd.github.io'
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
}
const reply = (status: number, body: Record<string, unknown> = {}) => Response.json(body, { status, headers })
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
})

Deno.serve(async (req) => {
  if (req.headers.get('origin') && req.headers.get('origin') !== origin) return reply(403, { message: 'غير مسموح' })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply(405, { message: 'الطلب غير مدعوم' })

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: caller, error: callerError } = await admin.auth.getUser(token)
  if (callerError || !caller?.user) return reply(401, { message: 'سجّل الدخول مرة أخرى' })
  const { data: account } = await admin.from('admin_accounts').select('active, can_act_as_teacher')
    .eq('auth_user_id', caller.user.id).maybeSingle()
  if (!account?.active || account.can_act_as_teacher !== true) return reply(403, { message: 'هذه الصلاحية لحساب الإدارة المخوّل فقط' })

  let body: { teacher?: unknown; password?: unknown }
  try { body = await req.json() } catch { return reply(400, { message: 'الطلب غير صالح' }) }
  const teacher = typeof body.teacher === 'string' ? body.teacher.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!/^[a-z][a-z0-9._-]{1,63}$/.test(teacher)) return reply(400, { message: 'المعلم غير صحيح' })
  if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return reply(400, { message: 'كلمة المرور ٨ أحرف على الأقل، وفيها حروف إنجليزية وأرقام' })
  }

  const { data: row } = await admin.from('teacher_accounts').select('auth_user_id, active').eq('username', teacher).maybeSingle()
  if (!row?.active || !row.auth_user_id) return reply(404, { message: 'المعلم غير نشط أو لم يفعّل حسابه بعد' })

  const updated = await admin.auth.admin.updateUserById(row.auth_user_id, { password })
  if (updated.error) {
    if (updated.error.code === 'same_password') return reply(400, { message: 'اختر كلمة مرور مختلفة عن الحالية' })
    if (updated.error.code === 'weak_password') return reply(400, { message: 'اختر كلمة مرور أقوى' })
    return reply(503, { message: 'تعذّر تغيير كلمة المرور. حاول مرة أخرى' })
  }
  await admin.rpc('record_teacher_password_change', { p_admin: caller.user.id, p_teacher: teacher })
  return reply(200, { ok: true })
})

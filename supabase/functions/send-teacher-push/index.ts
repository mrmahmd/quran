// تنبيهات الجوال للمعلمين (teacher-push-notifications.sql).
//  { action: 'key' }  ← أي حساب مسجّل: يُرجع مفتاح VAPID العام ليشترك الجهاز.
//  { action: 'send', teacher, title, body } ← حساب الإدارة المخوّل فقط: يحفظ الرسالة ويرسلها لكل أجهزة المعلم.
// مفاتيح VAPID تُولَّد هنا أول مرة وتُحفظ في quran_private.push_vapid؛ المفتاح السري لا يخرج من الخادم.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.1'
import webpush from 'npm:web-push@3.6.7'

const allowed = (origin: string) => origin === 'https://mrmahmd.github.io' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
const corsHeaders = (origin: string) => ({
  'Access-Control-Allow-Origin': allowed(origin) ? origin : 'https://mrmahmd.github.io',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
})
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
})

let keys: { public_key: string; private_key: string } | null = null
async function vapidKeys() {
  if (keys) return keys
  const { data, error } = await admin.rpc('push_vapid_keys')
  if (error) throw error
  if (data?.public_key) return (keys = data)
  const fresh = webpush.generateVAPIDKeys()
  const stored = await admin.rpc('push_vapid_store', { p_public: fresh.publicKey, p_private: fresh.privateKey })
  if (stored.error) throw stored.error
  return (keys = stored.data) // مفتاح من سبقنا إن وُجد، فلا يختلف المفتاح بين طلبين متزامنين
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || ''
  const headers = corsHeaders(origin)
  const reply = (status: number, body: Record<string, unknown> = {}) => Response.json(body, { status, headers })
  if (origin && !allowed(origin)) return reply(403, { message: 'غير مسموح' })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply(405, { message: 'الطلب غير مدعوم' })

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: caller, error: callerError } = await admin.auth.getUser(token)
  if (callerError || !caller?.user) return reply(401, { message: 'سجّل الدخول مرة أخرى' })

  let body: { action?: unknown; teacher?: unknown; title?: unknown; body?: unknown }
  try { body = await req.json() } catch { return reply(400, { message: 'الطلب غير صالح' }) }

  try {
    const { public_key, private_key } = await vapidKeys()
    if (body.action === 'key') return reply(200, { publicKey: public_key })
    if (body.action !== 'send') return reply(400, { message: 'الطلب غير صالح' })

    const teacher = typeof body.teacher === 'string' ? body.teacher.trim() : ''
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const text = typeof body.body === 'string' ? body.body.trim() : ''
    if (!/^quran\d{2}$/.test(teacher)) return reply(400, { message: 'المعلم غير صحيح' })
    if (!title || title.length > 80) return reply(400, { message: 'العنوان من ١ إلى ٨٠ حرفًا' })
    if (!text || text.length > 500) return reply(400, { message: 'نص الرسالة من ١ إلى ٥٠٠ حرف' })

    const created = await admin.rpc('push_create_message', { p_admin: caller.user.id, p_teacher: teacher, p_title: title, p_body: text })
    if (created.error) {
      if (created.error.code === '42501') return reply(403, { message: 'هذه الصلاحية لحساب الإدارة المخوّل فقط' })
      if (created.error.code === 'P0002') return reply(404, { message: 'المعلم غير نشط' })
      throw created.error
    }
    const { id, subscriptions } = created.data as { id: number; subscriptions: { endpoint: string; p256dh: string; auth: string }[] }

    webpush.setVapidDetails('https://mrmahmd.github.io/quran/', public_key, private_key)
    const payload = JSON.stringify({ id, title, body: text, url: './#messages' })
    const gone: string[] = []
    let delivered = 0
    await Promise.all(subscriptions.map(async sub => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 60 * 60 * 24 * 3, urgency: 'high' })
        delivered++
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) gone.push(sub.endpoint) // الجهاز ألغى التنبيهات أو حذف التطبيق
        else console.error('push failed', status, (error as Error).message)
      }
    }))
    await admin.rpc('push_record_result', { p_id: id, p_delivered: delivered, p_gone: gone })
    return reply(200, { id, devices: subscriptions.length, delivered, removed: gone.length })
  } catch (error) {
    console.error(error)
    return reply(503, { message: 'تعذّر إرسال التنبيه الآن. حاول مرة أخرى' })
  }
})

import { json, authSite, sha256 } from '../../src/lib.js';
import { dbGet, dbCreate, dbUpdate, dbDelete } from '../../src/firebase.js';

// استهلاك رصيد الطلبات (للباقات بعدد طلبات). موقعك بينده عليه قبل ما ينفّذ الطلب.
// POST هيدر x-api-key  {"customer_ref":"user42","count":1,"request_id":"اختياري لمنع الخصم المزدوج لو الطلب اتعاد"}
export async function onRequestPost({ request, env }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const b = await request.json().catch(() => ({}));
  const count = b.count == null ? 1 : Number(b.count);
  if (!b.customer_ref || !Number.isInteger(count) || count < 1 || count > 1000) return json({ error: 'bad_request' }, 400);
  const subPath = 'subscriptions/' + site.id + '__' + await sha256(String(b.customer_ref));
  let sub = await dbGet(env, subPath);
  if (!sub) return json({ ok: false, error: 'no_subscription' }, 404);

  let gate = null;
  if (b.request_id) {
    gate = 'usage/' + site.id + '__' + await sha256(String(b.request_id));
    if (!await dbCreate(env, 'usage', gate.split('/')[1], { count, at: Date.now() })) return json({ ok: true, duplicate: true, remaining: sub.credits || 0 });
  }
  const fail = async (error, extra = {}) => { if (gate) await dbDelete(env, gate); return json({ ok: false, error, ...extra }, 402); };
  for (let i = 0; i < 4; i++) {
    const now = Date.now();
    if (sub.credits_until > 0 && sub.credits_until < now) return fail('expired', { remaining: 0 });
    if ((sub.credits || 0) < count) return fail('no_credits', { remaining: sub.credits || 0 });
    const up = await dbUpdate(env, subPath, { credits: sub.credits - count }, sub._t);
    if (up) return json({ ok: true, remaining: sub.credits - count, ends_at: sub.ends_at || null });
    sub = await dbGet(env, subPath);   // تعارض مع استهلاك متزامن: نعيد المحاولة بالرصيد الجديد
  }
  return fail('busy');
}

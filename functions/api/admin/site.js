import { json } from '../../../src/lib.js';
import { sha256 } from '../../../src/lib.js';
import { adminAuth } from '../../../src/adminauth.js';
import { dbGet, dbSet, dbDelete } from '../../../src/firebase.js';

const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

// تسجيل مشروع جديد من اللوحة: بيولّد API key و callback secret (بيتعرضوا مرة واحدة) وبيضيف أول باقة.
// {action:'plan', site_id, plan, price_egp, days} لإضافة باقة لمشروع موجود، و{id, remove:true} لحذف مشروع.
export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const b = await request.json().catch(() => ({}));
  const slug = /^[a-z0-9_-]{2,30}$/;
  const planOk = () => /^[a-z0-9_-]{1,30}$/.test(String(b.plan)) && Number(b.price_egp) > 0 && Number(b.price_egp) <= 1e6 && Number.isInteger(Number(b.days)) && b.days >= 1 && b.days <= 3650;

  if (b.action === 'plan') {
    if (!slug.test(String(b.site_id)) || !planOk() || !await dbGet(env, 'sites/' + b.site_id)) return json({ error: 'bad_request' }, 400);
    await dbSet(env, 'plans/' + b.site_id + '__' + b.plan, { site_id: b.site_id, plan: b.plan, price_cents: Math.round(Number(b.price_egp) * 100), days: Number(b.days) });
    return json({ ok: true });
  }
  const id = String(b.id ?? '');
  if (!slug.test(id)) return json({ error: 'bad_id' }, 400);
  if (b.remove === true) { await dbDelete(env, 'sites/' + id); return json({ ok: true }); }
  let cb; try { cb = new URL(String(b.callback_url)); } catch (e) { return json({ error: 'bad_callback_url' }, 400); }
  if (cb.protocol !== 'https:' || !planOk()) return json({ error: 'bad_request' }, 400);
  if (await dbGet(env, 'sites/' + id)) return json({ error: 'exists' }, 409);
  const api_key = hex(24), callback_secret = hex(24);
  await dbSet(env, 'sites/' + id, { name: String(b.name ?? id).slice(0, 60), api_key_hash: await sha256(api_key), callback_url: cb.href, callback_secret });
  await dbSet(env, 'plans/' + id + '__' + b.plan, { site_id: id, plan: b.plan, price_cents: Math.round(Number(b.price_egp) * 100), days: Number(b.days) });
  return json({ ok: true, api_key, callback_secret });
}

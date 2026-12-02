import { json, sha256 } from '../../../src/lib.js';
import { adminAuth } from '../../../src/session.js';
import { dbGet, dbSet, dbDelete, dbQuery, dbUpdate } from '../../../src/firebase.js';

const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const slug = /^[a-z0-9_-]{2,30}$/;

// إدارة المشاريع من اللوحة. action: (فاضي)=إنشاء | plan | plan_remove | rotate | callback | وكمان remove:true للحذف
export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const b = await request.json().catch(() => ({}));
  const planOk = () => /^[a-z0-9_-]{1,30}$/.test(String(b.plan)) && Number(b.price_egp) > 0 && Number(b.price_egp) <= 1e6 && Number.isInteger(Number(b.days)) && b.days >= 1 && b.days <= 3650;
  const httpsUrl = u => { try { const x = new URL(String(u)); return x.protocol === 'https:' ? x.href : null; } catch (e) { return null; } };
  const sid = String(b.site_id ?? b.id ?? '');

  if (b.action === 'plan') {
    if (!slug.test(sid) || !planOk() || !await dbGet(env, 'sites/' + sid)) return json({ error: 'bad_request' }, 400);
    await dbSet(env, `plans/${sid}__${b.plan}`, { site_id: sid, plan: b.plan, price_cents: Math.round(Number(b.price_egp) * 100), days: Number(b.days) });
    return json({ ok: true });
  }
  if (b.action === 'plan_remove') { if (!slug.test(sid)) return json({ error: 'bad_request' }, 400); await dbDelete(env, `plans/${sid}__${b.plan}`); return json({ ok: true }); }
  if (b.action === 'rotate') {   // مفتاح API وسر callback جداد (القديم بيتوقف)
    if (!slug.test(sid) || !await dbGet(env, 'sites/' + sid)) return json({ error: 'bad_request' }, 400);
    const api_key = hex(24), callback_secret = hex(24);
    await dbUpdate(env, 'sites/' + sid, { api_key_hash: await sha256(api_key), callback_secret }, null);
    return json({ ok: true, api_key, callback_secret });
  }
  if (b.action === 'callback') {
    const u = httpsUrl(b.callback_url);
    if (!slug.test(sid) || !u || !await dbGet(env, 'sites/' + sid)) return json({ error: 'bad_request' }, 400);
    await dbUpdate(env, 'sites/' + sid, { callback_url: u }, null);
    return json({ ok: true });
  }
  if (!slug.test(sid)) return json({ error: 'bad_id' }, 400);
  if (b.remove === true) {      // حذف المشروع مع محافظه وباقاته
    for (const col of ['providers', 'plans']) for (const d of await dbQuery(env, col, [{ field: 'site_id', value: sid }], 200)) await dbDelete(env, `${col}/${d.id}`);
    await dbDelete(env, 'sites/' + sid);
    return json({ ok: true });
  }
  const cb = httpsUrl(b.callback_url);
  if (!cb || !planOk()) return json({ error: 'bad_request' }, 400);
  if (await dbGet(env, 'sites/' + sid)) return json({ error: 'exists' }, 409);
  const api_key = hex(24), callback_secret = hex(24);
  await dbSet(env, 'sites/' + sid, { name: String(b.name ?? sid).slice(0, 60), api_key_hash: await sha256(api_key), callback_url: cb, callback_secret });
  await dbSet(env, `plans/${sid}__${b.plan}`, { site_id: sid, plan: b.plan, price_cents: Math.round(Number(b.price_egp) * 100), days: Number(b.days) });
  return json({ ok: true, api_key, callback_secret });
}

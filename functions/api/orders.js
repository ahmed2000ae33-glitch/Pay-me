import { json, authSite, sha256 } from '../../src/lib.js';
import { dbGet, dbCreate, dbDelete, dbQuery, logEvent } from '../../src/firebase.js';
import { expireOrder } from '../../src/store.js';
import { getConfig } from '../../src/config.js';

export async function onRequestPost({ request, env, waitUntil = () => {} }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const { customer_ref, plan, return_url } = await request.json().catch(() => ({}));
  const idem = request.headers.get('idempotency-key') || null;
  const origin = new URL(request.url).origin;
  if (!customer_ref || !plan || String(customer_ref).length > 100) return json({ error: 'bad_request' }, 400);

  // رابط العودة: https ونفس دومين موقعك المسجّل (callback_url) عشان مفيش Open Redirect
  if (return_url) {
    let ok = false;
    try { const r = new URL(return_url), c = new URL(site.callback_url); ok = r.protocol === 'https:' && r.origin === c.origin; } catch (e) {}
    if (!ok) return json({ error: 'bad_return_url' }, 400);
  }
  const cfg = await getConfig(env, site.id);
  const view = o => json({ order_id: o.id, amount: (o.amount_cents / 100).toFixed(2), wallet: cfg.wallet, methods: cfg.methods, expires_at: o.expires_at, checkout_url: `${origin}/pay.html?id=${o.id}` });

  const idemId = idem ? site.id + '__' + await sha256(idem) : null;
  if (idemId) {
    const ex = await dbGet(env, 'idem/' + idemId);
    const o = ex && await dbGet(env, 'orders/' + ex.order_id);
    if (o) return view(o);
  }
  const p = await dbGet(env, 'plans/' + site.id + '__' + plan);
  if (!p) return json({ error: 'unknown_plan' }, 400);

  if (!cfg.methods.length) return json({ error: 'no_wallet_for_project' }, 409);
  const now = Date.now();
  let active = 0;
  for (const o of await dbQuery(env, 'orders', [{ field: 'site_id', value: site.id }, { field: 'status', value: 'pending' }], 100)) {
    if (o.expires_at < now) { await expireOrder(env, o); continue; }
    active++;
    if (o.customer_ref === customer_ref && o.plan === plan) return view(o); // نفس العميل والباقة: نرجّع نفس الطلب
  }
  if (active >= 80) return json({ error: 'too_many_pending' }, 429);

  // مبلغ مميز: قفل ذري لكل مبلغ (بيمنع طلبين بنفس المبلغ حتى لو اتعملوا في نفس اللحظة)
  const id = crypto.randomUUID(), expires_at = now + 30 * 60 * 1000;
  const offs = Array.from({ length: 99 }, (_, i) => i + 1);
  for (let i = offs.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [offs[i], offs[j]] = [offs[j], offs[i]]; }
  let amount_cents = null;
  for (const c of offs.slice(0, 25)) {
    const amt = p.price_cents + c;
    let lock = await dbCreate(env, 'amount_locks', String(amt), { order_id: id, expires_at });
    if (!lock) {
      const old = await dbGet(env, 'amount_locks/' + amt);
      if (old && old.expires_at < now) { await dbDelete(env, 'amount_locks/' + amt); lock = await dbCreate(env, 'amount_locks', String(amt), { order_id: id, expires_at }); }
    }
    if (lock) { amount_cents = amt; break; }
  }
  if (amount_cents === null) return json({ error: 'busy_try_later' }, 503);

  const order = { site_id: site.id, customer_ref, plan, amount_cents, status: 'pending', created_at: now, expires_at, return_url: return_url || '', txn_id: '', activated: false };
  await dbCreate(env, 'orders', id, order);
  if (idemId) await dbCreate(env, 'idem', idemId, { order_id: id });
  waitUntil(logEvent(env, 'order_created', { site_id: site.id, order_id: id, amount_cents }));
  return view({ id, ...order });
}

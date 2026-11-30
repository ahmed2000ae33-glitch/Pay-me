import { json, authSite } from '../../src/lib.js';
import { mirrorOrder, logEvent } from '../../src/firebase.js';

export async function onRequestPost({ request, env, waitUntil = () => {} }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const { customer_ref, plan, return_url } = await request.json().catch(() => ({}));
  const idem = request.headers.get('idempotency-key') || null;
  const origin = new URL(request.url).origin;
  if (!customer_ref || !plan || String(customer_ref).length > 100) return json({ error: 'bad_request' }, 400);

  // رابط العودة لازم يكون https ونفس دومين موقعك المسجّل (callback_url) عشان مفيش Open Redirect
  if (return_url) {
    let ok = false;
    try { const r = new URL(return_url), c = new URL(site.callback_url); ok = r.protocol === 'https:' && r.origin === c.origin; } catch (e) {}
    if (!ok) return json({ error: 'bad_return_url' }, 400);
  }
  const view = o => json({ order_id: o.id, amount: (o.amount_cents / 100).toFixed(2), wallet: env.WALLET_NUMBER, expires_at: o.expires_at, checkout_url: `${origin}/pay.html?id=${o.id}` });

  if (idem) {
    const ex = await env.DB.prepare('SELECT * FROM orders WHERE site_id=? AND idem_key=?').bind(site.id, idem).first();
    if (ex) return view(ex);
  }
  const p = await env.DB.prepare('SELECT * FROM plans WHERE site_id=? AND plan=?').bind(site.id, plan).first();
  if (!p) return json({ error: 'unknown_plan' }, 400);

  const now = Date.now();
  await env.DB.prepare("UPDATE orders SET status='expired' WHERE status='pending' AND expires_at<?").bind(now).run();

  // نفس العميل والباقة وعنده طلب معلّق: نرجّع نفسه (يمنع استنزاف المبالغ المميزة)
  const dup = await env.DB.prepare("SELECT * FROM orders WHERE site_id=? AND customer_ref=? AND plan=? AND status='pending' AND expires_at>=?").bind(site.id, customer_ref, plan, now).first();
  if (dup) return view(dup);
  const cnt = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE site_id=? AND status='pending'").bind(site.id).first();
  if (cnt.n >= 80) return json({ error: 'too_many_pending' }, 429);

  const used = new Set((await env.DB.prepare("SELECT amount_cents FROM orders WHERE status='pending'").all()).results.map(r => r.amount_cents));
  const free = [];
  for (let c = 1; c <= 99; c++) if (!used.has(p.price_cents + c)) free.push(c);
  if (!free.length) return json({ error: 'busy_try_later' }, 503);
  const amount_cents = p.price_cents + free[crypto.getRandomValues(new Uint32Array(1))[0] % free.length];

  const id = crypto.randomUUID();
  const expires_at = now + 30 * 60 * 1000;
  await env.DB.prepare('INSERT INTO orders(id,site_id,customer_ref,plan,amount_cents,created_at,expires_at,return_url,idem_key) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(id, site.id, customer_ref, plan, amount_cents, now, expires_at, return_url || null, idem).run();
  const row = { id, site_id: site.id, customer_ref, plan, amount_cents, status: 'pending', created_at: now, expires_at };
  waitUntil(Promise.all([mirrorOrder(env, row), logEvent(env, 'order_created', { site_id: site.id, order_id: id, amount_cents })]));
  return view(row);
}

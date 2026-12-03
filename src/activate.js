import { hmac, sha256 } from './lib.js';
import { dbGet, dbSet, dbCreate, dbUpdate, logEvent } from './firebase.js';

// إشعار الموقع المربوط إن الفلوس وصلت (موقّع HMAC). بيتحفظ نجاحه/فشله وتقدر تعيده من اللوحة.
export async function notifySite(env, order) {
  const site = await dbGet(env, 'sites/' + order.site_id);
  if (!site?.callback_url) return null;
  const sub = await dbGet(env, 'subscriptions/' + order.site_id + '__' + await sha256(order.customer_ref));
  const plan = await dbGet(env, 'plans/' + order.site_id + '__' + order.plan);
  const body = JSON.stringify({
    event: 'payment.confirmed', order_id: order.id, customer_ref: order.customer_ref, plan: order.plan,
    amount: (order.amount_cents / 100).toFixed(2), currency: 'EGP', payer: order.payer || null, provider: order.provider || null,
    txn_id: order.txn_id || null, paid_at: order.paid_at || null, ends_at: sub?.ends_at || null,
    plan_label: plan?.label || order.plan, plan_days: plan?.days || 0, plan_requests: plan?.requests || 0, credits: sub?.credits || 0, ts: Date.now(),
  });
  let ok = false;
  try {
    const r = await fetch(site.callback_url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': await hmac(site.callback_secret, body) }, body, signal: AbortSignal.timeout(5000) });
    ok = r.ok;
  } catch (e) {}
  await dbUpdate(env, 'orders/' + order.id, { callback_ok: ok }, null);
  return ok;
}

// إجمالي الداخل لكل مشروع (للوحة)
export async function bumpStats(env, site_id, cents, now) {
  const month = new Date(now).toISOString().slice(0, 7);
  for (let i = 0; i < 3; i++) {
    const s = await dbGet(env, 'stats/' + site_id);
    if (!s) { if (await dbCreate(env, 'stats', site_id, { total_cents: cents, count: 1, month, month_cents: cents, last_paid_at: now })) return; continue; }
    if (await dbUpdate(env, 'stats/' + site_id, { total_cents: s.total_cents + cents, count: s.count + 1, month, month_cents: (s.month === month ? s.month_cents : 0) + cents, last_paid_at: now }, s._t)) return;
  }
}

// تفعيل الاشتراك + إشعار الموقع. آمن للإعادة: لو انقطع في النص، إعادة الإشعار بتكمله.
export async function activate({ env, waitUntil, order, now, txn_id }) {
  const plan = await dbGet(env, 'plans/' + order.site_id + '__' + order.plan);
  const subId = order.site_id + '__' + await sha256(order.customer_ref);
  const sub = await dbGet(env, 'subscriptions/' + subId);
  const days = plan.days || 0, reqs = plan.requests || 0;
  let ends_at = sub?.ends_at || 0;
  if (days > 0) ends_at = Math.max(now, ends_at) + days * 86400000;   // باقة بمدة: نمدّد الاشتراك
  const credits = (sub?.credits || 0) + reqs;                        // باقة بعدد طلبات: نزوّد الرصيد
  const credits_until = reqs > 0 && days > 0 ? ends_at : (sub?.credits_until || 0); // رصيد بمدة بينتهي مع الاشتراك
  await dbSet(env, 'subscriptions/' + subId, { site_id: order.site_id, customer_ref: order.customer_ref, plan: order.plan, ends_at, credits, credits_until });
  await dbUpdate(env, 'orders/' + order.id, { activated: true }, null);
  await bumpStats(env, order.site_id, order.amount_cents, order.paid_at || now);
  const ok = await notifySite(env, { ...order, txn_id: order.txn_id || txn_id });
  waitUntil(Promise.all([
    logEvent(env, 'paid', { site_id: order.site_id, order_id: order.id, amount_cents: order.amount_cents, txn: txn_id, payer: order.payer || '' }),
    ok === false ? logEvent(env, 'callback_failed', { site_id: order.site_id, order_id: order.id }) : null,
  ]));
  return ends_at;
}

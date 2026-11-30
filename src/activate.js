import { hmac, sha256 } from './lib.js';
import { dbGet, dbSet, dbUpdate, logEvent } from './firebase.js';

// تفعيل الاشتراك + إشعار الموقع الموقّع. آمن للإعادة: لو انقطع في النص، إعادة الإشعار بتكمله.
export async function activate({ env, waitUntil, order, now, txn_id }) {
  const plan = await dbGet(env, 'plans/' + order.site_id + '__' + order.plan);
  const subId = order.site_id + '__' + await sha256(order.customer_ref);
  const sub = await dbGet(env, 'subscriptions/' + subId);
  const ends_at = Math.max(now, sub?.ends_at || 0) + plan.days * 86400000;
  await dbSet(env, 'subscriptions/' + subId, { site_id: order.site_id, customer_ref: order.customer_ref, plan: order.plan, ends_at });
  const site = await dbGet(env, 'sites/' + order.site_id);
  if (site?.callback_url) {
    const cb = JSON.stringify({ event: 'subscription.activated', order_id: order.id, customer_ref: order.customer_ref, plan: order.plan, ends_at, ts: now });
    const sig = await hmac(site.callback_secret, cb);
    waitUntil(fetch(site.callback_url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': sig }, body: cb }).catch(() => {}));
  }
  await dbUpdate(env, 'orders/' + order.id, { activated: true }, null);
  waitUntil(logEvent(env, 'paid', { site_id: order.site_id, order_id: order.id, amount_cents: order.amount_cents, txn: txn_id }));
  return ends_at;
}

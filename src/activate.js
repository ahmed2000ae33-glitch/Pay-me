import { hmac } from './lib.js';
import { mirrorOrder, logEvent } from './firebase.js';

// تفعيل الاشتراك + إشعار الموقع الموقّع + تحديث اللوحة. بتستخدمه قناة الدفع التلقائي والتأكيد اليدوي.
export async function activate({ env, waitUntil, order, now, txn_id }) {
  const plan = await env.DB.prepare('SELECT days FROM plans WHERE site_id=? AND plan=?').bind(order.site_id, order.plan).first();
  const sub = await env.DB.prepare('SELECT ends_at FROM subscriptions WHERE site_id=? AND customer_ref=?').bind(order.site_id, order.customer_ref).first();
  const ends_at = Math.max(now, sub?.ends_at || 0) + plan.days * 86400000;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO subscriptions(site_id,customer_ref,plan,ends_at) VALUES(?,?,?,?) ON CONFLICT(site_id,customer_ref) DO UPDATE SET plan=excluded.plan, ends_at=excluded.ends_at').bind(order.site_id, order.customer_ref, order.plan, ends_at),
    env.DB.prepare('UPDATE payments SET order_id=? WHERE txn_id=?').bind(order.id, txn_id),
  ]);
  const site = await env.DB.prepare('SELECT * FROM sites WHERE id=?').bind(order.site_id).first();
  if (site?.callback_url) {
    const cb = JSON.stringify({ event: 'subscription.activated', order_id: order.id, customer_ref: order.customer_ref, plan: order.plan, ends_at, ts: now });
    const sig = await hmac(site.callback_secret, cb);
    waitUntil(fetch(site.callback_url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': sig }, body: cb }).catch(() => {}));
  }
  waitUntil(Promise.all([mirrorOrder(env, { ...order, status: 'paid', paid_at: now }), logEvent(env, 'paid', { site_id: order.site_id, order_id: order.id, amount_cents: order.amount_cents, txn: txn_id })]));
  return ends_at;
}

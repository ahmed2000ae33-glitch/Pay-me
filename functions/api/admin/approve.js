import { json } from '../../../src/lib.js';
import { adminAuth } from '../../../src/session.js';
import { activate } from '../../../src/activate.js';
import { dbGet, dbCreate, dbUpdate, logEvent } from '../../../src/firebase.js';
import { releaseLock } from '../../../src/store.js';

// تأكيد يدوي (للدفع اللي مبيبعتش إيميل): أنت بس، بـ Firebase ID token.
export async function onRequestPost({ request, env, waitUntil = () => {} }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const { order_id } = await request.json().catch(() => ({}));
  const o = order_id && /^[0-9a-f-]{36}$/.test(order_id) ? await dbGet(env, 'orders/' + order_id) : null;
  if (!o) return json({ error: 'not_found' }, 404);
  const now = Date.now();
  if (o.status === 'paid') {
    if (!o.activated) await activate({ env, waitUntil, order: o, now, txn_id: o.txn_id });
    return json({ ok: true, already: true });
  }
  if (o.status === 'expired' ? now - o.expires_at > 86400000 : o.status !== 'pending') return json({ error: 'not_approvable' }, 400);
  const txn = 'manual-' + o.id;
  if (!await dbCreate(env, 'payments', txn, { amount_cents: o.amount_cents, sender: 'manual', received_at: now, order_id: o.id })) return json({ ok: true, already: true });
  if (!await dbUpdate(env, 'orders/' + o.id, { status: 'paid', paid_at: now, txn_id: txn, payer: '', provider: 'تأكيد يدوي' }, o._t)) return json({ error: 'conflict' }, 409);
  await releaseLock(env, o);
  await activate({ env, waitUntil, order: { ...o, status: 'paid', paid_at: now, txn_id: txn, provider: 'تأكيد يدوي' }, now, txn_id: txn });
  waitUntil(logEvent(env, 'manual_approved', { site_id: o.site_id, order_id: o.id }));
  return json({ ok: true });
}

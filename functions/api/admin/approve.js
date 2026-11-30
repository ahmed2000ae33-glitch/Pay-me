import { json } from '../../../src/lib.js';
import { adminAuth } from '../../../src/adminauth.js';
import { activate } from '../../../src/activate.js';
import { logEvent } from '../../../src/firebase.js';

// تأكيد يدوي (للدفع اللي مبيبعتش إيميل): أنت بس، بـ Firebase ID token.
export async function onRequestPost({ request, env, waitUntil = () => {} }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const { order_id } = await request.json().catch(() => ({}));
  const o = order_id ? await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(order_id).first() : null;
  if (!o) return json({ error: 'not_found' }, 404);
  if (o.status === 'paid') return json({ ok: true, already: true });
  const now = Date.now();
  if (o.status === 'expired' ? now - o.expires_at > 86400000 : o.status !== 'pending') return json({ error: 'not_approvable' }, 400);
  const txn = 'manual:' + o.id;
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO payments(txn_id,amount_cents,sender,raw,received_at,order_id) VALUES(?,?,?,?,?,?)').bind(txn, o.amount_cents, 'manual', 'approved by owner', now, o.id).run();
  if (!ins.meta.changes) return json({ ok: true, already: true });
  const up = await env.DB.prepare("UPDATE orders SET status='paid',paid_at=?,txn_id=? WHERE id=? AND status IN ('pending','expired')").bind(now, txn, o.id).run();
  if (!up.meta.changes) return json({ error: 'conflict' }, 409);
  await activate({ env, waitUntil, order: o, now, txn_id: txn });
  waitUntil(logEvent(env, 'manual_approved', { site_id: o.site_id, order_id: o.id }));
  return json({ ok: true });
}

import { json, safeEqual, parseSms } from '../../src/lib.js';
import { activate } from '../../src/activate.js';
import { logEvent } from '../../src/firebase.js';

// baseline = الرصيد "المفسَّر" بدفعات متحقق منها. قناة الموبايل (SMS+USSD) أو قناة الإيميل الموقّع (DKIM).
export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.WEBHOOK_SECRET) return json({ error: 'server_misconfigured' }, 500);
  if (!safeEqual(request.headers.get('x-webhook-secret') || '', env.WEBHOOK_SECRET)) return json({ error: 'unauthorized' }, 401);

  const raw = await request.text();
  if (raw.length > 20000) return json({ error: 'too_large' }, 413);
  let body = {}; try { body = JSON.parse(raw) || {}; } catch (e) {}
  const sender = String(body.sender ?? ''), message = String(body.message ?? '');
  const now = Date.now();
  const reject = async reason => {
    await env.DB.prepare('INSERT INTO unmatched(raw,reason,created_at) VALUES(?,?,?)').bind(JSON.stringify({ sender, message }), reason, now).run();
    waitUntil(logEvent(env, 'rejected', { reason, sender: sender.slice(0, 60), snippet: message.slice(0, 160) }));
    return json({ ok: false, reason });
  };

  const list = v => (v || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  const emailOk = body.channel === 'email' && body.dkim === true && list(env.ALLOWED_EMAIL_DOMAINS).includes(String(body.from_domain ?? '').toLowerCase());
  if (!emailOk && !list(env.ALLOWED_SENDERS).includes(sender.toLowerCase())) return reject('sender_not_allowed');

  const p = parseSms(message);
  if (!p) return reject('parse_failed');

  const ussd = body.balance != null && body.balance !== '' && Number.isFinite(Number(body.balance)) ? Math.round(Number(body.balance) * 100) : null;
  const strict = env.REQUIRE_BALANCE !== '0';
  const st = await env.DB.prepare('SELECT baseline_cents FROM wallet_state WHERE id=1').first();

  if (strict && !emailOk) {
    if (!st) return reject('no_baseline');
    let ok = false;
    if (ussd !== null) ok = ussd - st.baseline_cents >= p.amount_cents;
    else if (p.balance_cents !== null) ok = p.balance_cents === st.baseline_cents + p.amount_cents;
    if (!ok) return reject('balance_not_verified');
  }

  const ins = await env.DB.prepare('INSERT OR IGNORE INTO payments(txn_id,amount_cents,sender,raw,received_at) VALUES(?,?,?,?,?)')
    .bind(p.txn_id, p.amount_cents, sender, message, now).run();
  if (!ins.meta.changes) return json({ ok: true, duplicate: true });

  if (st) {
    const cas = await env.DB.prepare('UPDATE wallet_state SET baseline_cents=baseline_cents+?, updated_at=? WHERE id=1 AND baseline_cents=?').bind(p.amount_cents, now, st.baseline_cents).run();
    if (!cas.meta.changes) {
      await env.DB.prepare('DELETE FROM payments WHERE txn_id=?').bind(p.txn_id).run();
      return reject('race_retry');
    }
  }

  const order = await env.DB.prepare("SELECT * FROM orders WHERE status='pending' AND amount_cents=? AND expires_at>=?").bind(p.amount_cents, now).first();
  if (!order) return reject('paid_but_no_matching_order');

  const up = await env.DB.prepare("UPDATE orders SET status='paid',paid_at=?,txn_id=? WHERE id=? AND status='pending'").bind(now, p.txn_id, order.id).run();
  if (!up.meta.changes) return reject('paid_but_order_closed');

  await activate({ env, waitUntil, order, now, txn_id: p.txn_id });
  return json({ ok: true, order_id: order.id });
}

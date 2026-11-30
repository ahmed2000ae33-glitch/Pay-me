import { json, safeEqual } from '../../src/lib.js';

// نبض الرصيد: الموبايل يبعت الرصيد الفعلي (USSD) كل كام دقيقة.
// بيهيّئ الـ baseline أول مرة، وبينزّله لو الرصيد قلّ (سحب/تحويل). مش بيرفعه أبداً.
export async function onRequestPost({ request, env }) {
  if (!env.WEBHOOK_SECRET) return json({ error: 'server_misconfigured' }, 500);
  if (!safeEqual(request.headers.get('x-webhook-secret') || '', env.WEBHOOK_SECRET)) return json({ error: 'unauthorized' }, 401);
  const { balance, reset } = await request.json().catch(() => ({}));
  const c = Math.round(Number(balance) * 100);
  if (!Number.isFinite(c) || c < 0) return json({ error: 'bad_balance' }, 400);
  const now = Date.now();
  const st = await env.DB.prepare('SELECT baseline_cents FROM wallet_state WHERE id=1').first();
  if (!st) await env.DB.prepare('INSERT INTO wallet_state(id,baseline_cents,updated_at) VALUES(1,?,?)').bind(c, now).run();
  else if (reset === true || c < st.baseline_cents) await env.DB.prepare('UPDATE wallet_state SET baseline_cents=?,updated_at=? WHERE id=1').bind(c, now).run();
  return json({ ok: true });
}

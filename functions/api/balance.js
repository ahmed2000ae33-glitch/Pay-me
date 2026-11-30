import { json, safeEqual } from '../../src/lib.js';
import { dbGet, dbCreate, dbUpdate } from '../../src/firebase.js';

// نبض الرصيد (USSD/يدوي): بيهيّئ الـ baseline أول مرة وبينزّله لو الرصيد قلّ. مش بيرفعه أبداً (إلا reset).
export async function onRequestPost({ request, env }) {
  if (!env.WEBHOOK_SECRET) return json({ error: 'server_misconfigured' }, 500);
  if (!safeEqual(request.headers.get('x-webhook-secret') || '', env.WEBHOOK_SECRET)) return json({ error: 'unauthorized' }, 401);
  const { balance, reset } = await request.json().catch(() => ({}));
  const c = Math.round(Number(balance) * 100);
  if (!Number.isFinite(c) || c < 0) return json({ error: 'bad_balance' }, 400);
  const now = Date.now();
  const st = await dbGet(env, 'wallet_state/main');
  if (!st) await dbCreate(env, 'wallet_state', 'main', { baseline_cents: c, updated_at: now });
  else if (reset === true || c < st.baseline_cents) await dbUpdate(env, 'wallet_state/main', { baseline_cents: c, updated_at: now }, st._t);
  return json({ ok: true });
}

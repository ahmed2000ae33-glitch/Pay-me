import { json, safeEqual } from '../../../src/lib.js';
import { dbCreate, customToken } from '../../../src/firebase.js';
import { hashPassword, createSession, cookieHeader, isLocked, recordFail, clearFails } from '../../../src/session.js';

// أول تشغيل بس: إنشاء كلمة السر. محتاج WEBHOOK_SECRET كمفتاح تأسيس عشان محدش غيرك يسبقك.
export async function onRequestPost({ request, env }) {
  if (!env.WEBHOOK_SECRET) return json({ error: 'server_misconfigured' }, 500);
  if (await isLocked(request, env)) return json({ error: 'locked' }, 429);
  const { password, setup_key } = await request.json().catch(() => ({}));
  if (!safeEqual(String(setup_key ?? ''), env.WEBHOOK_SECRET)) { await recordFail(request, env); return json({ error: 'bad_setup_key' }, 401); }
  if (typeof password !== 'string' || password.length < 10 || password.length > 200) return json({ error: 'weak_password' }, 400);
  if (!await dbCreate(env, 'admin', 'auth', { hash: await hashPassword(password), created_at: Date.now() })) return json({ error: 'already_setup' }, 409);
  await clearFails(request, env);
  const tok = await createSession(env);
  return new Response(JSON.stringify({ ok: true, token: await customToken(env) }), { headers: { 'content-type': 'application/json', 'set-cookie': cookieHeader(tok, 7 * 86400) } });
}

import { json } from '../../../src/lib.js';
import { dbGet, customToken } from '../../../src/firebase.js';
import { checkPassword, createSession, cookieHeader, isLocked, recordFail, clearFails } from '../../../src/session.js';

export async function onRequestPost({ request, env }) {
  if (await isLocked(request, env)) return json({ error: 'locked' }, 429);
  const { password } = await request.json().catch(() => ({}));
  const a = await dbGet(env, 'admin/auth');
  if (!a || typeof password !== 'string' || !await checkPassword(password, a.hash)) { await recordFail(request, env); return json({ error: 'bad_credentials' }, 401); }
  await clearFails(request, env);
  const tok = await createSession(env);
  return new Response(JSON.stringify({ ok: true, token: await customToken(env) }), { headers: { 'content-type': 'application/json', 'set-cookie': cookieHeader(tok, 7 * 86400) } });
}

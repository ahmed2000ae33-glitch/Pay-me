import { json } from '../../../src/lib.js';
import { dbGet, dbUpdate } from '../../../src/firebase.js';
import { adminAuth, checkPassword, hashPassword, isLocked, recordFail } from '../../../src/session.js';

export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  if (await isLocked(request, env)) return json({ error: 'locked' }, 429);
  const { old_password, new_password } = await request.json().catch(() => ({}));
  const a = await dbGet(env, 'admin/auth');
  if (!a || typeof old_password !== 'string' || !await checkPassword(old_password, a.hash)) { await recordFail(request, env); return json({ error: 'bad_credentials' }, 401); }
  if (typeof new_password !== 'string' || new_password.length < 10 || new_password.length > 200) return json({ error: 'weak_password' }, 400);
  await dbUpdate(env, 'admin/auth', { hash: await hashPassword(new_password) }, null);
  return json({ ok: true });
}

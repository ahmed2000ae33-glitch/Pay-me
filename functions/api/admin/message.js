import { json } from '../../../src/lib.js';
import { adminAuth } from '../../../src/adminauth.js';
import { dbGet, dbCreate } from '../../../src/firebase.js';

export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const { site_id, text } = await request.json().catch(() => ({}));
  const t = String(text ?? '').trim().slice(0, 500);
  const site = site_id ? await dbGet(env, 'sites/' + String(site_id)) : null;
  if (!site || !t) return json({ error: 'bad_request' }, 400);
  await dbCreate(env, 'messages', null, { site_id: site.id, text: t, created_at: Date.now(), read: false });
  return json({ ok: true });
}

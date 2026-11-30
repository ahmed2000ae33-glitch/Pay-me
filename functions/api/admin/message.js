import { json } from '../../../src/lib.js';
import { adminAuth } from '../../../src/adminauth.js';

export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const { site_id, text } = await request.json().catch(() => ({}));
  const t = String(text ?? '').trim().slice(0, 500);
  const site = site_id ? await env.DB.prepare('SELECT id FROM sites WHERE id=?').bind(site_id).first() : null;
  if (!site || !t) return json({ error: 'bad_request' }, 400);
  await env.DB.prepare('INSERT INTO messages(site_id,text,created_at) VALUES(?,?,?)').bind(site.id, t, Date.now()).run();
  return json({ ok: true });
}

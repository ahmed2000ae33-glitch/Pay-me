import { json, authSite } from '../../src/lib.js';

// المشروع نفسه بيسحب رسائله (بمفتاحه) ويعرضها جوه الموقع.
export async function onRequestGet({ request, env }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const rows = (await env.DB.prepare('SELECT id,text,created_at FROM messages WHERE site_id=? AND read_at IS NULL ORDER BY id LIMIT 50').bind(site.id).all()).results;
  if (rows.length) await env.DB.prepare('UPDATE messages SET read_at=? WHERE site_id=? AND read_at IS NULL AND id<=?').bind(Date.now(), site.id, rows[rows.length - 1].id).run();
  return json({ messages: rows });
}

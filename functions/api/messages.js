import { json, authSite } from '../../src/lib.js';
import { dbQuery, dbUpdate } from '../../src/firebase.js';

// المشروع نفسه بيسحب رسائله (بمفتاحه) ويعرضها جوه موقعه.
export async function onRequestGet({ request, env }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const rows = (await dbQuery(env, 'messages', [{ field: 'site_id', value: site.id }, { field: 'read', value: false }], 50)).sort((a, b) => a.created_at - b.created_at);
  for (const r of rows) await dbUpdate(env, 'messages/' + r.id, { read: true }, r._t);
  return json({ messages: rows.map(r => ({ id: r.id, text: r.text, created_at: r.created_at })) });
}

import { json, authSite } from '../../src/lib.js';

export async function onRequestGet({ request, env }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const id = new URL(request.url).searchParams.get('id');
  const o = await env.DB.prepare('SELECT status,plan,customer_ref FROM orders WHERE id=? AND site_id=?').bind(id, site.id).first();
  if (!o) return json({ error: 'not_found' }, 404);
  const s = await env.DB.prepare('SELECT ends_at FROM subscriptions WHERE site_id=? AND customer_ref=?').bind(site.id, o.customer_ref).first();
  return json({ status: o.status, plan: o.plan, ends_at: s?.ends_at ?? null });
}

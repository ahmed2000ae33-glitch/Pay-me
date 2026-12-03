import { json, authSite, sha256 } from '../../src/lib.js';
import { dbGet } from '../../src/firebase.js';

export async function onRequestGet({ request, env }) {
  const site = await authSite(request, env);
  if (!site) return json({ error: 'unauthorized' }, 401);
  const o = await dbGet(env, 'orders/' + (new URL(request.url).searchParams.get('id') || 'x'));
  if (!o || o.site_id !== site.id) return json({ error: 'not_found' }, 404);
  const s = await dbGet(env, 'subscriptions/' + site.id + '__' + await sha256(o.customer_ref));
  return json({ status: o.status, plan: o.plan, ends_at: s?.ends_at || null, credits: s?.credits || 0, credits_until: s?.credits_until || null });
}

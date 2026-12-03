import { json } from '../../src/lib.js';
import { dbGet } from '../../src/firebase.js';
import { getConfig } from '../../src/config.js';

// عام (بدون مفتاح): صفحة الدفع بتقراه. معرّف الطلب UUID مش قابل للتخمين ومفيش بيانات حساسة بترجع.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  const o = /^[0-9a-f-]{36}$/.test(id) ? await dbGet(env, 'orders/' + id) : null;
  if (!o) return json({ error: 'not_found' }, 404);
  const cfg = await getConfig(env, o.site_id);
  const site = await dbGet(env, 'sites/' + o.site_id);
  const status = o.status === 'pending' && o.expires_at < Date.now() ? 'expired' : o.status;
  return json({ status, project: site?.name || '', plan: o.plan, amount: (o.amount_cents / 100).toFixed(2), wallet: cfg.wallet, methods: cfg.methods, expires_at: o.expires_at, return_url: status === 'paid' ? (o.return_url || null) : null });
}

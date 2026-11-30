import { json } from '../../src/lib.js';

// عام (بدون مفتاح): صفحة الدفع بتقراه. معرّف الطلب UUID مش قابل للتخمين، ومفيش بيانات حساسة بترجع.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  const o = await env.DB.prepare('SELECT status,plan,amount_cents,expires_at,return_url FROM orders WHERE id=?').bind(id).first();
  if (!o) return json({ error: 'not_found' }, 404);
  const status = o.status === 'pending' && o.expires_at < Date.now() ? 'expired' : o.status;
  return json({ status, plan: o.plan, amount: (o.amount_cents / 100).toFixed(2), wallet: env.WALLET_NUMBER, expires_at: o.expires_at, return_url: status === 'paid' ? o.return_url : null });
}

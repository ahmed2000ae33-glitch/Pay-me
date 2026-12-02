import { json } from '../../../src/lib.js';
import { adminAuth } from '../../../src/session.js';
import { dbGet } from '../../../src/firebase.js';
import { notifySite } from '../../../src/activate.js';

// إعادة إرسال إشعار "الفلوس وصلت" للموقع (لو الموقع كان واقع وقت الدفع)
export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const { order_id } = await request.json().catch(() => ({}));
  const o = order_id && /^[0-9a-f-]{36}$/.test(order_id) ? await dbGet(env, 'orders/' + order_id) : null;
  if (!o || o.status !== 'paid') return json({ error: 'not_found' }, 404);
  const ok = await notifySite(env, o);
  return json({ ok: ok === true, delivered: ok });
}

import { json } from '../../../src/lib.js';
import { adminAuth } from '../../../src/adminauth.js';
import { dbSet, dbDelete } from '../../../src/firebase.js';
import { list } from '../../../src/config.js';

// إضافة/تعديل/حذف طريقة دفع (محفظة أو بنك): رقم الاستلام + دومينات إيميلات الشركة + أسماء مرسلي الـ SMS
export async function onRequestPost({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  const b = await request.json().catch(() => ({}));
  const id = String(b.id ?? '');
  if (!/^[a-z0-9_-]{2,30}$/.test(id)) return json({ error: 'bad_id' }, 400);
  if (b.remove === true) { await dbDelete(env, 'providers/' + id); return json({ ok: true }); }
  const domains = list(b.email_domains);
  if (!domains.every(d => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d))) return json({ error: 'bad_domain' }, 400);
  const wallet = String(b.wallet_number ?? '').trim();
  if (wallet && !/^[\w@.+\- ]{3,60}$/.test(wallet)) return json({ error: 'bad_wallet' }, 400);
  await dbSet(env, 'providers/' + id, { name: String(b.name ?? id).slice(0, 40), wallet_number: wallet, email_domains: domains.join(','), senders: list(b.senders).join(','), active: b.active !== false });
  return json({ ok: true });
}

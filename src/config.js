import { dbQuery } from './firebase.js';

const list = v => String(v || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
export { list };

// الإعدادات بتتقرا من لوحة التحكم (collection providers). متغيرات Cloudflare القديمة لسه شغالة كاحتياطي.
export async function getConfig(env) {
  const ps = await dbQuery(env, 'providers', [{ field: 'active', value: true }], 30);
  const domains = new Set(list(env.ALLOWED_EMAIL_DOMAINS)), senders = new Set(list(env.ALLOWED_SENDERS));
  const methods = [];
  for (const p of ps) {
    list(p.email_domains).forEach(d => domains.add(d));
    list(p.senders).forEach(s => senders.add(s));
    if (p.wallet_number) methods.push({ name: p.name || '', wallet: p.wallet_number });
  }
  if (!methods.length && env.WALLET_NUMBER) methods.push({ name: '', wallet: env.WALLET_NUMBER });
  return { domains: [...domains], senders: [...senders], methods, wallet: methods[0]?.wallet || '' };
}

import { dbQuery } from './firebase.js';

const list = v => String(v || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
export { list };

// طرق الدفع بتتقرا من لوحة التحكم (providers) وكل طريقة تابعة لمشروع. متغيرات Cloudflare القديمة احتياطي بس.
export async function getConfig(env, siteId) {
  const ps = await dbQuery(env, 'providers', [{ field: 'active', value: true }], 100);
  const domains = new Set(list(env.ALLOWED_EMAIL_DOMAINS)), senders = new Set(list(env.ALLOWED_SENDERS));
  const providers = ps.map(p => ({ site_id: p.site_id || '', name: p.name || '', wallet: p.wallet_number || '', domains: list(p.email_domains), senders: list(p.senders) }));
  providers.forEach(p => { p.domains.forEach(d => domains.add(d)); p.senders.forEach(x => senders.add(x)); });
  const methods = providers.filter(p => p.wallet && (!siteId || p.site_id === siteId)).map(p => ({ name: p.name, wallet: p.wallet }));
  if (!methods.length && !providers.length && env.WALLET_NUMBER) methods.push({ name: '', wallet: env.WALLET_NUMBER });
  return { domains: [...domains], senders: [...senders], providers, methods, wallet: methods[0]?.wallet || '' };
}

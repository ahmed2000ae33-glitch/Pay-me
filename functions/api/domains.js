import { json, safeEqual } from '../../src/lib.js';
import { getConfig } from '../../src/config.js';

// Apps Script بيسحب منه دومينات الشركات المسموحة (من لوحة التحكم) بدل ما تتكتب في الكود
export async function onRequestGet({ request, env }) {
  if (!env.WEBHOOK_SECRET) return json({ error: 'server_misconfigured' }, 500);
  if (!safeEqual(request.headers.get('x-webhook-secret') || '', env.WEBHOOK_SECRET)) return json({ error: 'unauthorized' }, 401);
  return json({ domains: (await getConfig(env)).domains });
}

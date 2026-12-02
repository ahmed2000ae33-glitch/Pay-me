import { dbQuery } from './firebase.js';
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
export async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

export async function authSite(request, env) {
  const key = request.headers.get('x-api-key') || '';
  if (!key) return null;
  const r = await dbQuery(env, 'sites', [{ field: 'api_key_hash', value: await sha256(key) }], 1);
  return r[0] || null;
}

const toLatin = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/٬/g, ',');

// عدّل الـ regex حسب شكل رسالة محفظتك الفعلية
export function parseSms(raw) {
  const t = toLatin(String(raw));
  if (!/(استلام|استلمت|استلم|تم اضافة|تم إضافة|received|credited|حول لك|حولك)/i.test(t)) return null;
  const a = t.match(/((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*(?:EGP|LE|جنيه|ج\.?م)/i)
    || t.match(/(?:EGP|LE|جنيه)\s*(\d+(?:\.\d{1,2})?)/i);
  const id = t.match(/(?:رقم (?:العملية|المعاملة|المرجع)|transaction id|trx id|reference(?: no)?|ref|id)\s*[:#]?\s*([A-Za-z0-9]{6,})/i);
  const noBal = t.replace(/(?:رصيدك(?: الحالي)?|الرصيد(?: الحالي)?|balance)\D{0,20}(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?:\s*(?:EGP|LE|جنيه|ج\.?م))?/gi, ' ');
  const amts = new Set([...noBal.matchAll(/((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*(?:EGP|LE|جنيه|ج\.?م)/gi)].map(m => Math.round(parseFloat(m[1].replace(/,/g, '')) * 100)));
  if (amts.size > 1) return null; // أكتر من مبلغ = غموض/احتمال تلاعب بنص حر، يروح للمراجعة
  if (!a || !id) return null;
  const b = t.match(/(?:رصيدك(?: الحالي)?|الرصيد(?: الحالي)?|balance)\D{0,20}((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/i);
  const pm = t.match(/(?:من|from)\s*[:\-]?\s*(\+?\d[\d ]{7,16}\d)/i)
    || t.match(/(?:من|from)\s*[:\-]?\s*([^\d\n.,:;]{2,30}?)(?=\s+(?:رقم|بتاريخ|مبلغ|عبر|on|ref|via|transaction|trx|id|رصيد|balance)|[.,\n]|$)/i);
  return {
    payer: pm ? pm[1].replace(/\s+/g, ' ').trim().slice(0, 40) : null,
    amount_cents: Math.round(parseFloat(a[1].replace(/,/g, '')) * 100),
    txn_id: id[1],
    balance_cents: b ? Math.round(parseFloat(b[1].replace(/,/g, '')) * 100) : null,
  };
}

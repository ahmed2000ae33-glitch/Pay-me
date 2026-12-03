// تسجيل موقع وباقة في Firestore. تشغيله من جهازك مرة لكل موقع:
//   FIREBASE_SA="$(cat service-account.json)" FIREBASE_PROJECT_ID=xxx node seed.mjs site1 "اسم الموقع" https://site1.pages.dev/api/pay-callback monthly 200 30
// (الباقة: الاسم، السعر بالجنيه، عدد الأيام). بيطبع مفتاح الـ API وسر الـ callback مرة واحدة: احفظهم.
import { dbSet } from './src/firebase.js';
import { sha256 } from './src/lib.js';
const [id, name, callback_url, plan, price, days] = process.argv.slice(2);
if (!id || !callback_url || !plan || !price || !days) { console.error('usage: node seed.mjs <site_id> <name> <callback_url> <plan> <price_egp> <days>'); process.exit(1); }
const env = { FIREBASE_SA: process.env.FIREBASE_SA, FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID };
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const apiKey = hex(24), cbSecret = hex(24);
await dbSet(env, 'sites/' + id, { name, api_key_hash: await sha256(apiKey), callback_url, callback_secret: cbSecret });
await dbSet(env, 'plans/' + id + '__' + plan, { site_id: id, plan, label: plan, price_cents: Math.round(Number(price) * 100), days: Number(days), requests: 0 });
console.log('تم. احفظ القيم دي (مش هتظهر تاني):\nAPI_KEY        =', apiKey, '\nCALLBACK_SECRET =', cbSecret);

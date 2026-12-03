import { json } from '../../src/lib.js';

// إعدادات الويب بتاعة Firebase بتتقرا من متغيرات Cloudflare (مش من ملف في GitHub). apiKey بتاع الويب مش سر.
export async function onRequestGet({ env }) {
  const projectId = env.FIREBASE_PROJECT_ID || '';
  const apiKey = env.FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY || '';
  const authDomain = env.FIREBASE_AUTH_DOMAIN || env.VITE_FIREBASE_AUTH_DOMAIN || (projectId ? projectId + '.firebaseapp.com' : '');
  return new Response(JSON.stringify({ apiKey, authDomain, projectId }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

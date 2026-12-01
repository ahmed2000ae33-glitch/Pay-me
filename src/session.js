// دخول اللوحة بكلمة سر واحدة (مخزنة PBKDF2) + جلسة بكوكي HttpOnly + حماية من التخمين.
import { sha256, safeEqual } from './lib.js';
import { dbGet, dbSet, dbDelete } from './firebase.js';

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
export const COOKIE = '__Host-sid';

async function pbkdf2(pw, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(saltHex.match(/../g), h => parseInt(h, 16));
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256));
}
export async function hashPassword(pw) { const salt = rnd(16); return salt + ':' + await pbkdf2(pw, salt); }
export async function checkPassword(pw, stored) { const [salt, h] = String(stored).split(':'); return !!salt && safeEqual(await pbkdf2(pw, salt), h || ''); }

export function getCookie(request, name) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? m[1] : null;
}
export const cookieHeader = (tok, maxAge) => `${COOKIE}=${tok}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
export async function createSession(env) {
  const tok = rnd(32);
  await dbSet(env, 'sessions/' + await sha256(tok), { exp: Date.now() + 7 * 86400000 });
  return tok;
}
export async function destroySession(request, env) {
  const t = getCookie(request, COOKIE);
  if (t && /^[0-9a-f]{64}$/.test(t)) await dbDelete(env, 'sessions/' + await sha256(t));
}
// الجلسة سليمة؟ (كوكي فقط). adminAuth بتزود شرط الهيدر المخصص ضد CSRF.
export async function hasSession(request, env) {
  const t = getCookie(request, COOKIE);
  if (!t || !/^[0-9a-f]{64}$/.test(t)) return false;
  const s = await dbGet(env, 'sessions/' + await sha256(t));
  return !!s && s.exp > Date.now();
}
export async function adminAuth(request, env) {
  if (request.headers.get('x-pay-hub') !== '1') return null;
  return (await hasSession(request, env)) ? { ok: true } : null;
}

// حد المحاولات: 5 غلطات من نفس الـ IP = قفل 15 دقيقة
const ipKey = async request => 'auth_attempts/' + await sha256(request.headers.get('cf-connecting-ip') || 'unknown');
export async function isLocked(request, env) { const d = await dbGet(env, await ipKey(request)); return !!d && d.until > Date.now(); }
export async function recordFail(request, env) {
  const k = await ipKey(request), d = await dbGet(env, k);
  const expired = d && d.until > 0 && d.until <= Date.now(); // القفل خلص: نبدأ العدّ من الأول
  const fails = (expired ? 0 : d?.fails || 0) + 1;
  await dbSet(env, k, fails >= 5 ? { fails: 0, until: Date.now() + 15 * 60000 } : { fails, until: 0 });
}
export async function clearFails(request, env) { await dbDelete(env, await ipKey(request)); }

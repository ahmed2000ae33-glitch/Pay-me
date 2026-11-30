// تحقق من Firebase ID Token داخل الـ Worker: توقيع Google + المشروع + المنتهي + إنك أنت (OWNER_UID) بس.
const enc = new TextEncoder();
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwks = null, jwksAt = 0;

export async function adminAuth(request, env) {
  try {
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const [h, p, s] = token.split('.');
    if (!h || !p || !s || !env.FIREBASE_PROJECT_ID || !env.OWNER_UID) return null;
    const header = JSON.parse(new TextDecoder().decode(unb64u(h)));
    const pl = JSON.parse(new TextDecoder().decode(unb64u(p)));
    if (header.alg !== 'RS256') return null;
    if (!jwks || Date.now() - jwksAt > 3600e3) { jwks = (await (await fetch(JWKS_URL)).json()).keys; jwksAt = Date.now(); }
    const jwk = jwks.find(k => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(s), enc.encode(h + '.' + p))) return null;
    const now = Math.floor(Date.now() / 1000);
    if (pl.aud !== env.FIREBASE_PROJECT_ID || pl.iss !== 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID) return null;
    if (!(pl.exp > now) || pl.iat > now + 60 || pl.sub !== env.OWNER_UID) return null;
    return pl;
  } catch (e) { return null; }
}

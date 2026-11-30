// كتابة على Firestore (خطة Spark المجانية) من الـ Hub عبر REST بحساب خدمة. أي فشل هنا مايوقفش الدفع.
const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let tok = null;

async function token(env) {
  if (tok && tok.exp > Date.now() + 60000) return tok.v;
  const sa = JSON.parse(env.FIREBASE_SA);
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = b64u(enc.encode(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + claim)));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig }) });
  const j = await r.json();
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tok.v;
}

const val = v => v === null || v === undefined ? { nullValue: null }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v) };

export async function fsSet(env, path, data) {
  if (!env.FIREBASE_SA || !env.FIREBASE_PROJECT_ID) return;
  try {
    const fields = {};
    for (const [k, v] of Object.entries(data)) fields[k] = val(v);
    await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`, {
      method: 'PATCH', headers: { authorization: 'Bearer ' + await token(env), 'content-type': 'application/json' }, body: JSON.stringify({ fields }),
    });
  } catch (e) { /* مقصود */ }
}
export const mirrorOrder = (env, o) => fsSet(env, 'orders/' + o.id, { site_id: o.site_id, customer_ref: o.customer_ref, plan: o.plan, amount_cents: o.amount_cents, status: o.status, created_at: o.created_at, expires_at: o.expires_at, paid_at: o.paid_at ?? null });
export const logEvent = (env, type, data) => fsSet(env, 'events/' + Date.now() + '-' + crypto.randomUUID().slice(0, 6), { type, ts: Date.now(), ...data });

// طبقة البيانات: Firestore عبر REST بحساب خدمة (خطة Spark المجانية). الـ Hub بيكتب، واللوحة بتقرا لحظياً.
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
  if (!j.access_token) throw new Error('fs_token_failed');
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tok.v;
}

export const val = v => v === null || v === undefined ? { nullValue: null }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v) };
export const toFields = o => { const f = {}; for (const [k, v] of Object.entries(o)) f[k] = val(v); return f; };
export function fromFields(f) {
  const o = {};
  for (const [k, v] of Object.entries(f || {})) o[k] = 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : null;
  return o;
}

const base = env => {
  if (!env.FIREBASE_SA) throw new Error('firestore_not_configured_missing_FIREBASE_SA');
  if (!env.FIREBASE_PROJECT_ID) throw new Error('firestore_not_configured_missing_FIREBASE_PROJECT_ID');
  return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
};
const seg = p => p.split('/').map(encodeURIComponent).join('/');
async function call(env, method, url, body) {
  const r = await fetch(url, { method, headers: { authorization: 'Bearer ' + await token(env), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { status: r.status, j };
}
const doc = d => ({ ...fromFields(d.fields), id: d.name.split('/').pop(), _t: d.updateTime });

export async function dbGet(env, path) {
  const { status, j } = await call(env, 'GET', `${base(env)}/${seg(path)}`);
  if (status === 404) return null;
  if (status !== 200) throw new Error('fs_get_' + status);
  return doc(j);
}
// إنشاء فقط لو مش موجود (ده اللي بيمنع التكرار بشكل ذري). بيرجّع null لو موجود.
export async function dbCreate(env, col, id, data) {
  const { status, j } = await call(env, 'POST', `${base(env)}/${seg(col)}` + (id ? `?documentId=${encodeURIComponent(id)}` : ''), { fields: toFields(data) });
  if (status === 409) return null;
  if (status !== 200) throw new Error('fs_create_' + status);
  return doc(j);
}
export async function dbSet(env, path, data) {
  const { status, j } = await call(env, 'PATCH', `${base(env)}/${seg(path)}`, { fields: toFields(data) });
  if (status !== 200) throw new Error('fs_set_' + status);
  return doc(j);
}
// تحديث حقول معيّنة. لو updateTime اتبعت: التحديث بينجح بس لو الوثيقة ماتغيرتش (CAS). بيرجّع null عند التعارض.
export async function dbUpdate(env, path, data, updateTime) {
  const q = Object.keys(data).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k));
  q.push(updateTime ? 'currentDocument.updateTime=' + encodeURIComponent(updateTime) : 'currentDocument.exists=true');
  const { status, j } = await call(env, 'PATCH', `${base(env)}/${seg(path)}?${q.join('&')}`, { fields: toFields(data) });
  if (status === 200) return doc(j);
  if (status === 400 || status === 404 || status === 409) return null;
  throw new Error('fs_update_' + status);
}
export async function dbDelete(env, path) {
  const { status } = await call(env, 'DELETE', `${base(env)}/${seg(path)}`);
  if (status !== 200 && status !== 404) throw new Error('fs_delete_' + status);
}
// استعلام بشروط تساوي فقط (مفيش حاجة محتاجة Index مركّب)
export async function dbQuery(env, col, filters, limit = 100) {
  const fl = filters.map(f => ({ fieldFilter: { field: { fieldPath: f.field }, op: 'EQUAL', value: val(f.value) } }));
  const where = fl.length === 1 ? fl[0] : { compositeFilter: { op: 'AND', filters: fl } };
  const { status, j } = await call(env, 'POST', `${base(env)}:runQuery`, { structuredQuery: { from: [{ collectionId: col }], where, limit } });
  if (status !== 200) throw new Error('fs_query_' + status);
  return (j || []).filter(x => x.document).map(x => doc(x.document));
}

// توكن مخصص لدخول اللوحة على Firestore (بعد ما كلمة السر تتأكد). صلاحيته ساعة، وقواعد Firestore بتقبل uid = owner بس.
export async function customToken(env) {
  const sa = JSON.parse(env.FIREBASE_SA);
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = b64u(enc.encode(JSON.stringify({ iss: sa.client_email, sub: sa.client_email, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: now, exp: now + 3600, uid: 'owner' })));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return head + '.' + claim + '.' + b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + claim)));
}

// سجل الأحداث للوحة: best-effort ومايوقفش الدفع
export const fsSet = async (env, path, data) => { try { await dbSet(env, path, data); } catch (e) {} };
export const logEvent = (env, type, data) => fsSet(env, 'events/' + Date.now() + '-' + crypto.randomUUID().slice(0, 6), { type, ts: Date.now(), ...data });

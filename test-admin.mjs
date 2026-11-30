import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { sha256 } from './src/lib.js';
import { adminAuth } from './src/adminauth.js';
import { onRequestPost as approve } from './functions/api/admin/approve.js';
import { onRequestPost as message } from './functions/api/admin/message.js';
import { onRequestGet as messages } from './functions/api/messages.js';
import { fsSet } from './src/firebase.js';

const b64u = b => Buffer.from(b).toString('base64url');
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const realFetch = globalThis.fetch; const fsCalls = [];
globalThis.fetch = async (u, o) => {
  if (String(u).includes('securetoken@system')) return new Response(JSON.stringify({ keys: [jwk] }));
  if (String(u).includes('oauth2.googleapis.com')) return new Response(JSON.stringify({ access_token: 'T', expires_in: 3600 }));
  if (String(u).includes('firestore.googleapis.com')) { fsCalls.push({ u: String(u), b: JSON.parse(o.body) }); return new Response('{}'); }
  return realFetch(u, o);
};
const PID = 'proj', UID = 'owner1';
const mkTok = async (over = {}, key = kp.privateKey) => {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const p = b64u(JSON.stringify({ aud: PID, iss: 'https://securetoken.google.com/' + PID, sub: UID, iat: now, exp: now + 3600, ...over }));
  const s = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p)));
  return h + '.' + p + '.' + s;
};
const req = (t, body) => new Request('http://x/a', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify(body) });

const sql = new DatabaseSync(':memory:');
const mk = q => { const st = sql.prepare(q); let a = []; const o = { bind: (...x) => { a = x; return o; }, first: async () => st.get(...a) ?? null, all: async () => ({ results: st.all(...a) }), run: async () => ({ meta: { changes: Number(st.run(...a).changes) } }) }; return o; };
const DB = { prepare: mk, batch: async l => { for (const s of l) await s.run(); } };
sql.exec(readFileSync('schema.sql', 'utf8'));
sql.prepare("INSERT INTO sites VALUES('s1','t',?,NULL,'cb')").run(await sha256('KEY'));
sql.prepare("INSERT INTO plans VALUES('s1','monthly',20000,30)").run();
sql.prepare("INSERT INTO orders(id,site_id,customer_ref,plan,amount_cents,status,created_at,expires_at) VALUES('o1','s1','u1','monthly',20011,'pending',?,?)").run(Date.now(), Date.now() + 1e6);
const env = { DB, FIREBASE_PROJECT_ID: PID, OWNER_UID: UID };
const other = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign'])).privateKey;

const t = async (name, req_) => console.log(name.padEnd(26), !!(await adminAuth(req_, env)));
await t('1 valid owner token', req(await mkTok(), {}));
await t('2 other user', req(await mkTok({ sub: 'hacker' }), {}));
await t('3 expired', req(await mkTok({ exp: 1 }), {}));
await t('4 wrong project', req(await mkTok({ aud: 'other' }), {}));
await t('5 forged signature', req(await mkTok({}, other), {}));
await t('6 no token', req('', {}));

console.log('7 approve unauth      ', (await approve({ request: req('bad', { order_id: 'o1' }), env })).status);
console.log('8 approve owner       ', JSON.stringify(await (await approve({ request: req(await mkTok(), { order_id: 'o1' }), env })).json()), '| status', sql.prepare("SELECT status FROM orders WHERE id='o1'").get().status, '| sub', !!sql.prepare('SELECT 1 x FROM subscriptions').get());
console.log('9 approve twice       ', JSON.stringify(await (await approve({ request: req(await mkTok(), { order_id: 'o1' }), env })).json()));
console.log('10 message unauth     ', (await message({ request: req('bad', { site_id: 's1', text: 'hi' }), env })).status);
console.log('11 message owner      ', JSON.stringify(await (await message({ request: req(await mkTok(), { site_id: 's1', text: 'اهلا' }), env })).json()));
const g = () => messages({ request: new Request('http://x/m', { headers: { 'x-api-key': 'KEY' } }), env }).then(r => r.json());
console.log('12 site reads msgs    ', JSON.stringify((await g()).messages.map(m => m.text)), '| again', (await g()).messages.length);

const pem = (await crypto.subtle.exportKey('pkcs8', kp.privateKey));
env.FIREBASE_SA = JSON.stringify({ client_email: 'sa@x', private_key: '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(pem).toString('base64') + '\n-----END PRIVATE KEY-----' });
await fsSet(env, 'orders/o1', { status: 'paid', amount_cents: 20011, paid_at: null });
console.log('13 firestore write    ', fsCalls.length, JSON.stringify(fsCalls[0]?.b.fields));

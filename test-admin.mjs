import { installFakeFs } from './test-fakefs.mjs';
import { sha256 } from './src/lib.js';
import { onRequestGet as status } from './functions/api/auth/status.js';
import { onRequestPost as setup } from './functions/api/auth/setup.js';
import { onRequestPost as login } from './functions/api/auth/login.js';
import { onRequestGet as tokenApi } from './functions/api/auth/token.js';
import { onRequestPost as logout } from './functions/api/auth/logout.js';
import { onRequestPost as changePw } from './functions/api/auth/password.js';
import { onRequestPost as approve } from './functions/api/admin/approve.js';
import { onRequestPost as message } from './functions/api/admin/message.js';
import { onRequestPost as provider } from './functions/api/admin/provider.js';
import { onRequestPost as siteAdmin } from './functions/api/admin/site.js';
import { onRequestGet as messages } from './functions/api/messages.js';
import { onRequestPost as orders } from './functions/api/orders.js';
import { onRequestPost as webhook } from './functions/api/webhook.js';
import { onRequestGet as domainsApi } from './functions/api/domains.js';
import { onRequestGet as checkout } from './functions/api/checkout.js';

const fs = installFakeFs();
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const env = { FIREBASE_PROJECT_ID: 'proj', WEBHOOK_SECRET: 'sec-setup-key', FIREBASE_SA: JSON.stringify({ client_email: 'sa@x.iam', private_key: '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----' }) };
const P = (n, v) => console.log(n.padEnd(28), v);
const IP = (ip = '1.1.1.1') => ({ 'cf-connecting-ip': ip });
const call = async (fn, { method = 'POST', body, headers = {} } = {}) => {
  const r = await fn({ request: new Request('http://x/a', { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }), env, waitUntil: () => {} });
  return { s: r.status, j: await r.json(), c: r.headers.get('set-cookie') };
};
const ck = c => c.split(';')[0];
const adm = cookie => ({ cookie, 'x-pay-hub': '1' });

P('1 status before setup', JSON.stringify((await call(status, { method: 'GET' })).j));
P('2 setup wrong key', (await call(setup, { body: { password: 'a-long-password-1', setup_key: 'nope' }, headers: IP('9.9.9.9') })).s);
P('3 setup weak password', (await call(setup, { body: { password: 'short', setup_key: 'sec-setup-key' }, headers: IP() })).j.error);
const su = await call(setup, { body: { password: 'my-long-secret-pass', setup_key: 'sec-setup-key' }, headers: IP() });
P('4 setup ok', su.j.ok + ' token:' + (su.j.token?.split('.').length === 3) + ' cookie:' + /__Host-sid=.+HttpOnly.+Secure.+SameSite=Strict/.test(su.c));
P('5 setup twice', (await call(setup, { body: { password: 'another-long-pass1', setup_key: 'sec-setup-key' }, headers: IP() })).j.error);
const doc = JSON.parse(JSON.stringify(fs.get('admin/auth')));
P('6 password stored hashed', /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(doc.hash) && !JSON.stringify(fs.docs).includes('my-long-secret-pass'));

// توكن Firebase المخصص: التوقيع والمطالبات
const tk = (await call(tokenApi, { method: 'GET', headers: adm(ck(su.c)) })).j.token;
const [h, p, s] = tk.split('.'); const claims = JSON.parse(Buffer.from(p, 'base64url'));
const sigOk = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kp.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(h + '.' + p));
P('7 custom token', `sig:${sigOk} uid:${claims.uid} iss:${claims.iss} ttl:${claims.exp - claims.iat}`);

P('8 admin no cookie', (await call(provider, { body: { id: 'vf' } })).s);
P('9 cookie, no csrf header', (await call(provider, { body: { id: 'vf' }, headers: { cookie: ck(su.c) } })).s);
P('10 cookie + header', (await call(provider, { body: { id: 'vf', email_domains: 'vodafone.com.eg', wallet_number: '01012345678', name: 'فودافون كاش' }, headers: adm(ck(su.c)) })).j.ok);
P('11 forged cookie', (await call(provider, { body: { id: 'vf' }, headers: adm('__Host-sid=' + 'a'.repeat(64)) })).s);

// حد المحاولات
const bad = () => call(login, { body: { password: 'wrong-wrong-wrong' }, headers: IP('2.2.2.2') });
const rs = []; for (let i = 0; i < 5; i++) rs.push((await bad()).s);
P('12 5 wrong logins', rs.join(','));
P('13 locked even if right', (await call(login, { body: { password: 'my-long-secret-pass' }, headers: IP('2.2.2.2') })).s);
const lg = await call(login, { body: { password: 'my-long-secret-pass' }, headers: IP('3.3.3.3') });
P('14 other IP right login', lg.s + ' ' + lg.j.ok);
P('15 login before setup shape', (await call(login, { body: { password: 123 }, headers: IP('4.4.4.4') })).j.error);

// تغيير كلمة السر وتسجيل الخروج
const c1 = ck(lg.c);
P('16 change pw wrong old', (await call(changePw, { body: { old_password: 'xxxxxxxxxxxx', new_password: 'new-long-password-2' }, headers: { ...adm(c1), ...IP('5.5.5.5') } })).j.error);
P('17 change pw ok', (await call(changePw, { body: { old_password: 'my-long-secret-pass', new_password: 'new-long-password-2' }, headers: { ...adm(c1), ...IP('5.5.5.5') } })).j.ok);
P('18 old pw rejected', (await call(login, { body: { password: 'my-long-secret-pass' }, headers: IP('6.6.6.6') })).s);
P('19 new pw works', (await call(login, { body: { password: 'new-long-password-2' }, headers: IP('7.7.7.7') })).s);
const lo = await call(logout, { headers: adm(c1) });
P('20 logout clears session', lo.c.includes('Max-Age=0') + ' then ' + (await call(provider, { body: { id: 'vf' }, headers: adm(c1) })).s);
const c2 = ck(su.c);
const sid = c2.split('=')[1]; fs.docs.get('sessions/' + await sha256(sid)).data.exp = Date.now() - 1;
P('21 expired session', (await call(provider, { body: { id: 'vf' }, headers: adm(c2) })).s);
const c3 = ck((await call(login, { body: { password: 'new-long-password-2' }, headers: IP('8.8.8.8') })).c);

// وظائف الإدارة بالجلسة
const A = (fn, b) => call(fn, { body: b, headers: adm(c3) });
P('22 provider bad domain', (await A(provider, { id: 'vf', email_domains: 'not a domain' })).j.error);
P('23 domains api', JSON.stringify((await call(domainsApi, { method: 'GET', headers: { 'x-webhook-secret': 'sec-setup-key' } })).j));
P('24 domains api bad secret', (await call(domainsApi, { method: 'GET', headers: { 'x-webhook-secret': 'no' } })).s);
const ns = (await A(siteAdmin, { id: 'shop', name: 'متجر', callback_url: 'https://shop.example/cb', plan: 'monthly', price_egp: 150, days: 30 })).j;
P('25 site created', ns.ok + ' key:' + ns.api_key?.length + ' dup:' + (await A(siteAdmin, { id: 'shop', callback_url: 'https://shop.example/cb', plan: 'monthly', price_egp: 150, days: 30 })).j.error);
P('26 http callback rejected', (await A(siteAdmin, { id: 'bad1', callback_url: 'http://x.com/cb', plan: 'm', price_egp: 1, days: 1 })).j.error);
const oreq = () => orders({ request: new Request('http://x/o', { method: 'POST', headers: { 'x-api-key': ns.api_key, 'content-type': 'application/json' }, body: JSON.stringify({ customer_ref: 'c1', plan: 'monthly' }) }), env, waitUntil: () => {} }).then(r => r.json());
const ord = await oreq();
P('27 new key creates order', ord.amount + ' wallet:' + ord.wallet);
const wh = d => webhook({ request: new Request('http://x/w', { method: 'POST', headers: { 'x-webhook-secret': 'sec-setup-key' }, body: JSON.stringify({ channel: 'email', dkim: true, from_domain: d, sender: d, message: `تم استلام مبلغ ${ord.amount} جنيه رقم العملية: PROV0001` }) }), env, waitUntil: () => {} }).then(r => r.json());
P('28 unknown domain', (await wh('evil.com')).reason);
P('29 dashboard domain ok', (await wh('vodafone.com.eg')).ok);
const o2 = await oreq(); // نفس العميل ومدفوع بالفعل: طلب جديد
fs.docs.get('orders/' + o2.order_id) && 0;
const apv = await A(approve, { order_id: o2.order_id });
P('30 manual approve', JSON.stringify(apv.j) + ' ' + fs.get('orders/' + o2.order_id).status);
P('31 approve twice', JSON.stringify((await A(approve, { order_id: o2.order_id })).j));
P('32 message + site reads', (await A(message, { site_id: 'shop', text: 'اهلا' })).j.ok + ' ' + JSON.stringify((await messages({ request: new Request('http://x/m', { headers: { 'x-api-key': ns.api_key } }), env }).then(r => r.json())).messages.map(m => m.text)));
const co = await checkout({ request: new Request('http://x/c?id=' + ord.order_id), env }).then(r => r.json());
P('33 checkout methods', JSON.stringify(co.methods) + ' ' + co.status);
// القفل بيخلص بعد 15 دقيقة
const lk = fs.docs.get('auth_attempts/' + await sha256('2.2.2.2')); lk.data.until = Date.now() - 1;
P('34 lock expires', (await call(login, { body: { password: 'new-long-password-2' }, headers: IP('2.2.2.2') })).s);
const f6 = []; for (let i = 0; i < 4; i++) f6.push((await call(login, { body: { password: 'bad-bad-bad-bad' }, headers: IP('10.0.0.1') })).s);
P('35 4 fails not locked yet', f6.join(',') + ' then right: ' + (await call(login, { body: { password: 'new-long-password-2' }, headers: IP('10.0.0.1') })).s);

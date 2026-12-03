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
import { onRequestPost as resend } from './functions/api/admin/resend.js';
import { onRequestPost as usage } from './functions/api/usage.js';
import { onRequestGet as status2 } from './functions/api/status.js';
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
P('10 cookie + header', (await call(provider, { body: { site_id: 'ghost', id: 'vf', email_domains: 'vodafone.com.eg', wallet_number: '01012345678' }, headers: adm(ck(su.c)) })).j.error);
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

// ===== وظائف الإدارة: المشروع هو الأساس =====
const A = (fn, b) => call(fn, { body: b, headers: adm(c3) });
const ns = (await A(siteAdmin, { id: 'shop', name: 'متجر', callback_url: 'https://shop.example/cb', plan: 'monthly', price_egp: 150, days: 30 })).j;
const ns2 = (await A(siteAdmin, { id: 'blog', name: 'مدونة', callback_url: 'https://blog.example/cb', plan: 'monthly', price_egp: 50, days: 30 })).j;
P('22 two projects', ns.ok + ' ' + ns2.ok + ' dup:' + (await A(siteAdmin, { id: 'shop', callback_url: 'https://shop.example/cb', plan: 'm', price_egp: 1, days: 1 })).j.error);
P('23 http callback rejected', (await A(siteAdmin, { id: 'bad1', callback_url: 'http://x.com/cb', plan: 'm', price_egp: 1, days: 1 })).j.error);
P('23b plan errors', [(await A(siteAdmin, { id: 'bad2', callback_url: 'https://x.com/cb', plan: 'مبتدئ', price_egp: 100, days: 30 })).j.error, (await A(siteAdmin, { id: 'bad2', callback_url: 'https://x.com/cb', plan: 'm', price_egp: 0, days: 30 })).j.error, (await A(siteAdmin, { id: 'bad2', callback_url: 'https://x.com/cb', plan: 'm', price_egp: 5, days: 0, requests: 0 })).j.error].join(' | '));
const oreq = (k, ref = 'c1') => orders({ request: new Request('http://x/o', { method: 'POST', headers: { 'x-api-key': k, 'content-type': 'application/json' }, body: JSON.stringify({ customer_ref: ref, plan: 'monthly' }) }), env, waitUntil: () => {} }).then(async r => ({ s: r.status, ...(await r.json()) }));
P('24 no wallet yet', (await oreq(ns.api_key)).error);
P('25 bad wallet / domain', (await A(provider, { site_id: 'shop', id: 'vf', wallet_number: '', email_domains: 'vodafone.com.eg' })).j.error + ' / ' + (await A(provider, { site_id: 'shop', id: 'vf', wallet_number: '0101', email_domains: 'not a domain' })).j.error);
P('26 wallet in shop', JSON.stringify((await A(provider, { site_id: 'shop', id: 'vf', name: 'فودافون كاش', wallet_number: '01012345678', email_domains: 'Vodafone.com.eg' })).j));
P('27 wallet in blog', JSON.stringify((await A(provider, { site_id: 'blog', id: 'ip', name: 'إنستا باي', wallet_number: 'blog@instapay', email_domains: 'instapay.example' })).j));
P('28 domains api (all)', JSON.stringify((await call(domainsApi, { method: 'GET', headers: { 'x-webhook-secret': 'sec-setup-key' } })).j.domains));

const o1 = await oreq(ns.api_key), ob = await oreq(ns2.api_key, 'b1');
P('29 shop sees only its wallet', o1.wallet + ' | blog: ' + ob.wallet);
const co = await checkout({ request: new Request('http://x/c?id=' + ob.order_id), env }).then(r => r.json());
P('30 checkout per project', JSON.stringify(co.methods));
const wh = (d, amount, txn, extra = {}) => webhook({ request: new Request('http://x/w', { method: 'POST', headers: { 'x-webhook-secret': 'sec-setup-key' }, body: JSON.stringify({ channel: 'email', dkim: true, from_domain: d, sender: d, message: `تم استلام مبلغ ${amount} جنيه من 01099887766 رقم العملية: ${txn}`, ...extra }) }), env, waitUntil: () => {} }).then(r => r.json());
P('31 unknown domain', (await wh('evil.com', o1.amount, 'T0000001')).reason);
P('32 blog wallet paying shop order', (await wh('instapay.example', o1.amount, 'T0000002')).reason);
fs.docs.get('orders/' + o1.order_id).data.status; // الطلب لسه pending بعد الرفض
const ok1 = await wh('vodafone.com.eg', o1.amount, 'T0000003');
P('33 right wallet confirms', JSON.stringify(ok1));
const od = fs.get('orders/' + o1.order_id);
P('34 order has payer/provider', `${od.status} payer:${od.payer} provider:${od.provider} cb:${od.callback_ok}`);
const cbk = fs.callbacks.filter(c => c.u === 'https://shop.example/cb').pop();
const cbBody = JSON.parse(cbk.b);
const hmacHex = async (k, d) => Buffer.from(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', new TextEncoder().encode(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), new TextEncoder().encode(d))).toString('hex');
P('35 callback to site', `${cbBody.event} amount:${cbBody.amount} payer:${cbBody.payer} provider:${cbBody.provider} ends:${!!cbBody.ends_at} sig:${cbk.h['x-signature'] === await hmacHex(fs.get('sites/shop').callback_secret, cbk.b)}`);
const st = fs.get('stats/shop');
P('36 project stats', `total:${st.total_cents / 100} count:${st.count}`);
P('37 other project untouched', String(fs.get('stats/blog')));

// فشل إشعار الموقع ثم إعادة الإرسال
const real = globalThis.fetch; const o3 = await oreq(ns.api_key, 'c3');
globalThis.fetch = async (u, x) => String(u) === 'https://shop.example/cb' ? new Response('down', { status: 500 }) : real(u, x);
await wh('vodafone.com.eg', o3.amount, 'T0000004');
P('38 site down', 'status:' + fs.get('orders/' + o3.order_id).status + ' cb:' + fs.get('orders/' + o3.order_id).callback_ok);
globalThis.fetch = real;
P('39 resend unauth', (await call(resend, { body: { order_id: o3.order_id }, headers: {} })).s);
P('40 resend ok', JSON.stringify((await A(resend, { order_id: o3.order_id })).j) + ' cb:' + fs.get('orders/' + o3.order_id).callback_ok);

// أدوات المشروع
const rk = (await A(siteAdmin, { action: 'rotate', site_id: 'shop' })).j;
P('41 rotate key', 'new:' + (await oreq(rk.api_key, 'c9')).ok === undefined ? '' : 'old key dead: ' + ((await oreq(ns.api_key, 'c10')).s));
P('42 new key works', (await oreq(rk.api_key, 'c11')).s);
const o2 = await oreq(rk.api_key, 'c12');
const apv = await A(approve, { order_id: o2.order_id });
P('43 manual approve', JSON.stringify(apv.j) + ' ' + fs.get('orders/' + o2.order_id).status + ' provider:' + fs.get('orders/' + o2.order_id).provider);
P('44 message + site reads', (await A(message, { site_id: 'shop', text: 'اهلا' })).j.ok + ' ' + JSON.stringify((await messages({ request: new Request('http://x/m', { headers: { 'x-api-key': rk.api_key } }), env }).then(r => r.json())).messages.map(m => m.text)));
P('45 delete project cascades', (await A(siteAdmin, { id: 'blog', remove: true })).j.ok + ' wallets left:' + [...fs.docs.keys()].filter(k => k.startsWith('providers/blog')).length + ' plans left:' + [...fs.docs.keys()].filter(k => k.startsWith('plans/blog')).length);

// ===== باقات بأيام وبعدد طلبات =====
const nq = (await A(siteAdmin, { id: 'api', name: 'واجهة', callback_url: 'https://api.example/cb', plan: 'pack500', label: 'باقة 500 طلب', price_egp: 100, requests: 500 })).j;
P('46 quota-only project', nq.ok + ' label saved:' + fs.get('plans/api__pack500').label + ' days:' + fs.get('plans/api__pack500').days + ' reqs:' + fs.get('plans/api__pack500').requests);
P('47 add mixed + days plans', (await A(siteAdmin, { action: 'plan', site_id: 'api', plan: 'mixed', label: 'شهري 100 طلب', price_egp: 60, days: 30, requests: 100 })).j.ok + ' ' + (await A(siteAdmin, { action: 'plan', site_id: 'api', plan: 'time', label: 'مدة فقط', price_egp: 30, days: 7 })).j.ok);
await A(provider, { site_id: 'api', id: 'vf', name: 'فودافون', wallet_number: '01011112222', email_domains: 'vodafone.com.eg' });
const buy = async (plan, ref, txn) => {
  const r = await fetch0('https://x/o', { key: nq.api_key, body: { customer_ref: ref, plan } });
  await wh2('vodafone.com.eg', r.amount, txn); return r;
};
const fetch0 = (u, { key, body }) => orders({ request: new Request(u, { method: 'POST', headers: { 'x-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, waitUntil: () => {} }).then(r => r.json());
const wh2 = (d, amount, txn) => webhook({ request: new Request('http://x/w', { method: 'POST', headers: { 'x-webhook-secret': 'sec-setup-key' }, body: JSON.stringify({ channel: 'email', dkim: true, from_domain: d, sender: d, message: `تم استلام مبلغ ${amount} جنيه من 01011110000 رقم العملية: ${txn}` }) }), env, waitUntil: () => {} }).then(r => r.json());
const subOf = async ref => fs.get('subscriptions/api__' + await sha256(ref));
await buy('pack500', 'u1', 'Q0000001');
let sb = await subOf('u1'); P('48 pack gives credits, no expiry', `credits:${sb.credits} ends:${sb.ends_at} until:${sb.credits_until}`);
await buy('pack500', 'u1', 'Q0000002');
P('49 second pack adds up', (await subOf('u1')).credits);
const cb2 = JSON.parse(fs.callbacks.filter(c => c.u === 'https://api.example/cb').pop().b);
P('50 callback has quota info', `plan_requests:${cb2.plan_requests} plan_days:${cb2.plan_days} credits:${cb2.credits} ends_at:${cb2.ends_at} label:${cb2.plan_label}`);
await buy('mixed', 'u2', 'Q0000003');
sb = await subOf('u2'); P('51 mixed: days + credits', `credits:${sb.credits} ends>now:${sb.ends_at > Date.now()} until==ends:${sb.credits_until === sb.ends_at}`);
await buy('time', 'u3', 'Q0000004');
sb = await subOf('u3'); P('52 days only: no credits', `credits:${sb.credits} ends>now:${sb.ends_at > Date.now()}`);

const use = (ref, body = {}, key = nq.api_key) => usage({ request: new Request('http://x/u', { method: 'POST', headers: { 'x-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ customer_ref: ref, ...body }) }), env }).then(async r => ({ s: r.status, ...(await r.json()) }));
P('53 usage no key', (await use('u1', {}, 'bad')).s);
P('54 use 1', JSON.stringify(await use('u1')));
P('55 use 300', JSON.stringify(await use('u1', { count: 300 })));
P('56 request_id dedupe', JSON.stringify(await use('u1', { count: 5, request_id: 'r1' })) + ' / ' + JSON.stringify(await use('u1', { count: 5, request_id: 'r1' })));
P('57 too many', JSON.stringify(await use('u1', { count: 800 })));
const par = await Promise.all(Array.from({ length: 10 }, () => use('u2', { count: 15 })));
P('58 10 parallel x15 of 100', 'ok:' + par.filter(r => r.ok).length + ' final credits:' + (await subOf('u2')).credits);
P('59 no subscription', (await use('nobody')).error);
fs.docs.get('subscriptions/api__' + await sha256('u2')).data.credits_until = Date.now() - 1000;
P('60 credits expired', JSON.stringify(await use('u2')));
P('61 days-only has no credits', (await use('u3')).error);
const stt = await status2({ request: new Request('http://x/s?id=' + (await buy('pack500', 'u4', 'Q0000005')).order_id, { headers: { 'x-api-key': nq.api_key } }), env }).then(r => r.json());
P('62 status shows credits', JSON.stringify(stt));

// ===== إعدادات Firebase للويب من Cloudflare =====
const { onRequestGet: cfgApi } = await import('./functions/api/config.js');
const cf = async e => (await cfgApi({ env: e })).json();
P('63 config from env', JSON.stringify(await cf({ FIREBASE_PROJECT_ID: 'my-proj', FIREBASE_API_KEY: 'AIzaX' })));
P('64 config explicit domain', JSON.stringify(await cf({ FIREBASE_PROJECT_ID: 'my-proj', FIREBASE_API_KEY: 'AIzaX', FIREBASE_AUTH_DOMAIN: 'custom.example' })));
P('65 config VITE_ names too', JSON.stringify(await cf({ FIREBASE_PROJECT_ID: 'p', VITE_FIREBASE_API_KEY: 'AIzaV', VITE_FIREBASE_AUTH_DOMAIN: 'p.firebaseapp.com' })));
P('66 config missing', JSON.stringify(await cf({})));

import { installFakeFs } from './test-fakefs.mjs';
import { sha256, parseSms } from './src/lib.js';
import { onRequestPost as webhook } from './functions/api/webhook.js';
import { onRequestPost as orders } from './functions/api/orders.js';
import { onRequestPost as balance } from './functions/api/balance.js';
import { onRequestGet as checkout } from './functions/api/checkout.js';

const fs = installFakeFs();
fs.seed('sites/s1', { name: 't', api_key_hash: await sha256('KEY'), callback_url: 'https://site/cb', callback_secret: 'cb' });
fs.seed('plans/s1__monthly', { site_id: 's1', plan: 'monthly', price_cents: 20000, days: 30 });
const env = { FIREBASE_PROJECT_ID: 'p', FIREBASE_SA: 'x', WEBHOOK_SECRET: 'sec', ALLOWED_SENDERS: 'VF-Cash', ALLOWED_EMAIL_DOMAINS: 'wallet.example', WALLET_NUMBER: '010' };
// حساب خدمة وهمي للتوقيع
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
env.FIREBASE_SA = JSON.stringify({ client_email: 'sa@x', private_key: '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----' });

const call = (fn, b, h = {}) => fn({ request: new Request('http://x/a', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }), env, waitUntil: () => {} }).then(r => r.json());
const W = { 'x-webhook-secret': 'sec' }, K = { 'x-api-key': 'KEY' };
const sms = (amt, id, bal) => `تم استلام مبلغ ${amt} جنيه رقم العملية: ${id}` + (bal ? ` رصيدك الحالي ${bal} جنيه` : '');
const P = (n, v) => console.log(n.padEnd(26), v);
const status = id => fs.get('orders/' + id)?.status;

P('1 no baseline', (await call(webhook, { sender: 'VF-Cash', message: sms('200.37', 'AAAA1111') }, W)).reason);
await call(balance, { balance: 1000 }, W);
const o = await call(orders, { customer_ref: 'u1', plan: 'monthly' }, K);
const amt = o.amount;
P('2 forged SMS only', (await call(webhook, { sender: 'VF-Cash', message: sms(amt, 'FAKE0001') }, W)).reason);
P('3 forged + real USSD', (await call(webhook, { sender: 'VF-Cash', message: sms(amt, 'FAKE0002'), balance: 1000 }, W)).reason);
P('4 forged huge balance', (await call(webhook, { sender: 'VF-Cash', message: sms(amt, 'FAKE0003', '99999') }, W)).reason);
P('5 wrong sender', (await call(webhook, { sender: 'Evil', message: sms(amt, 'FAKE0004'), balance: 5000 }, W)).reason);
P('   order still pending', status(o.order_id));
P('6 real (USSD)', JSON.stringify(await call(webhook, { sender: 'VF-Cash', message: sms(amt, 'REAL0001'), balance: 1000 + Number(amt) }, W)));
P('7 replay', JSON.stringify(await call(webhook, { sender: 'VF-Cash', message: sms(amt, 'REAL0001'), balance: 1000 + Number(amt) }, W)));
P('   order/sub/activated', [status(o.order_id), !!fs.get('subscriptions/s1__' + await sha256('u1')), fs.get('orders/' + o.order_id).activated].join(' '));
P('   amount lock released', !fs.get('amount_locks/' + Math.round(amt * 100)));
const co = await checkout({ request: new Request('http://x/api/checkout?id=' + o.order_id), env }).then(r => r.json());
P('8 checkout public', co.status + ' ' + Object.keys(co).join(','));

// تزامن: نفس الإشعار مرتين في نفس اللحظة = تفعيل واحد بس
{
  const o3 = await call(orders, { customer_ref: 'u3', plan: 'monthly' }, K);
  const base = fs.get('wallet_state/main').baseline_cents / 100;
  const m = { sender: 'VF-Cash', message: sms(o3.amount, 'CONC0001'), balance: base + Number(o3.amount) };
  const rs = await Promise.all([call(webhook, m, W), call(webhook, m, W), call(webhook, m, W)]);
  P('9 concurrent x3', JSON.stringify(rs.map(r => r.ok && !r.duplicate ? 'ACTIVATED' : r.duplicate ? 'dup' : r.reason)));
}
const i1 = await call(orders, { customer_ref: 'u2', plan: 'monthly', return_url: 'https://site/ok' }, { ...K, 'idempotency-key': 'abc' });
const i2 = await call(orders, { customer_ref: 'u2', plan: 'monthly' }, { ...K, 'idempotency-key': 'abc' });
P('10 idempotent', i1.order_id === i2.order_id);
P('11 return_url evil', (await call(orders, { customer_ref: 'u4', plan: 'monthly', return_url: 'https://evil.com/x' }, K)).error + ' / ' + (await call(orders, { customer_ref: 'u4', plan: 'monthly', return_url: 'http://site/x' }, K)).error);
const r1 = await call(orders, { customer_ref: 'u5', plan: 'monthly' }, K), r2 = await call(orders, { customer_ref: 'u5', plan: 'monthly' }, K);
P('12 same customer reuse', r1.order_id === r2.order_id);
const amts = new Set(); for (let i = 0; i < 40; i++) amts.add((await call(orders, { customer_ref: 'm' + i, plan: 'monthly' }, K)).amount);
P('13 40 orders unique amts', amts.size);
P('14 note injection', parseSms('تم استلام مبلغ 1.00 جنيه رقم العملية: REAL1234 ملاحظة: تم استلام مبلغ 200.37 جنيه'));
P('15 oversized body', (await webhook({ request: new Request('http://x/w', { method: 'POST', headers: W, body: 'x'.repeat(30000) }), env, waitUntil: () => {} })).status);

// قناة الإيميل بدون baseline
fs.docs.delete('wallet_state/main');
const o2 = await call(orders, { customer_ref: 'u9', plan: 'monthly' }, K);
const em = x => ({ channel: 'email', dkim: true, from_domain: 'wallet.example', sender: 'wallet.example', message: sms(o2.amount, 'MAIL0001'), ...x });
P('16 email no dkim', (await call(webhook, em({ dkim: false }), W)).reason);
P('17 email bad domain', (await call(webhook, em({ from_domain: 'evil.example' }), W)).reason);
P('18 email ok', JSON.stringify(await call(webhook, em({}), W)));
P('19 email replay', JSON.stringify(await call(webhook, em({}), W)));
// انقطاع التفعيل: نصطنع طلب مدفوع بدون activated ونعيد الإشعار
const o4 = await call(orders, { customer_ref: 'u10', plan: 'monthly' }, K);
await call(webhook, { channel: 'email', dkim: true, from_domain: 'wallet.example', sender: 'wallet.example', message: sms(o4.amount, 'HALF0001') }, W);
fs.docs.get('orders/' + o4.order_id).data.activated = false; fs.docs.delete('subscriptions/s1__' + await sha256('u10'));
await call(webhook, { channel: 'email', dkim: true, from_domain: 'wallet.example', sender: 'wallet.example', message: sms(o4.amount, 'HALF0001') }, W);
P('20 resume half-activation', !!fs.get('subscriptions/s1__' + await sha256('u10')) + ' ' + fs.get('orders/' + o4.order_id).activated);

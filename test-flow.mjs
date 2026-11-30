import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { sha256 } from './src/lib.js';
import { onRequestPost as webhook } from './functions/api/webhook.js';
import { onRequestPost as orders } from './functions/api/orders.js';
import { onRequestPost as balance } from './functions/api/balance.js';

const sql = new DatabaseSync(':memory:');
const mk = q => { const st = sql.prepare(q); let a = [];
  const o = { bind: (...x) => { a = x; return o; },
    first: async () => st.get(...a) ?? null,
    all: async () => ({ results: st.all(...a) }),
    run: async () => ({ meta: { changes: Number(st.run(...a).changes) } }) };
  return o; };
const DB = { prepare: mk, batch: async l => { for (const s of l) await s.run(); } };
sql.exec(readFileSync('schema.sql', 'utf8'));
sql.prepare("INSERT INTO sites VALUES('s1','t',?,'https://site/cb','cb')").run(await sha256('KEY'));
sql.prepare("INSERT INTO plans VALUES('s1','monthly',20000,30)").run();
const env = { DB, WEBHOOK_SECRET: 'sec', ALLOWED_SENDERS: 'VF-Cash', WALLET_NUMBER: '010' };
const call = (fn, path, b, h = {}) => fn({ request: new Request('http://x' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }), env, waitUntil: () => {} }).then(r => r.json());
const W = { 'x-webhook-secret': 'sec' };
const sms = (amt, id, bal) => `تم استلام مبلغ ${amt} جنيه رقم العملية: ${id}` + (bal ? ` رصيدك الحالي ${bal} جنيه` : '');

console.log('1 no baseline      ', (await call(webhook, '/w', { sender: 'VF-Cash', message: sms('200.37', 'AAAA1111') }, W)).reason);
await call(balance, '/b', { balance: 1000 }, W);
const o = await call(orders, '/o', { customer_ref: 'u1', plan: 'monthly' }, { 'x-api-key': 'KEY' });
const amt = o.amount; const base = 1000;
console.log('2 forged SMS only  ', (await call(webhook, '/w', { sender: 'VF-Cash', message: sms(amt, 'FAKE0001') }, W)).reason);
console.log('3 forged + USSD    ', (await call(webhook, '/w', { sender: 'VF-Cash', message: sms(amt, 'FAKE0002'), balance: 1000 }, W)).reason);
console.log('4 forged huge bal  ', (await call(webhook, '/w', { sender: 'VF-Cash', message: sms(amt, 'FAKE0003', '99999') }, W)).reason);
console.log('5 wrong sender     ', (await call(webhook, '/w', { sender: 'Evil', message: sms(amt, 'FAKE0004'), balance: 5000 }, W)).reason);
console.log('6 real (USSD)      ', JSON.stringify(await call(webhook, '/w', { sender: 'VF-Cash', message: sms(amt, 'REAL0001'), balance: base + Number(amt) }, W)));
console.log('7 replay           ', JSON.stringify(await call(webhook, '/w', { sender: 'VF-Cash', message: sms(amt, 'REAL0001'), balance: base + Number(amt) }, W)));
console.log('order status       ', sql.prepare('SELECT status FROM orders').get().status, '| sub', !!sql.prepare('SELECT * FROM subscriptions').get());
import { onRequestGet as checkout } from './functions/api/checkout.js';
const co = await checkout({ request: new Request('http://x/api/checkout?id=' + o.order_id), env }).then(r => r.json());
console.log('8 checkout public  ', co.status, co.amount, Object.keys(co).join(','), '| checkout_url', o.checkout_url);
const idem = await call(orders, '/o', { customer_ref: 'u2', plan: 'monthly', return_url: 'https://site/ok' }, { 'x-api-key': 'KEY', 'idempotency-key': 'abc' });
const idem2 = await call(orders, '/o', { customer_ref: 'u2', plan: 'monthly' }, { 'x-api-key': 'KEY', 'idempotency-key': 'abc' });
console.log('9 idempotent       ', idem.order_id === idem2.order_id, '| bad return_url', (await call(orders, '/o', { customer_ref: 'u3', plan: 'monthly', return_url: 'http://evil' }, { 'x-api-key': 'KEY' })).error);
// قناة الإيميل (بدون موبايل/baseline)
sql.exec('DELETE FROM wallet_state');
const o2 = await call(orders, '/o', { customer_ref: 'u9', plan: 'monthly' }, { 'x-api-key': 'KEY' });
env.ALLOWED_EMAIL_DOMAINS = 'wallet.example';
const em = (extra) => ({ channel: 'email', dkim: true, from_domain: 'wallet.example', sender: 'wallet.example', message: sms(o2.amount, 'MAIL0001'), ...extra });
console.log('10 email no dkim   ', (await call(webhook, '/w', em({ dkim: false }), W)).reason);
console.log('11 email bad domain', (await call(webhook, '/w', em({ from_domain: 'evil.example' }), W)).reason);
console.log('12 email ok        ', JSON.stringify(await call(webhook, '/w', em({}), W)));
console.log('13 email replay    ', JSON.stringify(await call(webhook, '/w', em({}), W)));

console.log('14 return_url other origin', (await call(orders, '/o', { customer_ref: 'u4', plan: 'monthly', return_url: 'https://evil.com/x' }, { 'x-api-key': 'KEY' })).error);
const r1 = await call(orders, '/o', { customer_ref: 'u5', plan: 'monthly' }, { 'x-api-key': 'KEY' });
const r2 = await call(orders, '/o', { customer_ref: 'u5', plan: 'monthly' }, { 'x-api-key': 'KEY' });
console.log('15 same customer reuse   ', r1.order_id === r2.order_id);
import { parseSms } from './src/lib.js';
console.log('16 note injection        ', parseSms('تم استلام مبلغ 1.00 جنيه رقم العملية: REAL1234 ملاحظة: تم استلام مبلغ 200.37 جنيه'));
console.log('17 normal+balance        ', JSON.stringify(parseSms(sms('200.37','ABC12345','1500.00'))));
console.log('18 oversized body        ', (await webhook({ request: new Request('http://x/w', { method: 'POST', headers: { 'x-webhook-secret': 'sec' }, body: 'x'.repeat(30000) }), env, waitUntil: () => {} })).status);

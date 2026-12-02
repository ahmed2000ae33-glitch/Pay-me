import { json, safeEqual, parseSms } from '../../src/lib.js';
import { activate } from '../../src/activate.js';
import { dbGet, dbCreate, dbUpdate, dbDelete, logEvent } from '../../src/firebase.js';
import { releaseLock } from '../../src/store.js';
import { getConfig } from '../../src/config.js';

// baseline = الرصيد "المفسَّر" بدفعات متحقق منها. قناة الموبايل (SMS+USSD) أو قناة الإيميل الموقّع (DKIM).
export async function onRequestPost({ request, env, waitUntil = () => {} }) {
  if (!env.WEBHOOK_SECRET) return json({ error: 'server_misconfigured' }, 500);
  if (!safeEqual(request.headers.get('x-webhook-secret') || '', env.WEBHOOK_SECRET)) return json({ error: 'unauthorized' }, 401);

  const raw = await request.text();
  if (raw.length > 20000) return json({ error: 'too_large' }, 413);
  let body = {}; try { body = JSON.parse(raw) || {}; } catch (e) {}
  const sender = String(body.sender ?? ''), message = String(body.message ?? '');
  const now = Date.now();
  const reject = async reason => {
    try { await dbCreate(env, 'unmatched', null, { reason, sender: sender.slice(0, 60), message: message.slice(0, 500), created_at: now }); } catch (e) {}
    waitUntil(logEvent(env, 'rejected', { reason, sender: sender.slice(0, 60), snippet: message.slice(0, 160) }));
    return json({ ok: false, reason });
  };

  const cfg = await getConfig(env);
  const emailOk = body.channel === 'email' && body.dkim === true && cfg.domains.includes(String(body.from_domain ?? '').toLowerCase());
  if (!emailOk && !cfg.senders.includes(sender.toLowerCase())) return reject('sender_not_allowed');

  const p = parseSms(message);
  if (!p) return reject('parse_failed');

  const ussd = body.balance != null && body.balance !== '' && Number.isFinite(Number(body.balance)) ? Math.round(Number(body.balance) * 100) : null;
  const strict = env.REQUIRE_BALANCE !== '0';
  const st = await dbGet(env, 'wallet_state/main');

  if (strict && !emailOk) {
    if (!st) return reject('no_baseline');
    let ok = false;
    if (ussd !== null) ok = ussd - st.baseline_cents >= p.amount_cents;
    else if (p.balance_cents !== null) ok = p.balance_cents === st.baseline_cents + p.amount_cents;
    if (!ok) return reject('balance_not_verified');
  }

  // بوابة منع التكرار: رقم العملية بيتسجل مرة واحدة بس (إنشاء ذري)، وبعد التحقق
  if (!await dbCreate(env, 'payments', p.txn_id, { amount_cents: p.amount_cents, sender: sender.slice(0, 60), received_at: now, order_id: '', payer: p.payer || '', provider: '', site_id: '' })) {
    const pay = await dbGet(env, 'payments/' + p.txn_id);
    const o = pay?.order_id ? await dbGet(env, 'orders/' + pay.order_id) : null;
    if (o && o.status === 'paid' && !o.activated) await activate({ env, waitUntil, order: o, now, txn_id: p.txn_id }); // إكمال تفعيل انقطع في النص
    return json({ ok: true, duplicate: true });
  }

  if (st) {
    if (!await dbUpdate(env, 'wallet_state/main', { baseline_cents: st.baseline_cents + p.amount_cents, updated_at: now }, st._t)) {
      await dbDelete(env, 'payments/' + p.txn_id);
      return reject('race_retry');
    }
  }

  const lock = await dbGet(env, 'amount_locks/' + p.amount_cents);
  const order = lock && lock.expires_at >= now ? await dbGet(env, 'orders/' + lock.order_id) : null;
  if (!order || order.status !== 'pending' || order.expires_at < now) return reject('paid_but_no_matching_order'); // الفلوس وصلت: راجعها يدوي

  // الطريقة اللي جت منها الفلوس لازم تكون من محافظ نفس المشروع صاحب الطلب (لو في محافظ متسجلة)
  const chan = emailOk ? String(body.from_domain ?? '').toLowerCase() : sender.toLowerCase();
  const mine = cfg.providers.filter(x => x.site_id === order.site_id && (emailOk ? x.domains.includes(chan) : x.senders.includes(chan)));
  if (cfg.providers.length && !mine.length) return reject('channel_not_for_project');
  const provider = mine[0]?.name || '', payer = p.payer || '';

  if (!await dbUpdate(env, 'orders/' + order.id, { status: 'paid', paid_at: now, txn_id: p.txn_id, payer, provider }, order._t)) return reject('paid_but_order_closed');
  await dbUpdate(env, 'payments/' + p.txn_id, { order_id: order.id, payer, provider, site_id: order.site_id }, null);
  await releaseLock(env, order);
  await activate({ env, waitUntil, order: { ...order, status: 'paid', paid_at: now, txn_id: p.txn_id, payer, provider }, now, txn_id: p.txn_id });
  return json({ ok: true, order_id: order.id });
}

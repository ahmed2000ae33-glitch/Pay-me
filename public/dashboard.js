import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInWithCustomToken, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, query, orderBy, limit, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
const $ = id => document.getElementById(id); let unsubs = [];
const el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const money = c => (c / 100).toFixed(2), tm = ms => new Date(ms).toLocaleString('ar-EG');
const H = { 'content-type': 'application/json', 'x-pay-hub': '1' };
const api = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return r.json().catch(() => ({ error: 'bad_response' })); };
const errs = { bad_credentials: 'كلمة السر غلط', locked: 'محاولات كتير. جرّب بعد 15 دقيقة', bad_setup_key: 'مفتاح التأسيس غلط', weak_password: 'كلمة السر لازم 10 حروف على الأقل', already_setup: 'كلمة السر اتعملت قبل كده' };
const showErr = r => { $('err').textContent = errs[r.error] || 'فشل. جرّب تاني'; };

async function enter(token) {
  if (!token) { const r = await fetch('/api/auth/token', { headers: { 'x-pay-hub': '1' } }); if (!r.ok) return false; token = (await r.json()).token; }
  await signInWithCustomToken(auth, token); return true;
}
$('go').onclick = async () => { $('err').textContent = ''; const r = await api('/api/auth/login', { password: $('lp').value }); if (r.ok) { $('lp').value = ''; await enter(r.token); } else showErr(r); };
$('dosetup').onclick = async () => {
  $('err').textContent = '';
  if ($('sp1').value !== $('sp2').value) { $('err').textContent = 'كلمتين السر مش متطابقين'; return; }
  const r = await api('/api/auth/setup', { password: $('sp1').value, setup_key: $('skey').value });
  if (r.ok) { $('sp1').value = $('sp2').value = $('skey').value = ''; await enter(r.token); } else showErr(r);
};
$('out').onclick = async () => { await api('/api/auth/logout', {}); await signOut(auth); location.reload(); };
$('cpw').onclick = async () => { const r = await api('/api/auth/password', { old_password: $('op').value, new_password: $('np').value }); $('cres').textContent = r.ok ? 'اتغيرت' : (errs[r.error] || 'فشل'); if (r.ok) { $('op').value = $('np').value = ''; } };
$('msend').onclick = async () => { const r = await api('/api/admin/message', { site_id: $('msite').value, text: $('mtext').value }); $('mres').textContent = r.ok ? 'اتبعتت' : 'فشل'; if (r.ok) $('mtext').value = ''; };
$('padd').onclick = async () => { const r = await api('/api/admin/provider', { id: $('pid').value.trim(), name: $('pname').value, wallet_number: $('pwal').value, email_domains: $('pdom').value, senders: $('psnd').value }); $('pres').textContent = r.ok ? 'اتحفظ' : 'خطأ: ' + (r.error || ''); };
$('sadd').onclick = async () => {
  const r = await api('/api/admin/site', { id: $('sid').value.trim(), name: $('sname').value, callback_url: $('scb').value.trim(), plan: $('spl').value.trim(), price_egp: Number($('spr').value), days: Number($('sdy').value) });
  const box = $('sres'); box.replaceChildren();
  if (!r.ok) { box.textContent = 'خطأ: ' + (r.error || ''); return; }
  box.append(el('div', 'احفظ القيم دي دلوقتي (مش هتظهر تاني):', 'warn'), el('pre', 'API_KEY = ' + r.api_key + '\nCALLBACK_SECRET = ' + r.callback_secret));
};

(async () => {
  const st = await fetch('/api/auth/status').then(r => r.json()).catch(() => ({}));
  if (!st.loggedIn) { await signOut(auth).catch(() => {}); $('login').hidden = false; $('setupBox').hidden = !!st.initialized; $('loginBox').hidden = !st.initialized; }
  else if (!await enter()) { $('login').hidden = false; $('loginBox').hidden = false; }
})();

onAuthStateChanged(auth, u => {
  unsubs.forEach(f => f()); unsubs = [];
  $('app').hidden = !u; if (u) $('login').hidden = true; if (!u) return;

  unsubs.push(onSnapshot(query(collection(db, 'orders'), orderBy('created_at', 'desc'), limit(60)), snap => {
    const box = $('orders'), pj = $('projects'); box.replaceChildren(); pj.replaceChildren();
    const sites = {}; const now = Date.now();
    snap.forEach(d => {
      const o = d.data(); const s = sites[o.site_id] ||= { paid: 0, pending: 0, sum: 0 };
      const st = o.status === 'pending' && o.expires_at < now ? 'expired' : o.status;
      if (st === 'paid') { s.paid++; s.sum += o.amount_cents; } else if (st === 'pending') s.pending++;
      const r = el('div', null, 'row');
      r.append(el('span', `${o.site_id} · ${o.customer_ref} · ${o.plan} · ${money(o.amount_cents)}`), el('span', st, st === 'paid' ? 'ok' : st === 'pending' ? 'warn' : 'bad'), el('span', tm(o.created_at), 'mut'));
      if (st === 'pending' || st === 'expired') { const b = el('button', 'تأكيد يدوي'); b.onclick = async () => { if (confirm('أكدت إن الفلوس وصلت فعلاً؟')) { b.disabled = true; const x = await api('/api/admin/approve', { order_id: d.id }); b.textContent = x.ok ? 'تم' : 'فشل'; } }; r.append(b); }
      box.append(r);
    });
    Object.entries(sites).forEach(([k, s]) => { const r = el('div', null, 'row'); r.append(el('b', k), el('span', `مدفوع ${s.paid} · معلّق ${s.pending} · ${money(s.sum)} جنيه`)); pj.append(r); });
    if (!snap.size) { box.textContent = 'مفيش طلبات لسه'; pj.textContent = 'مفيش نشاط لسه'; }
  }));

  unsubs.push(onSnapshot(collection(db, 'providers'), snap => {
    const box = $('providers'); box.replaceChildren();
    snap.forEach(d => { const p = d.data(); const r = el('div', null, 'row');
      r.append(el('b', `${p.name || d.id} (${d.id})`), el('span', p.wallet_number || '-', 'mut'), el('span', p.email_domains || 'بدون دومين إيميل', 'mut'));
      const b = el('button', 'حذف'); b.onclick = async () => { if (confirm('حذف طريقة الدفع دي؟')) await api('/api/admin/provider', { id: d.id, remove: true }); }; r.append(b); box.append(r); });
    if (!snap.size) box.textContent = 'مفيش طرق دفع. أضف واحدة تحت.';
  }));

  unsubs.push(onSnapshot(collection(db, 'sites'), snap => {
    const box = $('sites'), sel = $('msite'), keep = sel.value; box.replaceChildren(); sel.replaceChildren();
    snap.forEach(d => { const s = d.data(); const r = el('div', null, 'row');
      r.append(el('b', `${s.name || d.id} (${d.id})`), el('span', s.callback_url || '', 'mut'));
      const b = el('button', 'حذف'); b.onclick = async () => { if (confirm('حذف المشروع؟ مفاتيحه هتتوقف.')) await api('/api/admin/site', { id: d.id, remove: true }); }; r.append(b); box.append(r);
      const o = el('option', d.id); o.value = d.id; sel.append(o); });
    if (keep) sel.value = keep;
    if (!snap.size) box.textContent = 'مفيش مشاريع. سجّل واحد تحت.';
  }));

  unsubs.push(onSnapshot(query(collection(db, 'events'), orderBy('ts', 'desc'), limit(40)), snap => {
    const box = $('events'); box.replaceChildren();
    snap.forEach(d => { const e = d.data(); const r = el('div', null, 'row');
      r.append(el('span', e.type === 'rejected' ? `رفض: ${e.reason}` : e.type, e.type === 'rejected' ? 'bad' : 'ok'), el('span', e.snippet || e.site_id || '', 'mut'), el('span', tm(e.ts), 'mut')); box.append(r); });
    if (!snap.size) box.textContent = 'مفيش أحداث لسه';
  }));
});

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInWithCustomToken, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, query, orderBy, limit, where, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const cfg = await fetch('/api/config').then(r => r.json()).catch(() => ({}));
const app = initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId }), auth = getAuth(app), db = getFirestore(app);
const $ = id => document.getElementById(id);
const el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const money = c => ((c || 0) / 100).toFixed(2), tm = ms => ms ? new Date(ms).toLocaleString('ar-EG') : '-';
const H = { 'content-type': 'application/json', 'x-pay-hub': '1' };
const api = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return r.json().catch(() => ({ error: 'bad_response' })); };
const errs = { bad_credentials: 'كلمة السر غلط', locked: 'محاولات كتير. جرّب بعد 15 دقيقة', bad_setup_key: 'مفتاح التأسيس غلط', weak_password: 'كلمة السر لازم 10 حروف على الأقل', already_setup: 'كلمة السر اتعملت قبل كده',
  bad_wallet: 'رقم المحفظة غلط', bad_domain: 'دومين الإيميل غلط (مثال: vodafone.com.eg)', bad_request: 'بيانات ناقصة أو غلط', bad_id: 'المعرّف إنجليزي صغير وأرقام وشرطة بس', exists: 'المعرّف مستخدم قبل كده', unknown_project: 'المشروع مش موجود',
  bad_callback_url: 'رابط الاستقبال لازم يبدأ بـ https://', bad_plan_key: 'اسم الباقة غير صالح', bad_price: 'السعر لازم رقم أكبر من صفر', bad_limits: 'حدد أيام أو عدد طلبات (واحد منهم على الأقل أكبر من صفر)' };
const er = r => errs[r.error] || ('خطأ: ' + (r.error || 'فشل'));

const rnd = () => Math.random().toString(36).slice(2, 6);
const slugOf = (txt, pre) => { const x = String(txt || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30); return x.length >= 2 ? x : pre + '-' + rnd(); };
const planBody = (name, price, days, reqs) => ({ plan: slugOf(name, 'plan').slice(0, 30) || 'plan-' + rnd(), label: String(name || '').trim(), price_egp: Number(price), days: Number(days || 0), requests: Number(reqs || 0) });
const planText = p => [p.days ? p.days + ' يوم' : '', p.requests ? p.requests + ' طلب' : ''].filter(Boolean).join(' + ') || '-';

// ---------- الدخول ----------
async function enter(token) {
  if (!token) { const r = await fetch('/api/auth/token', { headers: { 'x-pay-hub': '1' } }); if (!r.ok) return false; token = (await r.json()).token; }
  try { await signInWithCustomToken(auth, token); return true; }
  catch (e) {
    $('login').hidden = false; $('loginBox').hidden = false; $('setupBox').hidden = true;
    $('err').textContent = 'تعذّر الاتصال بـ Firebase. راجع المتغيرات FIREBASE_API_KEY و FIREBASE_AUTH_DOMAIN و FIREBASE_PROJECT_ID في Cloudflare (' + (e.code || 'error') + ')';
    return false;
  }
}
$('go').onclick = async () => { $('err').textContent = ''; const r = await api('/api/auth/login', { password: $('lp').value }); if (r.ok) { $('lp').value = ''; await enter(r.token); } else $('err').textContent = er(r); };
$('dosetup').onclick = async () => {
  $('err').textContent = '';
  if ($('sp1').value !== $('sp2').value) { $('err').textContent = 'كلمتين السر مش متطابقين'; return; }
  const r = await api('/api/auth/setup', { password: $('sp1').value, setup_key: $('skey').value });
  if (r.ok) { $('sp1').value = $('sp2').value = $('skey').value = ''; await enter(r.token); } else $('err').textContent = er(r);
};
$('out').onclick = async () => { await api('/api/auth/logout', {}); await signOut(auth); location.reload(); };
$('cpw').onclick = async () => { const r = await api('/api/auth/password', { old_password: $('op').value, new_password: $('np').value }); $('cres').textContent = r.ok ? 'اتغيرت' : er(r); if (r.ok) { $('op').value = $('np').value = ''; } };

// ---------- الحالة ----------
let cur = null, sites = {}, stats = {}, global = [], scoped = [];
const stop = list => { list.forEach(f => f()); list.length = 0; };
const keysShow = (box, r, title) => { box.replaceChildren(); if (!r.ok) { box.textContent = er(r); return; } box.append(el('div', title, 'warn'), el('pre', 'API_KEY = ' + r.api_key + '\nCALLBACK_SECRET = ' + r.callback_secret)); };

// ---------- مشروع جديد ----------
$('newbtn').onclick = () => { $('newForm').hidden = !$('newForm').hidden; };
$('ncreate').onclick = async () => {
  const name = $('nname').value.trim();
  const id = slugOf($('nid').value || name, 'proj');
  const r = await api('/api/admin/site', { id, name: name || id, callback_url: $('ncb').value.trim(), ...planBody($('npl').value, $('npr').value, $('ndy').value, $('nrq').value) });
  keysShow($('nres'), r, 'اتعمل المشروع. احفظ القيم دي دلوقتي (مش هتظهر تاني)، وأضف له محفظة من تحت:');
  if (r.ok) { cur = id; }
};

function renderSites() {
  const sel = $('proj'); sel.replaceChildren();
  const ids = Object.keys(sites).sort();
  ids.forEach(id => { const o = el('option', sites[id].name || id); o.value = id; sel.append(o); });
  $('empty').hidden = ids.length > 0; $('area').hidden = !ids.length;
  if (!ids.length) { cur = null; stop(scoped); return; }
  if (!cur || !sites[cur]) cur = ids[0];
  sel.value = cur; selectProject(cur, true);
}
$('proj').onchange = () => selectProject($('proj').value, false);

let shown = null;
function selectProject(id, soft) {
  cur = id;
  if (shown !== id) {
    shown = id; stop(scoped); $('keybox').replaceChildren(); $('nres').replaceChildren();
    scoped.push(onSnapshot(query(collection(db, 'providers'), where('site_id', '==', id)), snap => {
      const box = $('providers'); box.replaceChildren();
      snap.forEach(d => { const p = d.data(); const r = el('div', null, 'r w');
        r.append(el('b', p.name || p.key), el('span', p.wallet_number, 'ltr'), el('span', p.email_domains || 'بدون دومين إيميل', 'mut ltr'));
        const b = el('button', 'حذف'); b.onclick = async () => { if (confirm('حذف المحفظة دي؟')) await api('/api/admin/provider', { site_id: id, id: p.key, remove: true }); }; r.append(b); box.append(r); });
      if (!snap.size) { box.textContent = 'مفيش محافظ في المشروع ده. من غير محفظة مش هينفع تنشئ طلبات دفع.'; box.className = 'warn'; } else box.className = 'mut';
    }));
    scoped.push(onSnapshot(query(collection(db, 'plans'), where('site_id', '==', id)), snap => {
      const box = $('plans'); box.replaceChildren();
      snap.forEach(d => { const p = d.data(); const r = el('div', null, 'r pl'); r.append(el('span', p.label || p.plan), el('span', `${money(p.price_cents)} جنيه · ${planText(p)}`, 'mut'));
        const b = el('button', 'حذف'); b.onclick = async () => { if (confirm('حذف الباقة؟')) await api('/api/admin/site', { action: 'plan_remove', site_id: id, plan: p.plan }); }; r.append(b); box.append(r); });
      if (!snap.size) box.textContent = 'مفيش باقات.';
    }));
    scoped.push(onSnapshot(query(collection(db, 'orders'), where('site_id', '==', id), limit(100)), snap => {
      const box = $('orders'); box.replaceChildren(); const now = Date.now();
      const rows = []; snap.forEach(d => rows.push({ id: d.id, ...d.data() })); rows.sort((a, b) => b.created_at - a.created_at);
      if (rows.length) { const hd = el('div', null, 'r h'); ['العميل · الباقة', 'المبلغ', 'من دفع · عن طريق', 'الحالة', 'الموقع', ''].forEach(t => hd.append(el('span', t))); box.append(hd); }
      rows.forEach(o => {
        const st = o.status === 'pending' && o.expires_at < now ? 'expired' : o.status;
        const r = el('div', null, 'r');
        const c1 = el('span'); c1.append(el('b', o.customer_ref), document.createTextNode(' · ' + o.plan), el('div', tm(o.paid_at || o.created_at), 'mut'));
        const c3 = el('span'); if (st === 'paid') { c3.append(el('span', o.payer || 'غير معروف', 'ltr'), el('div', o.provider || '-', 'mut')); } else c3.append(el('span', st === 'pending' ? 'بانتظار الدفع' : '-', 'mut'));
        const c4 = el('span'); c4.append(el('span', st === 'paid' ? 'مدفوع' : st === 'pending' ? 'معلّق' : 'منتهي', st === 'paid' ? 'pill ok' : st === 'pending' ? 'pill warn' : 'pill'));
        const c5 = el('span', st === 'paid' ? (o.callback_ok ? 'اتبلّغ ✓' : 'ماردّش ✗') : '-', st === 'paid' ? (o.callback_ok ? 'ok' : 'bad') : 'mut');
        const c6 = el('span');
        if (st === 'paid' && !o.callback_ok) { const b = el('button', 'إعادة إرسال'); b.onclick = async () => { b.disabled = true; const x = await api('/api/admin/resend', { order_id: o.id }); b.textContent = x.ok ? 'تم' : 'فشل'; }; c6.append(b); }
        else if (st === 'pending' || st === 'expired') { const b = el('button', 'تأكيد يدوي'); b.onclick = async () => { if (confirm('أكدت إن الفلوس وصلت فعلاً؟')) { b.disabled = true; const x = await api('/api/admin/approve', { order_id: o.id }); b.textContent = x.ok ? 'تم' : 'فشل'; } }; c6.append(b); }
        r.append(c1, el('b', money(o.amount_cents)), c3, c4, c5, c6); box.append(r);
      });
      if (!rows.length) box.textContent = 'مفيش طلبات لسه.';
    }));
  }
  renderSummary();
}
function renderSummary() {
  if (!cur) return;
  const s = stats[cur] || {}, month = new Date().toISOString().slice(0, 7);
  $('stTotal').textContent = money(s.total_cents) + ' جنيه'; $('stMonth').textContent = money(s.month === month ? s.month_cents : 0) + ' جنيه';
  $('stCount').textContent = String(s.count || 0); $('stLast').textContent = tm(s.last_paid_at);
  if (document.activeElement !== $('cbin')) $('cbin').value = sites[cur]?.callback_url || '';
}

// ---------- أزرار المشروع ----------
$('cbsave').onclick = async () => { const r = await api('/api/admin/site', { action: 'callback', site_id: cur, callback_url: $('cbin').value.trim() }); $('keybox').textContent = r.ok ? 'اتحفظ' : er(r); };
$('rotate').onclick = async () => { if (confirm('المفتاح القديم هيقف فوراً. متأكد؟')) keysShow($('keybox'), await api('/api/admin/site', { action: 'rotate', site_id: cur }), 'المفاتيح الجديدة (احفظهم دلوقتي):'); };
$('delproj').onclick = async () => { if (confirm('حذف المشروع بمحافظه وباقاته؟ مفاتيحه هتوقف.') && confirm('متأكد؟')) { await api('/api/admin/site', { id: cur, remove: true }); cur = null; shown = null; } };
$('wadd').onclick = async () => {
  const r = await api('/api/admin/provider', { site_id: cur, id: 'w' + Date.now().toString(36), name: $('wname').value, wallet_number: $('wnum').value, email_domains: $('wdom').value, senders: $('wsnd').value });
  $('wres').textContent = r.ok ? 'اتضافت' : er(r); if (r.ok) $('wname').value = $('wnum').value = $('wdom').value = $('wsnd').value = '';
};
$('pladd').onclick = async () => {
  const r = await api('/api/admin/site', { action: 'plan', site_id: cur, ...planBody($('plname').value, $('plpr').value, $('pldy').value, $('plrq').value) });
  $('plres').textContent = r.ok ? 'اتضافت' : er(r); if (r.ok) $('plname').value = $('plpr').value = $('pldy').value = $('plrq').value = '';
};
$('msend').onclick = async () => { const r = await api('/api/admin/message', { site_id: cur, text: $('mtext').value }); $('mres').textContent = r.ok ? 'اتبعتت' : 'فشل'; if (r.ok) $('mtext').value = ''; };

// ---------- بدء التشغيل ----------
(async () => {
  if (!cfg.apiKey || !cfg.projectId) { $('login').hidden = false; $('setupBox').hidden = true; $('loginBox').hidden = true; $('err').textContent = 'ناقص في Cloudflare: ' + [!cfg.apiKey && 'FIREBASE_API_KEY', !cfg.projectId && 'FIREBASE_PROJECT_ID'].filter(Boolean).join(' و ') + '. أضفه واعمل Redeploy.'; return; }
  const st = await fetch('/api/auth/status').then(r => r.json()).catch(() => ({}));
  if (!st.loggedIn) { await signOut(auth).catch(() => {}); $('login').hidden = false; $('setupBox').hidden = !!st.initialized; $('loginBox').hidden = !st.initialized; }
  else if (!await enter()) { $('login').hidden = false; $('loginBox').hidden = false; }
})();

onAuthStateChanged(auth, u => {
  stop(global); stop(scoped); shown = null;
  $('app').hidden = !u; if (u) $('login').hidden = true; if (!u) return;
  global.push(onSnapshot(collection(db, 'sites'), snap => { sites = {}; snap.forEach(d => { sites[d.id] = d.data(); }); renderSites(); }));
  global.push(onSnapshot(collection(db, 'stats'), snap => { stats = {}; snap.forEach(d => { stats[d.id] = d.data(); }); renderSummary(); }));
  global.push(onSnapshot(query(collection(db, 'events'), orderBy('ts', 'desc'), limit(60)), snap => {
    const box = $('events'); box.replaceChildren(); let n = 0;
    snap.forEach(d => { const e = d.data();
      if (e.type !== 'rejected' && e.type !== 'callback_failed') return; n++;
      const r = el('div', null, 'row');
      r.append(el('span', e.type === 'rejected' ? `رفض: ${e.reason}` : 'إشعار الموقع فشل', 'bad'), el('span', e.snippet || e.site_id || '', 'mut'), el('span', tm(e.ts), 'mut')); box.append(r); });
    if (!n) box.textContent = 'مفيش حاجة تستاهل المراجعة.';
  }));
});

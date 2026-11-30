// الصق إعدادات مشروعك من Firebase Console > Project settings > Your apps (Web)
const firebaseConfig = { apiKey: "PUT", authDomain: "PUT.firebaseapp.com", projectId: "PUT" };
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, query, orderBy, limit, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
const $ = id => document.getElementById(id); let unsubs = [];
const el = (t, txt, cls) => { const e = document.createElement(t); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const money = c => (c / 100).toFixed(2), tm = ms => new Date(ms).toLocaleString('ar-EG');
const api = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await auth.currentUser.getIdToken() }, body: JSON.stringify(body) }); return r.json(); };

$('go').onclick = async () => { $('err').textContent = ''; try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { $('err').textContent = 'فشل الدخول'; } };
$('out').onclick = () => signOut(auth);
$('msend').onclick = async () => { const r = await api('/api/admin/message', { site_id: $('msite').value, text: $('mtext').value }); $('mres').textContent = r.ok ? 'اتبعتت' : 'فشل'; if (r.ok) $('mtext').value = ''; };

onAuthStateChanged(auth, u => {
  unsubs.forEach(f => f()); unsubs = [];
  $('login').hidden = !!u; $('app').hidden = !u; if (!u) return;
  unsubs.push(onSnapshot(query(collection(db, 'orders'), orderBy('created_at', 'desc'), limit(60)), snap => {
    const box = $('orders'), pj = $('projects'), sel = $('msite'); box.replaceChildren(); pj.replaceChildren();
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
    const keep = sel.value; sel.replaceChildren(); Object.keys(sites).forEach(k => { const o = el('option', k); o.value = k; sel.append(o); }); if (keep) sel.value = keep;
    Object.entries(sites).forEach(([k, s]) => { const r = el('div', null, 'row'); r.append(el('b', k), el('span', `مدفوع ${s.paid} · معلّق ${s.pending} · ${money(s.sum)} جنيه`)); pj.append(r); });
    if (!snap.size) box.textContent = 'مفيش طلبات لسه';
  }));
  unsubs.push(onSnapshot(query(collection(db, 'events'), orderBy('ts', 'desc'), limit(40)), snap => {
    const box = $('events'); box.replaceChildren();
    snap.forEach(d => { const e = d.data(); const r = el('div', null, 'row');
      r.append(el('span', e.type === 'rejected' ? `رفض: ${e.reason}` : e.type, e.type === 'rejected' ? 'bad' : 'ok'), el('span', e.snippet || e.site_id || '', 'mut'), el('span', tm(e.ts), 'mut')); box.append(r); });
    if (!snap.size) box.textContent = 'مفيش أحداث لسه';
  }));
});

const id = new URLSearchParams(location.search).get('id') || '';
const $ = x => document.getElementById(x); let exp = 0, done = false, shown = false;
function showMethods(ms) {
  if (shown || !ms || !ms.length) return; shown = true;
  ms.forEach(m => {
    const r = document.createElement('div'); r.className = 'm';
    const l = document.createElement('div');
    if (m.name) { const n = document.createElement('div'); n.className = 'mut'; n.textContent = m.name; l.append(n); }
    const w = document.createElement('div'); w.className = 'num'; w.textContent = m.wallet; l.append(w);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'نسخ';
    b.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(m.wallet); b.textContent = 'تم'; };
    r.append(l, b); $('methods').append(r);
  });
}
const setSt = (txt, cls) => { $('st').textContent = txt; $('wait').className = 'wait ' + (cls || ''); };
async function tick() {
  if (done) return;
  try {
    const r = await fetch('/api/checkout?id=' + encodeURIComponent(id));
    if (!r.ok) { setSt('طلب غير موجود', 'bad'); done = true; return; }
    const d = await r.json(); exp = d.expires_at;
    $('amt').textContent = d.amount + ' EGP'; $('pj').textContent = d.project || ''; $('plan').textContent = d.plan ? 'الباقة: ' + d.plan : ''; showMethods(d.methods);
    if (d.status === 'paid') { done = true; setSt('تم الدفع بنجاح', 'done');
      if (d.return_url && /^https:\/\//.test(d.return_url)) setTimeout(() => location.href = d.return_url, 2000); return; }
    if (d.status === 'expired') { done = true; setSt('انتهت المهلة، ابدأ طلب جديد', 'bad'); return; }
  } catch (e) {}
  setTimeout(tick, 2000);
}
setInterval(() => { if (done || !exp) return; const s = Math.max(0, Math.floor((exp - Date.now()) / 1000)); $('t').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 500);
tick();

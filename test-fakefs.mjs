// محاكي Firestore REST (الجزء اللي بنستخدمه) لاختبار المنطق من غير إنترنت: get/create/patch(mask+precondition)/delete/runQuery
import { toFields, fromFields } from './src/firebase.js';
export function installFakeFs(extra) {
  const callbacks = []; const docs = new Map(); let clock = Date.now(); const real = globalThis.fetch; const log = [];
  const tick = () => new Date(++clock).toISOString();
  const R = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  const view = (k, d) => ({ name: 'projects/p/databases/(default)/documents/' + k, fields: toFields(d.data), updateTime: d.t });
  globalThis.fetch = async (u, o = {}) => {
    u = String(u);
    if (extra) { const r = await extra(u, o); if (r) return r; }
    if (u.includes('oauth2.googleapis.com')) return R({ access_token: 'T', expires_in: 3600 });
    if (!u.includes('firestore.googleapis.com')) { callbacks.push({ u, h: o.headers, b: o.body }); return new Response('ok'); }
    const url = new URL(u); const tail = url.pathname.split('/documents')[1] || '';
    const method = o.method || 'GET'; const body = o.body ? JSON.parse(o.body) : null;
    if (tail.startsWith(':runQuery')) {
      const q = body.structuredQuery, col = q.from[0].collectionId;
      const fl = q.where.compositeFilter ? q.where.compositeFilter.filters : [q.where];
      const out = [];
      for (const [k, d] of docs) {
        if (k.split('/').length !== 2 || k.split('/')[0] !== col) continue;
        if (!fl.every(f => { const want = fromFields({ x: f.fieldFilter.value }).x; return d.data[f.fieldFilter.field.fieldPath] === want; })) continue;
        out.push({ document: view(k, d) }); if (out.length >= q.limit) break;
      }
      return R(out.length ? out : [{ readTime: 'now' }]);
    }
    const path = tail.split('/').filter(Boolean).map(decodeURIComponent).join('/');
    log.push(method + ' ' + path);
    if (method === 'GET') { const d = docs.get(path); return d ? R(view(path, d)) : R({ error: 'nf' }, 404); }
    if (method === 'DELETE') { docs.delete(path); return R({}); }
    if (method === 'POST') {
      const id = url.searchParams.get('documentId') || crypto.randomUUID(); const k = path + '/' + id;
      if (docs.has(k)) return R({ error: 'exists' }, 409);
      docs.set(k, { data: fromFields(body.fields), t: tick() }); return R(view(k, docs.get(k)));
    }
    if (method === 'PATCH') {
      const d = docs.get(path); const masks = url.searchParams.getAll('updateMask.fieldPaths');
      const ut = url.searchParams.get('currentDocument.updateTime'), ex = url.searchParams.get('currentDocument.exists');
      if (ut && (!d || d.t !== ut)) return R({ error: 'precondition' }, 400);
      if (ex === 'true' && !d) return R({ error: 'nf' }, 404);
      const nd = fromFields(body.fields);
      const data = masks.length ? { ...(d?.data || {}), ...Object.fromEntries(masks.map(m => [m, nd[m]])) } : nd;
      docs.set(path, { data, t: tick() }); return R(view(path, docs.get(path)));
    }
    return R({}, 500);
  };
  return { docs, log, callbacks, seed: (p, o) => docs.set(p, { data: o, t: tick() }), get: p => docs.get(p)?.data, restore: () => { globalThis.fetch = real; } };
}

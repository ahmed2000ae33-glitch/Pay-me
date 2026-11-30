// أي خطأ داخلي بيرجع كود واضح بدل صفحة Cloudflare 1101 (بيساعد في معرفة المشكلة)
export async function onRequest({ next }) {
  try { return await next(); }
  catch (e) {
    const m = String((e && e.message) || '');
    const code = /^(fs_|firestore_)/.test(m) ? m : 'internal';
    return new Response(JSON.stringify({ error: 'server_error', code }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
}

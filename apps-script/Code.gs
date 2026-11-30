// يتحط في script.google.com داخل نفس حساب Gmail المخصص لإشعارات الدفع.
// 1) Project Settings > Script properties: HUB_URL (https://.../api/webhook) و WEBHOOK_SECRET
// 2) دومينات الشركات بتتسحب تلقائياً من لوحة التحكم (طرق الدفع)، مفيش حاجة تتكتب هنا.
// 3) شغّل setup() مرة واحدة ووافق على الصلاحيات.

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('poll').timeBased().everyMinutes(1).create();
}

function domains_(hub, secret) {
  const r = UrlFetchApp.fetch(hub.replace(/\/api\/webhook$/, '') + '/api/domains', { headers: { 'x-webhook-secret': secret }, muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? (JSON.parse(r.getContentText()).domains || []) : [];
}

function poll() {
  const props = PropertiesService.getScriptProperties();
  const hub = props.getProperty('HUB_URL'), secret = props.getProperty('WEBHOOK_SECRET');
  const doms = domains_(hub, secret);
  if (!doms.length) return;
  const label = GmailApp.getUserLabelByName('paid-sent') || GmailApp.createLabel('paid-sent');
  const q = 'newer_than:2d -label:paid-sent (' + doms.map(d => 'from:' + d).join(' OR ') + ')';
  GmailApp.search(q, 0, 20).forEach(thread => {
    thread.getMessages().forEach(msg => {
      const raw = msg.getRawContent();
      const hdr = (raw.split(/\r?\n\r?\n/)[0] || '').replace(/\r?\n[ \t]+/g, ' ');
      const auth = (hdr.match(/^Authentication-Results:.*$/gim) || []).join(' ');
      const dkim = /dkim=pass/i.test(auth);
      const dm = auth.match(/dmarc=pass[^;]*header\.from=([^\s;]+)/i);
      const fromDomain = dm ? dm[1].toLowerCase() : '';
      const res = UrlFetchApp.fetch(hub, {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'x-webhook-secret': secret },
        payload: JSON.stringify({
          channel: 'email', dkim: dkim && !!dm, from_domain: fromDomain,
          sender: fromDomain, message: msg.getSubject() + ' ' + msg.getPlainBody().slice(0, 2000),
        }),
      });
      if (res.getResponseCode() === 200) thread.addLabel(label); // 200 = اتعالجت (مقبولة أو مرفوضة ومسجّلة)
    });
  });
}

// يتحط في script.google.com داخل نفس حساب Gmail المخصص لإشعارات الدفع.
// 1) Project Settings > Script properties: HUB_URL (https://.../api/webhook) و WEBHOOK_SECRET
// 2) عدّل DOMAINS لدومينات الشركات الرسمية (نفس ALLOWED_EMAIL_DOMAINS في الـ Hub)
// 3) شغّل setup() مرة واحدة ووافق على الصلاحيات.
const DOMAINS = ['example-wallet.com', 'example-bank.com'];

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('poll').timeBased().everyMinutes(1).create();
}

function poll() {
  const props = PropertiesService.getScriptProperties();
  const hub = props.getProperty('HUB_URL'), secret = props.getProperty('WEBHOOK_SECRET');
  const label = GmailApp.getUserLabelByName('paid-sent') || GmailApp.createLabel('paid-sent');
  const q = 'newer_than:2d -label:paid-sent (' + DOMAINS.map(d => 'from:' + d).join(' OR ') + ')';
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

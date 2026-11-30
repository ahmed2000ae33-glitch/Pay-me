# pay-hub — بوابة اشتراكات مجانية (Cloudflare Pages + D1)

## التركيب (كله مجاني)
1. `npm i -g wrangler && wrangler login`
2. `wrangler d1 create paydb` ← انسخ الـ database_id في `wrangler.toml`
3. عدّل في `wrangler.toml`: `WALLET_NUMBER` و `ALLOWED_SENDERS` (اسم المرسل اللي بيظهر على موبايلك لرسائل المحفظة)
4. `wrangler d1 execute paydb --remote --file=schema.sql`
5. ولّد مفتاح للموقع: `openssl rand -hex 24` ، واحسب hash: `echo -n "المفتاح" | sha256sum`
   حطه مكان API_KEY_HASH في `seed.sql` (وغيّر CALLBACK_SECRET والرابط) ثم:
   `wrangler d1 execute paydb --remote --file=seed.sql`
6. `wrangler pages deploy public --project-name pay-hub`
7. `wrangler pages secret put WEBHOOK_SECRET --project-name pay-hub` (قيمة عشوائية طويلة)

## موبايل الاستقبال
تطبيق SMS Forwarder أو MacroDroid: عند وصول رسالة من مرسل المحفظة، ابعت POST إلى
`https://pay-hub.pages.dev/api/webhook` بالهيدر `x-webhook-secret: <السر>` وجسم JSON:
`{"sender":"<المرسل>","message":"<نص الرسالة>"}`

## اختبار يدوي
```
curl -X POST https://pay-hub.pages.dev/api/orders -H "x-api-key: KEY" -H "content-type: application/json" -d '{"customer_ref":"user42","plan":"monthly"}'
curl -X POST https://pay-hub.pages.dev/api/webhook -H "x-webhook-secret: SECRET" -H "content-type: application/json" -d '{"sender":"VF-Cash","message":"تم استلام مبلغ 200.37 جنيه رقم العملية: AB12CD34EF"}'
```

## استقبال التفعيل في موقعك (مثال Pages Function)
```js
// functions/api/pay-callback.js
export async function onRequestPost({ request, env }) {
  const body = await request.text();
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.CALLBACK_SECRET), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if (sig !== request.headers.get('x-signature')) return new Response('bad', {status:401});
  const e = JSON.parse(body); // e.customer_ref, e.ends_at -> فعّل الاشتراك عندك
  return new Response('ok');
}
```

## التحقق من الرصيد (الأمان الحقيقي)
- الموبايل يبعت الرصيد الفعلي من كود USSD بتاع المحفظة (قناة الشبكة، مينفعش تتزوّر برسالة).
- ماكرو على Tasker/MacroDroid: **عند وصول رسالة من المرسل** ← نفّذ USSD الرصيد ← ابعت POST لـ `/api/webhook`
  بجسم `{"sender":"..","message":"..","balance":<الرصيد من USSD>}`.
- ماكرو تاني كل 5 دقايق يبعت `{"balance":<الرصيد>}` لـ `/api/balance` (يهيّئ ويحدّث بعد أي سحب).
- لو مفيش USSD: الـ Hub يقبل رصيد الرسالة نفسها بشرط يطابق (الرصيد المعروف + المبلغ) بالمللي. أضعف، لكنه شغال.
- `REQUIRE_BALANCE="0"` في wrangler.toml يلغي التحقق (غير مفضّل).
- بعد أي سحب/تحويل منك: ابعت `/api/balance` بـ `{"balance":X,"reset":true}`.

## السرعة
الزمن الكلي تقريباً 5-15 ثانية (وصول الرسالة + USSD + الـ Hub). في صفحة الدفع اعمل polling على `/api/status` كل ثانيتين.

## لوحة التحكم (Firebase Spark المجاني)
1. console.firebase.google.com ← Create project (من غير Analytics) ← Build > Firestore Database (Production mode).
2. Authentication > Sign-in method: فعّل **Google** بس. فعّل التحقق بخطوتين على حساب Google بتاعك (ده بيحمي اللوحة). سجّل دخول مرة من اللوحة وخد الـ UID من تبويب Users.
3. انسخ الـ UID بتاعك من تبويب Users، وحطه في `firestore.rules` (مكان PUT_YOUR_UID_HERE) وفي `OWNER_UID` في wrangler.toml، ثم Publish للقواعد من تبويب Rules.
4. Project settings > Service accounts > Generate new private key. محتوى الملف:
   `wrangler pages secret put FIREBASE_SA --project-name pay-hub` (الصق الـ JSON كله).
   وحط `FIREBASE_PROJECT_ID` في wrangler.toml.
5. Project settings > Your apps > Web: انسخ الـ config والصقه في أول `public/dashboard.html`.
6. Authentication > Settings > Authorized domains: أضف `pay-hub.pages.dev`.
7. أعد النشر: `wrangler pages deploy public --project-name pay-hub` ثم افتح `/dashboard.html`.

## رسائل المشاريع
اللوحة ترسل رسالة لمشروع، والمشروع يسحبها بمفتاحه: `GET /api/messages` (هيدر `x-api-key`) ويعرضها جوه موقعه.

## الأمان (قبل ما تشغّل فعلياً)
- [ ] `WEBHOOK_SECRET` و API keys: عشوائية 32+ حرف (`openssl rand -hex 32`). غيّرها لو اتسربت.
- [ ] تحقق بخطوتين على حساب Google للوحة، وعلى Gmail المخصص للإشعارات.
- [ ] Gmail المخصص: استخدمه للإشعارات بس، ومتعملوش Forward من إيميلك الشخصي.
- [ ] Cloudflare > Security > WAF > Rate limiting: قاعدة مجانية على `/api/*` (مثلاً 60 طلب/دقيقة للـ IP).
- [ ] `ALLOWED_SENDERS` و `ALLOWED_EMAIL_DOMAINS`: دومينات الشركات الفعلية بس.
- [ ] D1 بيحتفظ بنسخ Time Travel تلقائياً (30 يوم) للاسترجاع.
- [ ] راجع قائمة `unmatched` واللوحة يومياً أول أسبوعين.

## اللي النظام بيمنعه
| التهديد | الحماية |
|---|---|
| رسالة/إيميل مزوّر | مرسل مسموح + DKIM/DMARC أو رصيد متحقق |
| نص حر جوه إشعار حقيقي (ملاحظة تحويل) | أي إشعار فيه أكتر من مبلغ بيروح للمراجعة |
| إعادة نفس الإشعار | رقم عملية فريد |
| دفع بمبلغ غلط/زيادة | مطابقة بالمليم، غير كده مراجعة |
| دخول للوحة | Google + 2FA + التحقق من التوقيع و UID في الـ Worker + قواعد Firestore |
| XSS/Clickjacking | CSP صارم، عرض نصوص عادية، `X-Frame-Options` |
| Open Redirect | رابط العودة https ونفس دومين موقعك |
| استنزاف الطلبات | طلب معلّق واحد لكل عميل/باقة وحد 80 معلّق لكل موقع |

## حدود لازم تعرفها
- أمان الإيميل مبني على إنه من دومين الشركة نفسه وبتوقيع صحيح. لازم أضبط القارئ على صيغة إيميلاتهم الحقيقية، فابعتلي نموذج.
- أي حاجة مش متأكد منها النظام بيرفضها ويحوّلها لمراجعتك. ده مقصود، والتكلفة بعض الدفعات الحقيقية هتحتاج تأكيد يدوي.
- ماقدرتش أجرّب الربط الفعلي مع Gmail وFirebase وCloudflare من هنا.

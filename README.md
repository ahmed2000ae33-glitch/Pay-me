# pay-hub — بوابة اشتراكات خاصة (Cloudflare Pages + Firebase Firestore) — مجاني

قاعدة البيانات الوحيدة: **Firebase Firestore**. مفيش D1 ولا سيرفر ولا موبايل.

## 1) Firebase (مرة واحدة)
1. console.firebase.google.com ← Create project (من غير Analytics).
2. Build ← **Firestore Database** ← Create database (Production mode، أي منطقة).
3. Build ← **Authentication** ← Sign-in method ← فعّل **Google**. فعّل التحقق بخطوتين على حساب Google بتاعك.
4. Project settings ← Your apps ← Web: انسخ `apiKey` و`authDomain` و`projectId` والصقهم في أول `public/dashboard.js`.
5. Project settings ← **Service accounts** ← Generate new private key (ملف JSON: سر، مايترفعش على GitHub).
6. Authentication ← Settings ← Authorized domains: أضف `اسم-مشروعك.pages.dev`.
7. بعد أول دخول للوحة، خد الـ UID من Authentication ← Users، وحطه في `firestore.rules` (مكان PUT_YOUR_UID_HERE)، وفي Firestore ← Rules اعمل Publish.

## 2) GitHub + Cloudflare Pages
- ارفع المشروع على ريبو **Private**.
- Cloudflare ← Workers & Pages ← Create ← Pages ← Connect to Git:
  Build command: فاضي · Build output directory: `public` · Production branch: `main`
- عدّل في `wrangler.toml` قسم `[vars]`: `WALLET_NUMBER` و`ALLOWED_EMAIL_DOMAINS` و`ALLOWED_SENDERS` و`FIREBASE_PROJECT_ID` و`OWNER_UID`.
- Settings ← Variables and Secrets ← أضف كـ **Secret**:
  - `WEBHOOK_SECRET` = نص عشوائي طويل (`openssl rand -hex 32`)
  - `FIREBASE_SA` = محتوى ملف JSON بتاع الـ Service Account كامل
- Redeploy بعد أي تغيير في المتغيرات.

## 3) تسجيل موقع (لكل مشروع)
من جهازك (Node 22+) داخل مجلد المشروع:
```
FIREBASE_SA="$(cat service-account.json)" FIREBASE_PROJECT_ID=xxx \
node seed.mjs site1 "اسم الموقع" https://site1.pages.dev/api/pay-callback monthly 200 30
```
(المعرّف، الاسم، رابط الـ callback، اسم الباقة، السعر بالجنيه، الأيام). بيطبع `API_KEY` و`CALLBACK_SECRET`: احفظهم.

## 4) قراءة الإيميلات (بدون موبايل)
Gmail مخصص لإشعارات الدفع فقط، وحط إيميله في حسابات المحافظ/البنك. ثم script.google.com ← الصق `apps-script/Code.gs`:
- Script properties: `HUB_URL` = `https://اسم-مشروعك.pages.dev/api/webhook` و`WEBHOOK_SECRET` (نفس الـ Secret).
- عدّل `DOMAINS` لدومينات الشركات (نفس `ALLOWED_EMAIL_DOMAINS`) ثم شغّل `setup()` مرة.

## 5) ربط موقعك
```
POST /api/orders          هيدر x-api-key  جسم {"customer_ref":"user42","plan":"monthly","return_url":"https://site1.pages.dev/thanks"}
                          يرجّع checkout_url: حوّل العميل عليه. (اختياري: هيدر Idempotency-Key)
GET  /api/status?id=...   هيدر x-api-key
GET  /api/messages        هيدر x-api-key (رسائل اللوحة لمشروعك)
```
استقبال التفعيل في موقعك (`/api/pay-callback`):
```js
export async function onRequestPost({ request, env }) {
  const body = await request.text();
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.CALLBACK_SECRET), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if (sig !== request.headers.get('x-signature')) return new Response('bad', {status:401});
  const e = JSON.parse(body); // e.customer_ref و e.ends_at: فعّل الاشتراك عندك
  return new Response('ok');
}
```

## 6) اختبار بعد النشر
- `/api/checkout?id=test` يرجّع `{"error":"not_found"}` = الـ Hub شغال والاتصال بـ Firestore سليم.
- `/dashboard.html` ← دخول Google.
- `npm test` على جهازك يشغّل كل الاختبارات (Node 22+).

## (اختياري) موبايل USSD لتحقق الرصيد
`/api/balance` بجسم `{"balance":X}` يهيّئ baseline، و`/api/webhook` يقبل `balance` من USSD. من غير موبايل، الإيميل الموقّع (DKIM) هو الأساس والتأكيد اليدوي للباقي.

## حدود الاستخدام المجاني
Firestore Spark: 50 ألف قراءة و20 ألف كتابة يومياً. كل طلب جديد بيستهلك عشرات القراءات، فالمشروع مناسب لحد حوالي 500 طلب يومياً.

## الأمان (قبل التشغيل الفعلي)
- [ ] أسرار عشوائية طويلة، وتتغير لو اتسربت.
- [ ] تحقق بخطوتين على حساب Google للوحة وعلى Gmail المخصص.
- [ ] Gmail المخصص للإشعارات بس، بدون Forward من إيميلك الشخصي.
- [ ] Cloudflare ← Security ← WAF ← Rate limiting: قاعدة مجانية على `/api/*`.
- [ ] راجع `unmatched` واللوحة يومياً أول أسبوعين.

| التهديد | الحماية |
|---|---|
| إيميل/رسالة مزوّرة | مرسل مسموح + DKIM/DMARC، أو رصيد متحقق |
| نص حر جوه إشعار حقيقي | أي إشعار فيه أكتر من مبلغ بيروح للمراجعة |
| إعادة نفس الإشعار أو إشعارين متزامنين | رقم العملية = إنشاء ذري (اختبرت 3 طلبات متزامنة: تفعيل واحد) |
| دفع بمبلغ غلط | مطابقة بالمليم عبر قفل مبلغ ذري، غير كده مراجعة |
| انقطاع في نص التفعيل | إعادة الإشعار بتكمل التفعيل |
| دخول للوحة | Google + 2FA + تحقق من التوقيع و UID في الـ Worker + قواعد Firestore |
| XSS/Clickjacking/Open Redirect | CSP صارم، عرض نصوص عادية، رابط عودة https من دومين موقعك |

## حدود لازم تعرفها
- أمان الإيميل مبني على الدومين الرسمي وتوقيعه. لازم ضبط القارئ على صيغة إيميلاتهم الحقيقية.
- أي حاجة غير مؤكدة بتترفض وتروح لمراجعتك (مقصود).
- الاختبارات على محاكي Firestore، والربط الفعلي مع Firebase وGmail وCloudflare لسه محتاج تجربتك.

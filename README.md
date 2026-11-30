# pay-hub — بوابة اشتراكات خاصة (Cloudflare Pages + Firebase Firestore) — مجاني

قاعدة البيانات الوحيدة: **Firebase Firestore**. مفيش D1 ولا سيرفر ولا موبايل.

## 1) Firebase (مرة واحدة)
1. console.firebase.google.com ← Create project (من غير Analytics).
2. Build ← **Firestore Database** ← Create database (Production mode).
3. Build ← **Authentication** ← Sign-in method ← فعّل **Google**. فعّل التحقق بخطوتين على حساب Google بتاعك.
4. Project settings ← Your apps ← Web: الصق `apiKey` و`authDomain` و`projectId` في الملف `public/firebase-config.js` (ملف واحد، مبيتغيرش مع التحديثات).
5. Project settings ← **Service accounts** ← Generate new private key (ملف JSON: سر، مايترفعش على GitHub).
6. Authentication ← Settings ← Authorized domains: أضف `اسم-مشروعك.pages.dev`.
7. بعد أول دخول للوحة، خد الـ UID من Authentication ← Users، وحطه في `firestore.rules` (مكان PUT_YOUR_UID_HERE) وفي Firestore ← Rules اعمل Publish.

## 2) GitHub + Cloudflare Pages (كل المتغيرات من لوحة Cloudflare)
- ارفع المشروع على ريبو **Private**. **مفيش wrangler.toml** في المشروع عمداً، عشان كل المتغيرات تتعدل من لوحة Cloudflare.
- Cloudflare ← Workers & Pages ← Create ← Pages ← Connect to Git:
  Build command: فاضي · Build output directory: `public` · Production branch: `main`
- Settings ← Variables and Secrets (بيئة Production):

| الاسم | النوع | القيمة |
|---|---|---|
| `FIREBASE_PROJECT_ID` | نص | معرّف مشروع Firebase |
| `OWNER_UID` | نص | الـ UID بتاعك |
| `WEBHOOK_SECRET` | **Secret** | نص عشوائي طويل (`openssl rand -hex 32`) |
| `FIREBASE_SA` | **Secret** | محتوى ملف JSON بتاع الـ Service Account كامل |

- Redeploy بعد أي تغيير في المتغيرات.
- (اختياري، احتياطي فقط) `WALLET_NUMBER` و`ALLOWED_EMAIL_DOMAINS` و`ALLOWED_SENDERS`. المفروض تتدار من اللوحة بدلهم.

## 3) الإعدادات من جوه لوحة التحكم (زي البوابات الحقيقية)
افتح `/dashboard.html` وسجّل دخول بـ Google:
- **طرق الدفع:** أضف كل محفظة/بنك: الاسم، رقم الاستلام (أو عنوان إنستا باي)، ودومين إيميل الشركة الرسمي. العميل بيشوف الأرقام دي في صفحة الدفع، والـ Hub بيقبل الإيميلات من الدومينات دي بس.
- **المواقع:** سجّل كل مشروع (معرّف، رابط الـ callback، أول باقة وسعرها). اللوحة بتطبع `API_KEY` و`CALLBACK_SECRET` **مرة واحدة**: احفظهم.
- باقات إضافية: `POST /api/admin/plan` أو أعد التسجيل بنفس الطريقة. (بديل سطر الأوامر: `seed.mjs`).

## 4) قراءة الإيميلات (بدون موبايل)
Gmail مخصص لإشعارات الدفع فقط، وحط إيميله في حسابات المحافظ/البنك. ثم script.google.com ← الصق `apps-script/Code.gs`:
- Script properties: `HUB_URL` = `https://اسم-مشروعك.pages.dev/api/webhook` و`WEBHOOK_SECRET` (نفس الـ Secret).
- الدومينات بتتسحب تلقائياً من لوحة التحكم. شغّل `setup()` مرة.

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
- `/api/checkout?id=00000000-0000-4000-8000-000000000000` يرجّع `{"error":"not_found"}` = الـ Hub شغال والاتصال بـ Firestore سليم. لو رجع `server_error` فيه `code`: `firestore_not_configured` يعني `FIREBASE_SA` أو `FIREBASE_PROJECT_ID` ناقصين.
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

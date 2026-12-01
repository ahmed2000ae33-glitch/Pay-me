# pay-hub — بوابة اشتراكات خاصة (Cloudflare Pages + Firebase Firestore) — مجاني

قاعدة البيانات الوحيدة: **Firebase Firestore**. مفيش D1 ولا سيرفر ولا موبايل.

## 1) Firebase (مرة واحدة)
1. console.firebase.google.com ← Create project (من غير Analytics).
2. Build ← **Firestore Database** ← Create database (Production mode).
3. Build ← **Authentication** ← اضغط **Get started** (من غير ما تفعّل أي طريقة دخول. مش محتاج Google).
4. Project settings ← Your apps ← Web: انسخ `apiKey` و`authDomain` و`projectId` والصقهم في `public/firebase-config.js` (مكان النصوص العربي بين علامات التنصيص).
5. Project settings ← **Service accounts** ← Generate new private key (ملف JSON: سر، مايترفعش على GitHub).
6. Firestore ← **Rules**: الصق محتوى `firestore.rules` واضغط **Publish**. (مفيش UID تحطه: الدخول بكلمة سر.)

## 2) GitHub + Cloudflare Pages (كل المتغيرات من لوحة Cloudflare)
- ارفع المشروع على ريبو **Private**. **مفيش wrangler.toml** في المشروع عمداً، عشان كل المتغيرات تتعدل من لوحة Cloudflare.
- Cloudflare ← Workers & Pages ← Create ← Pages ← Connect to Git:
  Build command: فاضي · Build output directory: `public` · Production branch: `main`
- Settings ← Variables and Secrets (بيئة Production):

| الاسم | النوع | القيمة |
|---|---|---|
| `FIREBASE_PROJECT_ID` | نص | معرّف مشروع Firebase |
| `WEBHOOK_SECRET` | **Secret** | نص عشوائي طويل (`openssl rand -hex 32`) |
| `FIREBASE_SA` | **Secret** | محتوى ملف JSON بتاع الـ Service Account كامل |

- Redeploy بعد أي تغيير في المتغيرات. المتغيرات القديمة (`OWNER_UID` وغيره) تقدر تمسحها.

## 3) أول فتح للوحة: كلمة السر
افتح `/dashboard.html`. أول مرة هتظهر "أول تشغيل: اعمل كلمة سر":
- اكتب كلمة سر (10 حروف على الأقل، الأفضل جملة طويلة).
- مفتاح التأسيس = قيمة `WEBHOOK_SECRET` اللي حطيتها في Cloudflare (ده بيمنع أي حد غيرك يسبقك).
بعدها الدخول بكلمة السر بس. الجلسة 7 أيام، و5 محاولات غلط من نفس الجهاز بتقفل 15 دقيقة. تغيير كلمة السر من اللوحة نفسها.

ومن جوه اللوحة (زي البوابات الحقيقية):
- **طرق الدفع:** كل محفظة/بنك: الاسم، رقم الاستلام، ودومين إيميل الشركة. العميل بيشوفها في صفحة الدفع، والـ Hub بيقبل الإيميلات من الدومينات دي بس.
- **المواقع:** سجّل كل مشروع (معرّف، رابط الـ callback، أول باقة وسعرها). اللوحة بتطبع `API_KEY` و`CALLBACK_SECRET` **مرة واحدة**: احفظهم.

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
- `/dashboard.html` ← أول تشغيل كلمة السر.
- `npm test` على جهازك يشغّل كل الاختبارات (Node 22+).

## (اختياري) موبايل USSD لتحقق الرصيد
`/api/balance` بجسم `{"balance":X}` يهيّئ baseline، و`/api/webhook` يقبل `balance` من USSD. من غير موبايل، الإيميل الموقّع (DKIM) هو الأساس والتأكيد اليدوي للباقي.

## حدود الاستخدام المجاني
Firestore Spark: 50 ألف قراءة و20 ألف كتابة يومياً. كل طلب جديد بيستهلك عشرات القراءات، فالمشروع مناسب لحد حوالي 500 طلب يومياً.

## الأمان (قبل التشغيل الفعلي)
- [ ] أسرار عشوائية طويلة، وتتغير لو اتسربت.
- [ ] كلمة سر اللوحة طويلة (جملة 16+ حرف) ومش مستخدمة في أي حتّة تانية. فعّل تحقق بخطوتين على Gmail المخصص.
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
| دخول للوحة | كلمة سر مشفرة (PBKDF2) + كوكي HttpOnly/Secure/Strict + قفل بعد 5 محاولات + حماية CSRF + قواعد Firestore |
| XSS/Clickjacking/Open Redirect | CSP صارم، عرض نصوص عادية، رابط عودة https من دومين موقعك |

## حدود لازم تعرفها
- الدخول بكلمة سر بس (من غير تحقق بخطوتين)، فأضعف من Google مع 2FA. اختار كلمة سر طويلة جداً.
- أمان الإيميل مبني على الدومين الرسمي وتوقيعه. لازم ضبط القارئ على صيغة إيميلاتهم الحقيقية.
- أي حاجة غير مؤكدة بتترفض وتروح لمراجعتك (مقصود).
- الاختبارات على محاكي Firestore، والربط الفعلي مع Firebase وGmail وCloudflare لسه محتاج تجربتك.

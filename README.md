# pay-hub — بوابة اشتراكات خاصة (Cloudflare Pages + Firebase Firestore) — مجاني

قاعدة البيانات الوحيدة: **Firebase Firestore**. مفيش D1 ولا سيرفر ولا موبايل.

## 1) Firebase (مرة واحدة)
1. console.firebase.google.com ← Create project (من غير Analytics).
2. Build ← **Firestore Database** ← Create database (Production mode).
3. Build ← **Authentication** ← اضغط **Get started** (من غير ما تفعّل أي طريقة دخول. مش محتاج Google).
4. Project settings ← Your apps ← Web: انسخ `apiKey` و`authDomain` (هتحطهم في متغيرات Cloudflare تحت، مفيش ملف تعدّله).
5. Project settings ← **Service accounts** ← Generate new private key (ملف JSON: سر، مايترفعش على GitHub).
6. Firestore ← **Rules**: الصق محتوى `firestore.rules` واضغط **Publish**. (مفيش UID تحطه: الدخول بكلمة سر.)

## 2) GitHub + Cloudflare Pages (كل المتغيرات من لوحة Cloudflare)
- ارفع المشروع على ريبو **Private**. **مفيش wrangler.toml** في المشروع عمداً، عشان كل المتغيرات تتعدل من لوحة Cloudflare.
- Cloudflare ← Workers & Pages ← Create ← Pages ← Connect to Git:
  Build command: فاضي · Build output directory: `public` · Production branch: `main`
- Settings ← Variables and Secrets (بيئة Production):

| الاسم | النوع | القيمة |
|---|---|---|
| `FIREBASE_PROJECT_ID` | نص | معرّف مشروع Firebase (`projectId`) |
| `FIREBASE_API_KEY` | نص | `apiKey` بتاع الويب (يبدأ بـ AIza) |
| `FIREBASE_AUTH_DOMAIN` | نص (اختياري) | `authDomain`. لو سبته فاضي بيتحط `projectId.firebaseapp.com` تلقائياً |
| `WEBHOOK_SECRET` | **Secret** | نص عشوائي طويل (`openssl rand -hex 32`) |
| `FIREBASE_SA` | **Secret** | محتوى ملف JSON بتاع الـ Service Account كامل |

- Redeploy بعد أي تغيير في المتغيرات. المتغيرات القديمة (`OWNER_UID` وغيره) تقدر تمسحها.

## 3) أول فتح للوحة: كلمة السر
افتح `/dashboard.html`. أول مرة هتظهر "أول تشغيل: اعمل كلمة سر":
- اكتب كلمة سر (10 حروف على الأقل، الأفضل جملة طويلة).
- مفتاح التأسيس = قيمة `WEBHOOK_SECRET` اللي حطيتها في Cloudflare (ده بيمنع أي حد غيرك يسبقك).
بعدها الدخول بكلمة السر بس. الجلسة 7 أيام، و5 محاولات غلط من نفس الجهاز بتقفل 15 دقيقة. تغيير كلمة السر من اللوحة نفسها.

### طريقة الشغل: المشروع هو الأساس
1. **مشروع جديد:** اضغط "+ مشروع جديد"، اكتب الاسم (مثلاً "متجر الملابس")، معرّف إنجليزي، رابط استقبال التأكيد في موقعك، وأول باقة. اللوحة بتطبع `API_KEY` و`CALLBACK_SECRET` **مرة واحدة**: احفظهم (وتقدر تولّد جداد بزر "مفتاح API جديد").
2. **محافظ المشروع:** جوه المشروع أضف كل محفظة/حساب: الاسم، الرقم (أو عنوان إنستا باي)، ودومين إيميل الشركة الرسمي. العميل بيشوف محافظ **المشروع ده بس** في صفحة الدفع. ومفيش طلبات دفع للمشروع من غير محفظة.
3. **الباقات:** اسم الباقة بأي لغة (عربي عادي)، وسعرها، وبعدين **أيام** و/أو **عدد طلبات** (0 = بدون): باقة بمدة (30 يوم)، أو باقة طلبات (500 طلب من غير مدة)، أو الاتنين (100 طلب خلال 30 يوم). الرصيد بيتراكم لو العميل اشترى أكتر من مرة.
4. **المتابعة:** لكل مشروع بتشوف إجمالي اللي دخل والشهر وعدد الدفعات، وكل طلب مطابَق مع دفعته: **المبلغ، ومن دفع (رقم أو اسم من الإشعار)، وعن طريق أنهي محفظة**، وهل الموقع اتبلّغ (وزر "إعادة إرسال" لو الموقع كان واقع).
5. **الرفض والمراجعة:** فلوس وصلت ومالهاش طلب، أو جت من محفظة مش تابعة للمشروع، بتظهر في قسم المراجعة. و"تأكيد يدوي" للدفع اللي مبيبعتش إيميل.

## 4) قراءة الإيميلات (بدون موبايل)
Gmail مخصص لإشعارات الدفع فقط، وحط إيميله في حسابات المحافظ/البنك. ثم script.google.com ← الصق `apps-script/Code.gs`:
- Script properties: `HUB_URL` = `https://اسم-مشروعك.pages.dev/api/webhook` و`WEBHOOK_SECRET` (نفس الـ Secret).
- الدومينات بتتسحب تلقائياً من لوحة التحكم. شغّل `setup()` مرة.

## 5) ربط موقعك
```
POST /api/orders          هيدر x-api-key  جسم {"customer_ref":"user42","plan":"monthly","return_url":"https://موقعك/thanks"}
                          يرجّع checkout_url: حوّل العميل عليه. (اختياري: هيدر Idempotency-Key)
GET  /api/status?id=...   هيدر x-api-key (حالة الطلب والاشتراك: لو إشعار التأكيد ضاع)
GET  /api/messages        هيدر x-api-key (رسائل اللوحة لمشروعك)
POST /api/usage           هيدر x-api-key  {"customer_ref":"user42","count":1,"request_id":"اختياري"}  (لباقات الطلبات)
                          يخصم من رصيد العميل ويرجّع {ok,remaining}. لو الرصيد خلص: 402 {error:"no_credits"} أو "expired".
                          الخصم آمن مع الطلبات المتزامنة، و request_id يمنع الخصم مرتين لو الطلب اتعاد.
```
لما الفلوس تتأكد، الـ Hub بيبعت POST على رابط الـ callback بتاع المشروع (موقّع HMAC في هيدر `x-signature`) بالشكل ده:
```json
{"event":"payment.confirmed","order_id":"...","customer_ref":"user42","plan":"monthly","amount":"200.37","currency":"EGP",
 "payer":"01099887766","provider":"فودافون كاش","txn_id":"...","paid_at":1764500000000,"ends_at":1767100000000,
 "plan_label":"شهري","plan_days":30,"plan_requests":100,"credits":100,"ts":1764500001000}
```
استقبله في موقعك (`/api/pay-callback`)، **وخلّيه آمن للتكرار** (نفس `order_id` ممكن يجي مرتين):
```js
export async function onRequestPost({ request, env }) {
  const body = await request.text();
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.CALLBACK_SECRET), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if (sig !== request.headers.get('x-signature')) return new Response('bad', {status:401});
  const e = JSON.parse(body);
  // 1) طابق: e.order_id و e.customer_ref و e.amount مع الاشتراك/الطلب عندك
  // 2) باقة بمدة: فعّل لحد e.ends_at (null = بدون مدة) · باقة طلبات: e.credits هو الرصيد الحالي (أو اعتمد على /api/usage)
  //    لو نفس order_id اتعالج قبل كده تجاهله
  return new Response('ok'); // أي رد غير 2xx = الـ Hub يعتبره فشل ويظهر لك زر إعادة الإرسال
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

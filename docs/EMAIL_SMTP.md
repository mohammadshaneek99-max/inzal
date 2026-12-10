# المرحلة 4: إيميلات إنزال (SMTP مخصص)

> **ما تم ربط أو إرسال أي إشي.** هاد مخطط وقوالب جاهزة، وكل خطوة ربط بتستنى موافقتك.

## ليش
- إيميل Supabase الافتراضي محدود جداً (تقريباً رسالتين بالساعة)، وبيطلع من `noreply@mail.app.supabase.io` بالإنجليزي، وكثير منه بيروح Spam.
- التسجيل بالتطبيق برمز من 6 أرقام (`verifyOtp type=signup`)، فالقالب مبني على الرمز `{{ .Token }}` كعنصر أساسي.

## الخيارات
| | Brevo مجاني | Resend مجاني | دومين + Google Workspace |
|---|---|---|---|
| الحد | 300 إيميل/يوم | 3000/شهر (100/يوم) | ~2000/يوم |
| التكلفة | 0 | 0 | تقريباً 7$/شهر للمستخدم |
| بدون دومين؟ | ممكن بإيميل مُتحقق منه، بس التسليم أضعف | لا | لا |
| التوصية | ✅ **للإطلاق** | بديل جيد | لاحقاً للدعم الفني |

**توصيتي:** Brevo مع دومين خاص (مثلاً `inzal.app` أو `inzal.jo`)، والإرسال من `no-reply@<الدومين>` باسم «إنزال». بدون دومين بيشتغل، بس احتمال الـ Spam أعلى بكثير.

## الخطوات (بعد موافقتك)
1. **الدومين** (إذا ما عندك): شراء تقريباً 10–15$/سنة.
2. **Brevo:** حساب مجاني → Senders, Domains → Add domain → بيعطيك سجلات DNS.
3. **DNS:** إضافة سجلات Brevo:
   - DKIM: سجلات `brevo1._domainkey` / `brevo2._domainkey`.
   - Brevo code (TXT).
   - DMARC: `_dmarc` → `v=DMARC1; p=none; rua=mailto:<إيميلك>`.
   - SPF: `v=spf1 include:spf.brevo.com ~all`، إذا ما في SPF ثاني.
4. **مفتاح SMTP:** Brevo → SMTP & API → Generate SMTP key.
5. **Supabase:** Authentication → Emails → SMTP Settings:
   - Host `smtp-relay.brevo.com`، Port `587`.
   - User: الـ login تبع Brevo. Password: مفتاح SMTP.
   - Sender email `no-reply@<الدومين>`، Sender name `إنزال`.
6. **القوالب:** Authentication → Emails → Templates. الصق محتوى:
   - `supabase/templates/confirmation.html` في **Confirm signup**
   - `recovery.html` في **Reset password**
   - `email_change.html` في **Change email address**
   - `reauthentication.html` في **Reauthentication**

   العناوين بتلاقيها بـ `supabase/templates/SUBJECTS.md`.
7. **الحد:** Authentication → Rate Limits → Emails: من 2 إلى 30 بالساعة، بما إنه حماية التكرار موجودة بالتطبيق.
8. **Site URL:** Authentication → URL Configuration:
   - Site URL: `inzal://`
   - Redirect URLs: `inzal://**` ورابط الويب إذا بنستخدمه.

   هيك أي رابط بالإيميل بيفتح التطبيق، مش `localhost`.
9. **اختبار:** إرسال تجريبي واحد لإيميلك أنت بس، بعد موافقتك، والتأكد من:
   - الوصول للـ Inbox مش Spam؛
   - ظهور العربي صح RTL على Gmail وApple Mail؛
   - شغل الرمز بالتطبيق.

## ملاحظات
- كل قالب فيه تحذير: «فريق إنزال ما بيطلب منك هالرمز أبداً»، ضد الاحتيال بالمحادثات.
- شاشة «نسيت كلمة السر» بالتطبيق حالياً مش موجودة. قالب `recovery` جاهز لما نضيفها، وفيه رمز ورابط.
- ما في أي بيانات حساسة (رصيد، طلبات) بالإيميلات.

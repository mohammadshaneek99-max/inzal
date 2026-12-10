# تتبع الأخطاء: Sentry (مخطط، ما تم الربط)

## ليش Sentry
- الخطة المجانية (Developer) فيها 5,000 خطأ بالشهر ومستخدم واحد، وكافية للإطلاق.
- إله plugin رسمي لـ Expo (`@sentry/react-native`) بيلقط:
  - أعطال الـ JS والـ native (crash) على iOS؛
  - الأخطاء غير الملتقطة؛
  - مسار الشاشات (breadcrumbs).

## التطبيق (بعد موافقتك وتعطيني الـ DSN)
1. `npx expo install @sentry/react-native`، وplugin بـ `app.json`:
   ```json
   ["@sentry/react-native/expo", { "organization": "<org>", "project": "inzal-app" }]
   ```
2. بـ `app/_layout.tsx`:
   - `Sentry.init({ dsn: process.env.EXPO_PUBLIC_SENTRY_DSN, sendDefaultPii: false, tracesSampleRate: 0.1 })`
   - لف الـ root بـ `Sentry.wrap`.
   - بدون DSN ما بيشتغل، يعني التطوير والويب ما بيتأثروا.
3. **الخصوصية:** `beforeSend` بيشيل:
   - الإيميل والرصيد ونص الرسائل؛
   - أي حقل فيه بيانات حساب PUBG (بيانات التسليم).

   ومنحط بس `user.id`.
4. **رفع source maps:** بيحتاج `SENTRY_AUTH_TOKEN` كـ secret بـ GitHub/EAS. لحد ما يتضاف، منحط `SENTRY_DISABLE_AUTO_UPLOAD=true` بالـ workflow، عشان بناء TestFlight **ما يفشل**. الأخطاء بتوصل، بس الـ stack trace بيكون مضغوط.
5. **ربط الأخطاء بالـ build:** `release = inzal@<version>+<buildNumber>`.

## السيرفر
- **Edge Functions** (`strip-metadata`, `usdt-verify`): `npm:@sentry/deno` مع DSN مشروع ثاني `inzal-server`، ومنحطه كـ secret بـ Supabase.
- **قاعدة البيانات:** Sentry ما بيوصل لـ Postgres مباشرة، فالبديل:
  - **Advisors + Logs** بلوحة Supabase (أسبوعياً).
  - جدول تنبيهات: لما يفشل `process_order_timers` أو `usdt-verify`، بيتسجل إشعار للأدمن. موجود جزئياً عبر الإشعارات، وبنكمله إذا بدك.

## المطلوب منك
1. حساب على sentry.io (مجاني) → مشروعين: `inzal-app` (React Native) و`inzal-server` (Deno).
2. تعطيني DSN كل مشروع. الـ DSN مش سري، عادي ينحط بالكود.
3. اختياري: Auth token لرفع source maps. هاد **سري**، وبتحطه أنت بـ GitHub Secrets، مش بالشات.

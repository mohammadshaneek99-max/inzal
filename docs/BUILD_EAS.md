# بناء TestFlight مجاناً عبر EAS (Expo)

دقائق GitHub المجانية خلصت. البناء على ماك بحساب خاص (private) بيحسب الدقيقة بعشرة، وعملنا تقريباً 20 بناء بيوم واحد. الدقائق بترجع أول الشهر.

EAS المجاني بيعطيك تقريباً **15 بناء iOS بالشهر**، وما بيطلب بطاقة. بس الطابور أبطأ، وممكن يستنى من 30 لـ 90 دقيقة.

## مرة وحدة (على جهازك الويندوز)
1. اعمل حساب مجاني على expo.dev.
2. افتح PowerShell بالمكان اللي بدك تحط فيه المشروع:
   ```powershell
   git clone https://github.com/mohammadshaneek99-max/inzal.git; cd inzal; npm ci
   npx eas-cli login
   npx eas-cli init                     # بيربط المشروع بحسابك وبيضيف projectId
   npx eas-cli build:version:set -p ios # اكتب 27، رقم آخر build على TestFlight
   ```
3. حط ملف `AuthKey_4FG9LY28MB.p8` (نفس اللي حطيته بـ GitHub) بمجلد `keys` جوا المشروع. هالمجلد ما بينرفع على git.

## كل بناء
```powershell
git pull; npx eas-cli build -p ios --profile production --auto-submit
```
- أول مرة رح يسألك عن شهادة التوقيع. جاوب Yes وسجّل دخول Apple بنفسك، وهو بيعمل الشهادة لحاله.
- بعدها بيبني على سيرفرات Expo، وبيرفع على TestFlight لحاله، وبيزيد رقم الـ build تلقائياً.

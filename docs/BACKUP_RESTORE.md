# النسخ الاحتياطي والاسترجاع: قاعدة بيانات إنزال

الخطة المجانية بـ Supabase ما فيها PITR (الاسترجاع لأي لحظة). وفيها نسخ يومية بس لفترة قصيرة، وما بتقدر تنزّلها. عشان هيك عنا نسخة ليلية مستقلة على GitHub.

## شو بينسخ
| الملف | المحتوى |
|---|---|
| `roles.sql` | الأدوار المخصصة (بدون كلمات سر) |
| `schema.sql` | بنية `public` و `private`: الجداول، الدوال، التريغرات، RLS، الصلاحيات |
| `data.dump` | كل بيانات `public` و `private`، و`auth.users` و`auth.identities` (الحسابات)، وسجلات `storage.buckets/objects` |

**شو ما بينسخ:**
- ملفات الصور نفسها بالـ Storage. سجلاتها موجودة بالنسخة، بس محتوى الملفات لا (شوف تحت).
- الجلسات المفتوحة: المستخدمين بيرجعوا يسجلوا دخول بعد الاسترجاع.
- إعدادات لوحة Supabase: Auth providers وSMTP والـ Secrets وجدول `cron` (بيرجع مع الـ migrations).

## التفعيل (مرة وحدة)
1. من Supabase: Project → **Connect** → **Session pooler**. انسخ الـ URI (منفذ 5432) وحط كلمة سر قاعدة البيانات مكان `[YOUR-PASSWORD]`.
2. من GitHub: repo → Settings → Secrets and variables → Actions، وضيف:
   - `SUPABASE_DB_URL`: الـ URI من الخطوة 1.
   - `BACKUP_PASSPHRASE`: عبارة سر طويلة. **احفظ نسخة منها برّا GitHub** (مدير كلمات سر)، لأنه بدونها النسخة ما بتنفك.
3. من Actions → **DB backup (nightly)** → Run workflow، وتأكد إنه طلع ✅ وفي artifact.

بعدها بيشتغل لحاله كل ليلة الساعة 3:17 بتوقيت عمّان، وكل نسخة بتضل 30 يوم.

## الاسترجاع
> جرّب الاسترجاع على **مشروع Supabase جديد** (أو branch)، مش على الإنتاج مباشرة. بعد ما تتأكد إنه سليم، بتقرر.

```bash
# 1) نزّل الـ artifact من صفحة الـ run وفكّه
gpg --decrypt inzal-db-YYYYMMDD-HHMM.tgz.gpg > b.tgz && mkdir b && tar -C b -xzf b.tgz

# 2) رابط المشروع الهدف (Session pooler URI للمشروع الجديد)
export T='postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:5432/postgres'

# 3) الأدوار ثم البنية
psql "$T" -f b/roles.sql            # الأخطاء على الأدوار الموجودة أصلاً طبيعية
psql "$T" -v ON_ERROR_STOP=1 -f b/schema.sql

# 4) البيانات، مع تعطيل التريغرات مؤقتاً
#    (wallet_ledger append-only وحراس الحالة بيرفضوا الإدخال غير هيك)
pg_restore --dbname="$T" --data-only --disable-triggers --single-transaction b/data.dump
```
بعد الاسترجاع:
- تأكد إنه جدول `cron.job` فيه المهام الثلاث (`inzal-order-timers` و`inzal-usdt-verify` و`inzal-rate-cleanup`). إذا ناقصين، طبّق migrations الـ cron من `supabase/migrations`.
- رجّع الإعدادات اليدوية: Google/Apple providers، SMTP، Site URL، والـ Edge Function secrets (TronGrid…).
- اعمل فحص سريع على مجموع المحافظ:
  ```sql
  select bucket, sum(amount) from wallet_ledger group by bucket;  -- لازم يطابق الأرقام قبل النسخة
  ```

## ملفات الـ Storage (الصور)
`pg_dump` ما بياخد محتوى الملفات. هلأ الحجم صغير، فالأسهل نسخها يدوياً كل فترة (أو قبل أي تغيير كبير):
```bash
for b in listing-media avatars chat-media evidence listing-video verification; do
  npx supabase storage cp -r ss:///$b ./media-backup/$b --experimental --linked
done
```
(حجم القاعدة اليوم تقريباً 17MB، والملفات تقريباً 1.3MB، يعني النسخة صغيرة.)
لما يكبر الحجم منضيف خطوة ثانية للـ workflow. بتحتاج مفتاح S3 من Storage → Settings، وما رح أضيفها إلا بموافقتك.

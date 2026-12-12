<!-- Managed by Foundation — identical in every full-stack project. -->
# النشر — Tab Shelf

## Docker (التطوير)
```bash
cp .env.example .env
docker compose up -d                   # http://127.0.0.1:8009
docker compose --profile tools up -d   # + phpMyAdmin http://127.0.0.1:9009
docker compose logs -f app-009
docker compose exec app-009 composer test
docker compose down        # docker compose down -v يحذف القاعدة
```
الخدمات: `app-009` (PHP-FPM، يشغّل `composer install` ويبني قاعدة فارغة من `database/schema.sql` عند البدء)، `web-009` (nginx)، `mysql-009`، `node-009` (يبني الأصول مرة ثم يتوقف؛ للمراقبة: `docker compose run --rm node-009 node scripts/serve.mjs --no-server`)، و`phpmyadmin-009` عند الطلب فقط (`--profile tools`).

## استضافة PHP (الإنتاج)
```bash
composer install --no-dev -o     # أو داخل حاوية app-009
npm ci && npm run package        # ← release/tab-shelf-<الوقت>.zip
```
ارفع الزيب وفكّه، ثم اتبع `DEPLOY.txt` الموجود داخله (فيه أيضاً `deploy/nginx.conf`).

## النشر من GitHub إلى VPS (اختياري)
يعمل فقط في مشروع فيه `"deploy": { "github": true }` داخل `foundation.json`. التشغيل يدوي: **Actions ← Deploy ← Run workflow**، ولا ينشر أي push شيئاً. يظهر الزر بعد وصول `deploy.yml` إلى الفرع الرئيسي.

| الخيار | ماذا يفعل |
|---|---|
| `check` | يتصل بالخادم ويفحصه، ولا يغيّر شيئاً |
| `deploy` | يختبر ويبني، ينسخ القاعدة احتياطياً، يبدّل إلى النسخة الجديدة، ويعود للسابقة إن لم يجب الموقع |
| `rollback` | يعود إلى النسخة السابقة (القاعدة لا تتغير) |

**Secrets** (Settings ← Secrets and variables ← Actions):

| الاسم | القيمة |
|---|---|
| `VPS_HOST` | عنوان الخادم فقط، مثل `203.0.113.10` |
| `VPS_PORT` | منفذ SSH (الافتراضي 22) |
| `VPS_USER` | مستخدم النشر، وليس `root` |
| `VPS_SSH_KEY` | المفتاح الخاص كاملاً، بلا كلمة سر، ومخصّص للنشر فقط |
| `VPS_KNOWN_HOSTS` | ناتج `ssh-keyscan -p PORT HOST`؛ قارن البصمة بناتج `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` على الخادم |
| `DEPLOY_PATH` | مجلد الموقع، مثل `/var/www/site` |

**Variables** اختيارية: `VPS_PHP_BIN` (مثل `/usr/bin/php8.2`؛ الافتراضي `php`) و`VPS_PHP_FPM_SERVICE` (مثل `php8.2-fpm`؛ يحتاج `sudo` بلا كلمة سر لإعادة تحميله).

**مرة واحدة على الخادم** (`SITE` = قيمة `DEPLOY_PATH`، و`www-data` = مجموعة PHP-FPM):
```bash
sudo install -d -o "$USER" -g www-data -m 2755 "$SITE" "$SITE/shared"
install -m 640 .env.example "$SITE/shared/.env"    # ثم عدّله: APP_ENV, APP_DEBUG, APP_KEY, APP_URL, DB_*, REDIS_HOST فارغ
```
- أنشئ قاعدة فارغة ومستخدماً لها. أول نشر يبني الجداول.
- جذر الويب: `SITE/current/public`. إعداد nginx جاهز في الزيب (`deploy/nginx.conf`)؛ أبقِ فيه `$realpath_root`.
- اجعل HTTPS يعمل قبل أول نشر: الفحص بعد التبديل يطلب `APP_URL`.

البنية: `releases/` (آخر 5)، `current` رابط إلى النسخة العاملة، و`shared/` فيه `.env` والرفوعات والسجلات ونسخ القاعدة (آخر 7).
**القاعدة الموجودة لا تُغيَّر أبداً.** `db:status` يقارن أسماء الجداول فقط لا الأعمدة: إن غيّرت `database/schema.sql` فعدّل جداول الخادم بيدك قبل النشر، ولا تستعمل `db:install --fresh` هناك لأنه يحذف البيانات.

**HTTPS** إلزامي للكوكيز الآمنة والتثبيت والعمل دون إنترنت.

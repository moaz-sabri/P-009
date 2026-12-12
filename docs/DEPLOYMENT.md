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
يعمل فقط في مشروع فيه `"deploy": { "github": true }` داخل `foundation.json`. التشغيل اليدوي: **Actions ← Deploy ← Run workflow**. يظهر الزر بعد وصول `deploy.yml` إلى الفرع الرئيسي.

| الخيار | ماذا يفعل |
|---|---|
| `check` | يتصل بالخادم ويفحصه، ولا يغيّر شيئاً |
| `deploy` | يختبر ويبني، ينسخ القاعدة احتياطياً، يبدّل الكود داخل مجلد الموقع، ويعيد القديم إن لم يجب الموقع |
| `rollback` | يعيد كود ما قبل آخر نشر (القاعدة لا تتغير) |

**النشر الذاتي** (فقط مع `"auto": true` بجانب `github`): كل push إلى الفرع الرئيسي يُنشر بعد نجاح CI عليه. الفروع الأخرى وطلبات الدمج لا تُنشر.
- إيقافه: متغيّر المستودع `AUTO_DEPLOY` بقيمة `false` (Settings ← Secrets and variables ← Actions ← Variables). التشغيل اليدوي يبقى متاحاً.
- تخطّي commit واحد: اكتب `[skip deploy]` في رسالته.
- يُنشر أحدث commit فقط إن تتابعت عدة عمليات.

**أي نسخة تعمل الآن؟** لكل نشر رقم فريد يظهر في `/api/health`:
```bash
curl -s "https://example.com/api/health?t=$(date +%s)"
```
`release` = أول 7 أحرف من الـ commit ثم رقم التشغيل ثم رقم المحاولة، و`number` = رقم التشغيل كما يظهر في Actions، و`deployed_at` بتوقيت UTC. قارنها بملخص التشغيل في GitHub. القيمة `unknown` تعني أن النسخة لم تُنشر من GitHub. النشر نفسه يقارن الرقم، وإن اختلف يعيد النسخة السابقة.

**Secrets** (Settings ← Secrets and variables ← Actions):

| الاسم | القيمة |
|---|---|
| `VPS_HOST` | عنوان الخادم فقط، مثل `203.0.113.10` |
| `VPS_PORT` | منفذ SSH (الافتراضي 22) |
| `VPS_USER` | مستخدم الموقع (مالك ملفاته)، وليس `root` |
| `VPS_SSH_KEY` | المفتاح الخاص كاملاً، بلا كلمة سر، ومخصّص للنشر فقط |
| `VPS_KNOWN_HOSTS` | ناتج `ssh-keyscan -p PORT HOST`؛ قارن البصمة بناتج `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` على الخادم |
| `DEPLOY_PATH` | المسار الكامل لمجلد الموقع الذي فيه `.env`، مثل `/home/user/htdocs/example.com` |

**Variables** اختيارية: `VPS_PHP_BIN` (مثل `/usr/bin/php8.2`؛ الافتراضي `php`) و`VPS_PHP_FPM_SERVICE` (مثل `php8.2-fpm`؛ يحتاج `sudo` بلا كلمة سر لإعادة تحميله).

**على الخادم** (مرة واحدة): ملف `.env` داخل `DEPLOY_PATH` بقيم الإنتاج، وقاعدة بيانات ومستخدم لها، وجذر الويب `DEPLOY_PATH/public`، وHTTPS يعمل.

- النشر يبدّل الكود فقط. `.env` و`storage/` و`public/uploads` وأي ملف ليس في الحزمة تبقى مكانها.
- الكود القديم ونسخة القاعدة (آخر 5) في `~/.deploy/<مجلد الموقع>/`، خارج الويب.
- **القاعدة الموجودة لا تُغيَّر أبداً**، والفارغة تُبنى من `database/schema.sql`. إن نقص جدول أو عمود يتوقف النشر قبل أي تبديل: أضفه بيدك، ولا تستعمل `db:install --fresh` هناك لأنه يحذف البيانات.

**HTTPS** إلزامي للكوكيز الآمنة والتثبيت والعمل دون إنترنت.

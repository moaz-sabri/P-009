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
| `deploy` | يختبر ويبني، ينسخ القاعدة احتياطياً، يبدّل الكود داخل مجلد الموقع، ثم يفحص الموقع ويكتب تنبيهاً إن وجد خطأ |
| `rollback` | يعيد كود ما قبل آخر نشر (القاعدة لا تتغير) |

**الفحوص تنبّه ولا توقف النشر:** قيم `.env` والقاعدة وجذر الويب والدخول عبر MS وصحة الموقع بعد النشر تظهر تنبيهات في ملخص التشغيل، والملفات تُرفع. راجع التنبيهات حتى لو كان التشغيل أخضر. يتوقف النشر فقط عندما يتعذر الرفع نفسه: سر اتصال ناقص، أو رفض SSH، أو `DEPLOY_PATH` غير موجود أو غير قابل للكتابة، أو خطأ أثناء تبديل الملفات (عندها يعود الكود القديم). للرجوع بعد نشر سيئ استخدم `rollback`.

**النشر الذاتي** (فقط مع `"auto": true` بجانب `github`): كل push إلى الفرع الرئيسي يُنشر بعد نجاح CI عليه. الفروع الأخرى وطلبات الدمج لا تُنشر.
- إيقافه: متغيّر المستودع `AUTO_DEPLOY` بقيمة `false` (Settings ← Secrets and variables ← Actions ← Variables). التشغيل اليدوي يبقى متاحاً.
- تخطّي commit واحد: اكتب `[skip deploy]` في رسالته.
- يُنشر أحدث commit فقط إن تتابعت عدة عمليات.

**أي نسخة تعمل الآن؟** لكل نشر رقم فريد يظهر في `/api/health`:
```bash
curl -s "https://example.com/api/health?t=$(date +%s)"
```
`release` = أول 7 أحرف من الـ commit ثم رقم التشغيل ثم رقم المحاولة، و`number` = رقم التشغيل كما يظهر في Actions، و`deployed_at` بتوقيت UTC. قارنها بملخص التشغيل في GitHub. القيمة `unknown` تعني أن النسخة لم تُنشر من GitHub. النشر نفسه يقارن الرقم وينبّه إن اختلف.

**Secrets** (Settings ← Secrets and variables ← Actions):

| الاسم | القيمة |
|---|---|
| `VPS_HOST` | عنوان الخادم فقط، مثل `203.0.113.10` |
| `VPS_PORT` | منفذ SSH (الافتراضي 22) |
| `VPS_USER` | مستخدم الموقع (مالك ملفاته)، وليس `root` |
| `VPS_SSH_KEY` | المفتاح الخاص كاملاً، بلا كلمة سر، ومخصّص للنشر فقط |
| `VPS_KNOWN_HOSTS` | ناتج `ssh-keyscan -p PORT HOST`؛ قارن البصمة بناتج `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` على الخادم |
| `DEPLOY_PATH` | المسار الكامل لمجلد الموقع الذي فيه `.env`، مثل `/home/user/htdocs/example.com` |

**كل موقع له مستخدم؟** (CloudPanel مثلاً) عندها `VPS_USER` يختلف من موقع لآخر، والنصف العام للمفتاح يجب أن يكون في `~/.ssh/authorized_keys` لكل واحد منهم. وإلا يظهر `Permission denied` مع بصمة المفتاح المرفوض.
على الخادم بصلاحية root، مع وضع المجال الصحيح والسطر العام (`ssh-keygen -y -f المفتاح-الخاص` يطبعه):
```bash
U=$(stat -c %U /home/*/htdocs/example.com); H=$(getent passwd "$U" | cut -d: -f6)
install -d -m 700 -o "$U" -g "$(id -gn "$U")" "$H/.ssh"
printf '\n%s\n' 'ssh-ed25519 AAAA…' >> "$H/.ssh/authorized_keys"
chown "$U:" "$H/.ssh/authorized_keys"; chmod 600 "$H/.ssh/authorized_keys"
ssh-keygen -lf "$H/.ssh/authorized_keys"   # يجب أن تظهر بصمة المفتاح هنا
```
ما زال مرفوضاً؟ السبب يظهر في `journalctl -u ssh -n 30` (أو `/var/log/auth.log`). الأسباب المعتادة: مجلد المستخدم قابل للكتابة لغيره (`ls -ld "$H"`)، أو مستخدم بلا shell (`getent passwd "$U"`)، أو قيد في `sshd -T | grep -Ei 'allowusers|allowgroups|pubkeyauthentication'`.

**مشاريع الدخول عبر MS** تحتاج سراً سابعاً: `MS_CONNECT_KEY`، لأن مكتبة MS-Connect في مستودع خاص. هو مفتاح قراءة فقط لذلك المستودع وحده:
```bash
ssh-keygen -t ed25519 -N "" -C "deploy ms-connect" -f ms-connect-key
```
- `ms-connect-key.pub` ← مستودع MS-Connect ← Settings ← Deploy keys (بلا Allow write access).
- `ms-connect-key` كاملاً ← السر `MS_CONNECT_KEY` في مستودع المشروع، ثم احذف الملفين. المفتاح نفسه يصلح لكل المشاريع.
- المكتبة تُرسل إلى الخادم مباشرة ولا تدخل نواتج البناء، فنواتج المستودع العام متاحة للجميع.

وفي `.env` على الخادم: `MS_URL` (عنوان MS العام)، `MS_INTERNAL_URL` فارغ، `MS_CLIENT_ID` و`MS_CLIENT_SECRET` من أمر `sso:app` على خادم MS، و`MS_REDIRECT_URI` = `APP_URL` ثم `/auth/callback`. الخيار `check` يسأل MS ويخبرك إن كانت القيم مقبولة.

**Variables** اختيارية: `VPS_PHP_BIN` (مثل `/usr/bin/php8.2`؛ الافتراضي `php`) و`VPS_PHP_FPM_SERVICE` (مثل `php8.2-fpm`؛ يحتاج `sudo` بلا كلمة سر لإعادة تحميله).

**على الخادم** (مرة واحدة): ملف `.env` داخل `DEPLOY_PATH` بقيم الإنتاج، وقاعدة بيانات ومستخدم لها، وجذر الويب `DEPLOY_PATH/public`، وHTTPS يعمل.

**nginx:** كل طلب ليس ملفاً موجوداً يجب أن يصل إلى `index.php`، حتى الصور: بعض الأيقونات (`/icons/icon-192.png`) يولّدها PHP. لوحات مثل CloudPanel تعزل الملفات الثابتة في `location` خاص بلا هذا السطر، فتعطي 404. أضفه داخله:
```nginx
location ~* ^.+\.(css|js|jpg|jpeg|gif|png|webp|svg|ico|woff2)$ {
    # … الأسطر الموجودة تبقى
    try_files $uri /index.php$is_args$args;
}
```
الصور المرفوعة ليست في الحزمة: عند نقل موقع قائم انسخ `public/uploads` بيدك مع القاعدة.

- النشر يبدّل الكود فقط. `.env` و`storage/` و`public/uploads` وأي ملف ليس في الحزمة تبقى مكانها.
- الكود القديم ونسخة القاعدة (آخر 5) في `~/.deploy/<مجلد الموقع>/`، خارج الويب.
- **القاعدة الموجودة لا تُغيَّر أبداً**، والفارغة تُبنى من `database/schema.sql`. إن نقص جدول أو عمود يظهر تنبيه باسمه: أضفه بيدك، ولا تستعمل `db:install --fresh` هناك لأنه يحذف البيانات.

**HTTPS** إلزامي للكوكيز الآمنة والتثبيت والعمل دون إنترنت.

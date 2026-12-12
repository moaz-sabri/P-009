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

**HTTPS** إلزامي للكوكيز الآمنة والتثبيت والعمل دون إنترنت.

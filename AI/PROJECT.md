# P-009 — Tab Shelf

## ما هو
إضافة متصفح محلية تحفظ التبويبات غير المستعملة وتعيدها في الوقت المناسب بدل دفنها في أرشيف. المواصفة الكاملة: `docs/ARCHITECTURE.md`.

## النوع
`full-stack` + إضافة `browser-extension`: الإضافة تُبنى داخل `public/` (جذر البناء)، والخادم (PHP) اختياري ولا يلزم إلا للحساب والمزامنة (انظر `decisions/0012` في Foundation).

## المجالات (domain)
| المجال | الملفات | ملاحظات |
|---|---|---|
| العمر | `domain/lifecycle.js` | يُحسب من `touchedAt`، لا يُخزَّن |
| الروابط | `domain/url-normalize.js` | إزالة fragment و`utm_*` فقط |
| الرموز | `domain/shortcut-code.js` | فريدة، مطابقة وحيدة/جزئية |
| اليوم | `domain/today.js` | حتى 5: `لاحقاً` المستحقة ثم الأقدم «يبهت» |

## البيانات
- IndexedDB `p009` (v2): `items`, `sets`, `settings` + `outbox` (ما تغيّر ومتى) و`sync` (الحساب والمؤشر) و`account` (عنوان الخادم والتوكن؛ لا يدخل النسخ الاحتياطي). الواجهتان تتحدثان عبر `BroadcastChannel`.

## الحساب والمزامنة (اختياري)
- يعمل كل شيء بلا حساب. الدخول عبر TAM (`/auth/login?redirect=` ← `launchWebAuthFlow` ← `#token=`)، والتوكن Bearer يُحفظ في مخزن `account`.
- يُشارك **المواقع والمجموعات فقط** (`items`, `sets`). الإعدادات والاختصارات والتراجع تبقى في المتصفح.
- كل كتابة تُسجَّل في `outbox` داخل المعاملة نفسها (`db.js: callTracked`)؛ `foundation/sync.js` (وحدة Foundation `tam-sync`، مع `prepare` وقفل `p009-cloud-sync`) يدفع ويسحب، والأحدث تعديلاً يفوز (`at`). الخادم من الوحدة نفسها؛ ملك المشروع: `app/Config/sync.php` (`items`/`sets` و`extension: true`) و`PlanLimits` و`services/account.js` (دخول الإضافة).
- أول دخول: كل ما هو محلي يُرسَل بصيغة «تعبئة فقط» (`CLAIM_AT`) فلا يكتب فوق الحساب. حساب مختلف على المتصفح نفسه يمسح بيانات القديم.
- التكرار بين المتصفحات: `domain/cloud-records.js: planDedupe` (تطبّقه كل الأجهزة بالنتيجة نفسها): مجموعات بالاسم نفسه ← الأقدم، مواقع بالرابط نفسه ← الأحدث استعمالاً، رمز اختصار مكرر ← الأحدث يحتفظ به.
- الخادم: `app/` (Slim) بقاعدته الخاصة: `users` + `records`؛ `POST /api/sync` و`GET /api/auth/me`؛ CORS لأصول الإضافات فقط (`app/Middleware/Cors.php`). حدود الخطة في `PlanLimits`.
- الصلاحية الاختيارية `identity` تُطلب عند الضغط على «تسجيل الدخول» فقط.

## خاص بهذا المشروع
- لا `chrome.*` خارج `src/js/browser/`.
- لا إغلاق تبويب قبل نجاح الحفظ.
- لا صلاحيات مواقع ولا Content Scripts (والخادم يتحدث إليه بـ CORS لا بـ host_permissions).
- لا SW ولا PWA (الإضافة صفحات محلية).
- الصلاحيات: `tabs` و`contextMenus` و`sidePanel` فقط + اختيارية `identity` وحدها (يفرضها `scripts/check.project.mjs`).
- محذوف عمداً من v1: Spaces، QR، Dashboard مستقل. محفوظ في `docs/ROADMAP.md`؛ لا تُضف قبل قرار صريح.

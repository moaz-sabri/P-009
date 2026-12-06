# P-009 — Tab Shelf

## ما هو
إضافة متصفح محلية تحفظ التبويبات غير المستعملة وتعيدها في الوقت المناسب بدل دفنها في أرشيف. المواصفة الكاملة: `docs/ARCHITECTURE.md`.

## النوع
`frontend` + إضافة `browser-extension` (انظر `decisions/0012` في Foundation).

## المجالات (domain)
| المجال | الملفات | ملاحظات |
|---|---|---|
| العمر | `domain/lifecycle.js` | يُحسب من `touchedAt`، لا يُخزَّن |
| الروابط | `domain/url-normalize.js` | إزالة fragment و`utm_*` فقط |
| الرموز | `domain/shortcut-code.js` | فريدة، مطابقة وحيدة/جزئية |
| اليوم | `domain/today.js` | حتى 5: `لاحقاً` المستحقة ثم الأقدم «يبهت» |

## البيانات
- IndexedDB `p009`: `items`, `sets`, `settings` (المخطط في `src/js/domain/schema.js`). الواجهتان تتحدثان عبر `BroadcastChannel`.

## خاص بهذا المشروع
- لا `chrome.*` خارج `src/js/browser/`.
- لا إغلاق تبويب قبل نجاح الحفظ.
- لا صلاحيات مواقع ولا Content Scripts.
- لا SW ولا PWA (الإضافة صفحات محلية).
- الصلاحيات: `tabs` و`contextMenus` و`sidePanel` فقط (يفرضها `scripts/check.project.mjs`).
- محذوف عمداً من v1: Spaces، QR، Dashboard مستقل. محفوظ في `docs/ROADMAP.md`؛ لا تُضف قبل قرار صريح.

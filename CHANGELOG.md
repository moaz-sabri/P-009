# Changelog

## [Unreleased]
### Added
- `npm run package` also writes the store package `release/tab-shelf-extension-<version>.zip` (Foundation 2.4.0).
- 128×128 icon (`icons/icon-128.png`, rendered from `icon.svg`) in `manifest.json`, as the extension stores expect.
### Changed
- Account sign-in and sync come from the Foundation `tam-sync` module (Standard 2.4.0): `services/cloud.js` is gone; synced stores and extension sign-in are set in `app/Config/sync.php`.

## [1.2.0] - 2026-12-08
### Added
- Optional account (sign in with TAM from Settings): saved sites and groups sync between browsers and devices; settings and shortcuts stay per browser. Everything works without an account.
- Local data is merged into the account at first sign-in; the latest edit wins; duplicate sites and groups from different browsers are merged the same way on every device.
- Server (`app/`, Slim + MySQL) with its own database, plan limits and CORS for extension origins.
### Changed
- Project type is now full-stack: the extension builds into `public/` (load that folder as the unpacked extension).
- The manifest gains the optional permission `identity` (asked only when you press Sign in). Database v2 (outbox, sync, account).

## [1.1.0] - 2026-12-07
### Added
- Grid view (icons only) next to the list view, in the panel and the shelf; remembered in settings.
- Shortcuts: save the current page at once (Alt+Shift+A) with a group picker in the panel, search (Alt+Shift+F), and up to 8 group shortcuts (Alt+Shift+1 for the first) bound in Settings.
### Removed
- The intent list (none / later / reference) from the save area; the star pin on the shelf stays.

## [1.0.0] - 2026-12-06
### Added
- Tab Shelf: local-only shelf for saved sites with a life cycle (fresh, fading, expired, trash, purge).
- Side panel, Today list (up to 5), Triage, launcher codes and 8 customizable shortcut slots.
- Quick-save context menu, groups as accordion, save-and-close with undo, JSON backup.
- Opening a site switches to its already-open tab; pages of one site appear as branches.

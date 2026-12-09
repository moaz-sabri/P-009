// Shelf page: shell + five pages (shelf, triage, trash, settings, guide).
import { createHost } from "./browser/api.js";
import { icon, registerIcons } from "./foundation/ui/icons.js";
import { navLink, pageHead } from "./foundation/ui/components.js";
import { i18n, t } from "./i18n.js";
import { openDb } from "./repositories/db.js";
import { createItemsRepo } from "./repositories/items-repo.js";
import { createSettingsRepo } from "./repositories/settings-repo.js";
import { createSetsRepo } from "./repositories/sets-repo.js";
import { createAccountRepo } from "./repositories/account-repo.js";
import { createAccountService } from "./services/account.js";
import { createCloudSession } from "./services/cloud-session.js";
import { createSync } from "./services/sync.js";
import { theme } from "./theme.js";
import { guidePage } from "./ui/guide-page.js";
import { settingsPage } from "./ui/settings-page.js";
import { shelfPage } from "./ui/shelf-page.js";
import { trashPage } from "./ui/trash-page.js";
import { triagePage } from "./ui/triage-page.js";

registerIcons({ trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" });
const PAGES = {
    shelf: { icon: "folder", render: shelfPage },
    triage: { icon: "today", render: triagePage },
    trash: { icon: "trash", render: trashPage },
    settings: { icon: "settings", render: settingsPage },
    guide: { icon: "help", render: guidePage }
};

i18n.setLang(i18n.detect());
i18n.apply();
theme.apply();

const db = await openDb();
addEventListener("pagehide", () => db.close());
const sync = createSync();
const leave = [];
const host = createHost();
let cloud;
const changed = () => cloud?.schedule();
const itemsRepo = createItemsRepo(db, changed);
const setsRepo = createSetsRepo(db, changed);
cloud = createCloudSession({ db, account: createAccountService({ repo: createAccountRepo(db), host }), itemsRepo, setsRepo, notify: () => sync.notify() });
const ctx = {
    itemsRepo, setsRepo, settingsRepo: createSettingsRepo(db), host, sync, cloud,
    now: Date.now, rerender: () => render(), onLeave: fn => leave.push(fn)
};

let token = 0;
async function render() {
    const mine = ++token;
    leave.splice(0).forEach(fn => fn());
    const name = location.hash.slice(1) in PAGES ? location.hash.slice(1) : "shelf";
    document.getElementById("nav").replaceChildren(...Object.entries(PAGES).map(([key, p]) => navLink(`#${key}`, t(`nav.${key}`), icon(p.icon), key === name)));
    const page = await PAGES[name].render(ctx);
    if (mine === token) document.getElementById("main").replaceChildren(pageHead(t(`nav.${name}`)), page);
}

document.getElementById("theme-toggle").addEventListener("click", () => theme.toggle());
addEventListener("hashchange", render);
sync.onChange(render);
await render();
addEventListener("online", () => cloud.run());
document.addEventListener("visibilitychange", () => { if (!document.hidden) cloud.run(); });
cloud.init().then(render);

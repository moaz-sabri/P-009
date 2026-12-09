// Side panel entry: wires the database, the browser adapter and the view.
import { createHost } from "./browser/api.js";
import { i18n } from "./i18n.js";
import { openDb } from "./repositories/db.js";
import { createItemsRepo } from "./repositories/items-repo.js";
import { createSettingsRepo } from "./repositories/settings-repo.js";
import { createSetsRepo } from "./repositories/sets-repo.js";
import { createAccountRepo } from "./repositories/account-repo.js";
import { createAccountService } from "./services/account.js";
import { createCloudSession } from "./services/cloud-session.js";
import { createSync } from "./services/sync.js";
import { theme } from "./theme.js";
import { mountPanel } from "./ui/panel-view.js";

i18n.setLang(i18n.detect());
i18n.apply();
theme.apply();

const db = await openDb();
addEventListener("pagehide", () => db.close());
const host = createHost();
const sync = createSync();
let cloud;
const changed = () => cloud?.schedule();
const itemsRepo = createItemsRepo(db, changed);
const setsRepo = createSetsRepo(db, changed);
cloud = createCloudSession({ db, account: createAccountService({ repo: createAccountRepo(db), host }), itemsRepo, setsRepo, notify: () => sync.notify() });
await mountPanel({ root: document.getElementById("main"), itemsRepo, setsRepo, settingsRepo: createSettingsRepo(db), host, sync });
cloud.init();   // the panel does not wait for the account

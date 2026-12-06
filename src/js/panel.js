// Side panel entry: wires the database, the browser adapter and the view.
import { createHost } from "./browser/api.js";
import { i18n } from "./i18n.js";
import { openDb } from "./repositories/db.js";
import { createItemsRepo } from "./repositories/items-repo.js";
import { createSettingsRepo } from "./repositories/settings-repo.js";
import { createSetsRepo } from "./repositories/sets-repo.js";
import { createSync } from "./services/sync.js";
import { theme } from "./theme.js";
import { mountPanel } from "./ui/panel-view.js";

i18n.setLang(i18n.detect());
i18n.apply();
theme.apply();

const db = await openDb();
addEventListener("pagehide", () => db.close());
await mountPanel({
    root: document.getElementById("main"),
    itemsRepo: createItemsRepo(db),
    setsRepo: createSetsRepo(db),
    settingsRepo: createSettingsRepo(db),
    host: createHost(),
    sync: createSync()
});

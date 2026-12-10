// MV3 service worker. Holds no state: every run opens the database, works, closes.
import { createHost } from "./browser/api.js";
import { openDb } from "./repositories/db.js";
import { createItemsRepo } from "./repositories/items-repo.js";
import { createSettingsRepo } from "./repositories/settings-repo.js";
import { createSetsRepo } from "./repositories/sets-repo.js";
import { runMaintenance } from "./services/maintenance.js";
import { parseSlotCommand } from "./domain/slots.js";
import { openSlot } from "./services/launcher.js";
import { parseGroupCommand } from "./domain/panel-commands.js";
import { quickSave, requestPanel } from "./services/quick.js";
import { handleMenuClick, rebuildMenus } from "./services/menus.js";
import { createAccountRepo } from "./repositories/account-repo.js";
import { createAccountService } from "./services/account.js";
import { createCloudSession } from "./services/cloud-session.js";
import { createSync } from "./services/sync.js";

const host = createHost();
const sync = createSync();

async function withRepos(fn) {
    const db = await openDb();
    try {
        const itemsRepo = createItemsRepo(db);
        const setsRepo = createSetsRepo(db);
        const session = createCloudSession({ db, account: createAccountService({ repo: createAccountRepo(db), host }), itemsRepo, setsRepo, notify: () => sync.notify() });
        // After a save, the account gets it at once (best effort: offline or signed out, it waits in the outbox).
        const push = () => session.run().catch(() => {});
        return await fn({ itemsRepo, setsRepo, settingsRepo: createSettingsRepo(db), push });
    } finally {
        db.close();
    }
}

const refresh = () => withRepos(async repos => {
    await runMaintenance({ ...repos, host, now: Date.now() });
    await rebuildMenus({ ...repos, host });
});

const enablePanel = () => host.enablePanelOnClick().catch(() => {});
enablePanel(); // the icon opens the side panel

// A shortcut is a user gesture, so the panel can open at once.
const flashBadge = async text => {
    await host.setBadge(text);
    await new Promise(resolve => setTimeout(resolve, 1200));
};

host.onCommand((command, tab) => {
    if (command === "open-panel" && tab?.windowId != null) return void host.openPanel(tab.windowId).catch((error) => console.warn("[panel] cannot open", error));
    const panelCommand = command === "save-current" || command === "search" || parseGroupCommand(command);
    if (panelCommand && tab?.windowId != null) {
        host.openPanel(tab.windowId).catch((error) => console.warn("[panel] cannot open", error)); // first, while the key press still counts as a gesture
        withRepos(async repos => {
            const now = Date.now();
            if (command === "save-current") {
                const item = await quickSave({ tab, ...repos, now });
                if (!item) return void (await flashBadge("?"));
                await flashBadge("✓");
            } else if (command === "search") {
                await requestPanel({ settingsRepo: repos.settingsRepo, intent: { type: "search" }, now });
            } else {
                const setId = (await repos.settingsRepo.get()).groupSlots?.[panelCommand] ?? null;
                await requestPanel({ settingsRepo: repos.settingsRepo, intent: { type: "group", setId }, now });
            }
            sync.notify();
            await runMaintenance({ ...repos, host, now: Date.now() });
            await repos.push();
        });
        return;
    }
    const n = parseSlotCommand(command);
    if (n) {
        // One shortcut, one site: open it at once. An empty slot shows "?" on the icon.
        withRepos(async repos => {
            const item = await openSlot({ n, settings: await repos.settingsRepo.get(), itemsRepo: repos.itemsRepo, host, now: Date.now() });
            if (item) sync.notify(); else await flashBadge("?");
            await runMaintenance({ ...repos, host, now: Date.now() });
            await repos.push();
        });
    }
});

host.onInstalled(details => {
    host.setBadgeColor("#0d6efd");
    if (details.reason === "install") host.openTab(host.extensionUrl("index.html#guide"));
    refresh();
});
host.onStartup(refresh);
sync.onChange(refresh);

host.onMenuClick((info, tab) => withRepos(async repos => {
    const saved = await handleMenuClick({ info, tab, ...repos, now: Date.now() });
    if (saved) {
        sync.notify();
        await flashBadge("✓"); // the only feedback a context menu can give
    }
    await runMaintenance({ ...repos, host, now: Date.now() });
    await repos.push();
}));

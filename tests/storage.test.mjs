import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { DAY, trash } from "../src/js/domain/lifecycle.js";
import { DEFAULT_SETTINGS, createItem, createSet } from "../src/js/domain/schema.js";
import { openDb } from "../src/js/repositories/db.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { createSetsRepo } from "../src/js/repositories/sets-repo.js";
import { createSettingsRepo } from "../src/js/repositories/settings-repo.js";
import { runMaintenance } from "../src/js/services/maintenance.js";
import { createSync } from "../src/js/services/sync.js";
import { createHost } from "../src/js/browser/api.js";

const NOW = 1_800_000_000_000;
const make = (url, now = NOW, extra = {}) => createItem({ url, normalizedUrl: url, title: url, ...extra }, now);

async function setup() {
    const db = await openDb(new IDBFactory());
    return { db, itemsRepo: createItemsRepo(db), setsRepo: createSetsRepo(db), settingsRepo: createSettingsRepo(db) };
}

test("createItem: ref intent pins, unknown intent is ignored", () => {
    assert.equal(make("https://a.com", NOW, { intent: "ref" }).state, "pinned");
    assert.equal(make("https://a.com", NOW, { intent: "later" }).state, "shelf");
    assert.equal(make("https://a.com", NOW, { intent: "weird" }).intent, null);
    assert.equal(make("https://www.a.com/x").domain, "a.com");
});

test("items repo: put, get, findByUrl prefers live, remove", async () => {
    const { itemsRepo } = await setup();
    const live = make("https://a.com");
    const dead = trash(make("https://a.com"), NOW);
    await itemsRepo.putMany([dead, live, make("https://b.com")]);
    assert.equal((await itemsRepo.getAll()).length, 3);
    assert.equal((await itemsRepo.findByUrl("https://a.com")).id, live.id);
    assert.equal(await itemsRepo.findByUrl("https://none.com"), null);
    assert.equal(await itemsRepo.get("missing"), null);
    await itemsRepo.removeMany([live.id, dead.id]);
    assert.equal((await itemsRepo.getAll()).length, 1);
});

test("sets repo and settings repo", async () => {
    const { setsRepo, settingsRepo } = await setup();
    const s = createSet("Dec 6 · github.com", NOW);
    await setsRepo.put(s);
    assert.equal((await setsRepo.getAll())[0].auto, true);
    await setsRepo.put({ ...s, name: "Research", auto: false });
    assert.equal((await setsRepo.get(s.id)).auto, false);

    assert.deepEqual(await settingsRepo.get(), DEFAULT_SETTINGS);
    await settingsRepo.set("freshDays", 3);
    assert.equal((await settingsRepo.get()).freshDays, 3);
    await assert.rejects(() => settingsRepo.set("nope", 1), /unknown setting/);
});

test("maintenance: purges old trash, badge counts today", async () => {
    const { itemsRepo, settingsRepo } = await setup();
    const oldTrash = trash(make("https://old.com", NOW - 31 * DAY), NOW - 31 * DAY);
    const newTrash = trash(make("https://new.com", NOW - 5 * DAY), NOW - 5 * DAY);
    const later = make("https://later.com", NOW - 2 * DAY, { intent: "later" });
    await itemsRepo.putMany([oldTrash, newTrash, later, make("https://fresh.com")]);

    const badges = [];
    const host = { setBadge: async text => { badges.push(text); } };
    const r = await runMaintenance({ itemsRepo, settingsRepo, host, now: NOW });
    assert.deepEqual(r, { purged: 1, today: 1 });
    assert.deepEqual(badges, ["1"]);
    assert.equal((await itemsRepo.getAll()).length, 3);

    await itemsRepo.remove(later.id);
    await runMaintenance({ itemsRepo, settingsRepo, host, now: NOW });
    assert.equal(badges.at(-1), "");
});

test("sync: notifies listeners, unsubscribe stops it", () => {
    const channels = [];
    class Fake {
        constructor() { this.l = new Set(); channels.push(this); }
        postMessage(data) { channels.filter(c => c !== this).forEach(c => c.l.forEach(f => f({ data }))); }
        addEventListener(_, f) { this.l.add(f); }
        removeEventListener(_, f) { this.l.delete(f); }
        close() {}
    }
    const a = createSync({ Channel: Fake });
    const b = createSync({ Channel: Fake });
    const got = [];
    const off = b.onChange(m => got.push(m.type));
    a.notify();
    off();
    a.notify("again");
    assert.deepEqual(got, ["changed"]);
    assert.doesNotThrow(() => createSync({ Channel: null }).notify());
});

test("host adapter maps to the extension API", async () => {
    const calls = [];
    const api = {
        tabs: {
            query: async q => { calls.push(["query", q]); return [{ id: 7 }]; },
            remove: async ids => calls.push(["remove", ids]),
            create: async o => calls.push(["create", o]),
            update: async o => calls.push(["update", o])
        },
        runtime: { getURL: p => `ext://${p}`, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
        action: { setBadgeText: async o => calls.push(["badge", o]), setBadgeBackgroundColor: async o => calls.push(["color", o]) },
        sidePanel: { open: async o => calls.push(["panel", o]), setPanelBehavior: async o => calls.push(["behavior", o]) },
        commands: {
            onCommand: { addListener: fn => calls.push(["cmd", typeof fn]) },
            getAll: async () => [{ name: "open-slot-1", shortcut: "Alt+1" }, { name: "open-slot-2", shortcut: "" }]
        }
    };
    const listeners = [];
    api.tabs.onActivated = { addListener: fn => listeners.push(fn) };
    api.tabs.onUpdated = { addListener: fn => listeners.push(fn) };
    const host = createHost(api);
    assert.deepEqual(await host.currentTab(), { id: 7 });
    await host.closeTabs([1, 2]);
    await host.setBadge("3");
    assert.equal(host.extensionUrl("index.html"), "ext://index.html");
    await host.openPanel(4);
    await host.enablePanelOnClick();
    host.onCommand(() => {});
    assert.deepEqual(calls.find(c => c[0] === "panel"), ["panel", { windowId: 4 }]);
    assert.deepEqual(calls.find(c => c[0] === "behavior"), ["behavior", { openPanelOnActionClick: true }]);
    assert.deepEqual(await host.shortcuts(), { "open-slot-1": "Alt+1", "open-slot-2": "" });
    let changed = 0;
    host.onTabsChanged(() => { changed++; });
    listeners[0]();
    listeners[1](1, { title: "x" }); // a title change alone is ignored
    listeners[1](1, { status: "complete" });
    assert.equal(changed, 2);
    assert.deepEqual(calls.find(c => c[0] === "badge"), ["badge", { text: "3" }]);
    assert.deepEqual(calls.find(c => c[0] === "remove"), ["remove", [1, 2]]);
});

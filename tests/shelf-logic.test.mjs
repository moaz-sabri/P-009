import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { DAY, resolveLife, snooze, trash } from "../src/js/domain/lifecycle.js";
import { buildExport, parseImport, planMerge } from "../src/js/domain/export-format.js";
import { createItem, createSet, DEFAULT_SETTINGS } from "../src/js/domain/schema.js";
import { expiredItems, triageQueue } from "../src/js/domain/triage.js";
import { openDb } from "../src/js/repositories/db.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { createSetsRepo } from "../src/js/repositories/sets-repo.js";
import { createSettingsRepo } from "../src/js/repositories/settings-repo.js";
import { exportAll, importAll } from "../src/js/services/backup.js";
import { captureTabs, saveEntries } from "../src/js/services/capture.js";
import { handleMenuClick, menuModel, parseMenuId } from "../src/js/services/menus.js";

const NOW = 1_800_000_000_000;
const LIFE = resolveLife();
const mk = (url, o = {}, now = NOW) => ({ ...createItem({ url, normalizedUrl: url, title: url }, now), ...o });
const ago = d => NOW - d * DAY;

async function setup() {
    const db = await openDb(new IDBFactory());
    return { itemsRepo: createItemsRepo(db), setsRepo: createSetsRepo(db), settingsRepo: createSettingsRepo(db) };
}

test("triage queue: fading + expired, oldest first, no snoozed/pinned/trashed", () => {
    const items = [
        mk("https://fresh.com", { touchedAt: ago(1) }), mk("https://f.com", { touchedAt: ago(10) }), mk("https://e.com", { touchedAt: ago(50) }),
        snooze(mk("https://s.com", { touchedAt: ago(20) }), NOW), mk("https://p.com", { state: "pinned", touchedAt: ago(90) }),
        trash(mk("https://t.com", { touchedAt: ago(20) }), NOW)
    ];
    assert.deepEqual(triageQueue(items, NOW, LIFE).map(i => i.url), ["https://e.com", "https://f.com"]);
    assert.deepEqual(expiredItems(items, NOW, LIFE).map(i => i.url), ["https://e.com"]);
});

test("export → parse round trip drops lastUndo and rejects bad files", () => {
    const data = buildExport({ items: [mk("https://a.com")], sets: [createSet("S", NOW, false)], settings: { ...DEFAULT_SETTINGS, lastUndo: { at: 1 } } }, NOW);
    assert.equal("lastUndo" in data.settings, false);
    const parsed = parseImport(JSON.stringify(data));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.items.length, 1);
    assert.equal(parseImport("nope").reason, "json");
    assert.equal(parseImport('{"items":[]}').reason, "format");
    assert.equal(parseImport(JSON.stringify({ ...data, schemaVersion: 99 })).reason, "version");
    const bad = JSON.parse(JSON.stringify(data));
    bad.items.push({ id: "x" }, null);
    assert.equal(parseImport(JSON.stringify(bad)).dropped, 2);
});

test("merge skips known ids and live URLs, frees taken codes, orphans lose their set", () => {
    const existing = [mk("https://a.com", { id: "1", code: "y" })];
    const incoming = {
        items: [mk("https://a.com", { id: "2" }), mk("https://b.com", { id: "3", code: "y", setId: "gone" }), mk("https://c.com", { id: "1" }), mk("https://d.com", { id: "4", setId: "s1" })],
        sets: [{ id: "s1", name: "S", auto: false, createdAt: 1 }]
    };
    const plan = planMerge(incoming, existing, []);
    assert.deepEqual(plan.items.map(i => i.id), ["3", "4"]);
    assert.equal(plan.items[0].code, null);
    assert.equal(plan.items[0].setId, null);
    assert.equal(plan.items[1].setId, "s1");
    assert.equal(plan.skipped, 2);
    assert.equal(plan.sets.length, 1);
});

test("backup service: export then import into an empty shelf", async () => {
    const a = await setup();
    await a.itemsRepo.putMany([mk("https://a.com"), mk("https://b.com")]);
    const file = await exportAll({ ...a, now: NOW });
    assert.match(file.filename, /^tab-shelf-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal((await a.settingsRepo.get()).lastBackupAt, NOW);
    const b = await setup();
    assert.deepEqual(await importAll({ text: file.text, ...b }), { ok: true, added: 2, skipped: 0, dropped: 0 });
    assert.equal((await importAll({ text: file.text, ...b })).added, 0);
    assert.equal((await importAll({ text: "x", ...b })).ok, false);
});

test("a chosen set wins: new and renewed items move to it; no auto set", async () => {
    const s = await setup();
    const set = createSet("Research", NOW, false);
    await s.setsRepo.put(set);
    const host = { openBlank: async () => {}, closeTabs: async () => {}, openTab: async () => {} };
    await captureTabs({ ...s, host, tabs: [{ id: 1, url: "https://a.com", title: "a" }], now: NOW - DAY, windowTabCount: 9 });
    const r = await captureTabs({ ...s, host, setId: set.id, windowTabCount: 9, now: NOW,
        tabs: [{ id: 2, url: "https://a.com", title: "a" }, { id: 3, url: "https://b.com", title: "b" }] });
    assert.ok((await s.itemsRepo.getAll()).every(i => i.setId === set.id));
    assert.equal(r.undo.setId, null);
    assert.equal((await s.setsRepo.getAll()).length, 1);
});

test("menu model: one clickable entry without sets; sub-menu with named sets only", () => {
    const one = menuModel([], "en");
    assert.deepEqual(one.map(e => e.id), ["ts-save:"]);
    const sets = [
        { id: "a", name: "Work", auto: false, createdAt: 2 }, { id: "b", name: "100%", auto: false, createdAt: 3 }, { id: "c", name: "2026-12-06", auto: true, createdAt: 9 }
    ];
    const model = menuModel(sets, "ar");
    assert.deepEqual(model.map(e => e.id), ["ts-root", "ts-save:", "ts-sep", "ts-save:b", "ts-save:a"]);
    assert.equal(model[3].title, "100%%");
    assert.equal(model[1].title, "غير مصنف");
    assert.deepEqual(parseMenuId("ts-save:"), { setId: null });
    assert.deepEqual(parseMenuId("ts-save:b"), { setId: "b" });
    assert.equal(parseMenuId("other"), null);
});

test("menu click saves the page or the link without closing anything", async () => {
    const s = await setup();
    const tab = { id: 5, url: "https://page.com/x", title: "Page", favIconUrl: "https://page.com/f.ico" };
    assert.equal(await handleMenuClick({ info: { menuItemId: "ts-save:", pageUrl: tab.url }, tab, ...s, now: NOW }), true);
    assert.equal(await handleMenuClick({ info: { menuItemId: "ts-save:", pageUrl: tab.url, linkUrl: "https://link.com/y", selectionText: "A link" }, tab, ...s, now: NOW }), true);
    assert.equal(await handleMenuClick({ info: { menuItemId: "ts-save:", pageUrl: "chrome://x" }, tab: { id: 1, url: "chrome://x" }, ...s, now: NOW }), false);
    assert.equal(await handleMenuClick({ info: { menuItemId: "nope" }, tab, ...s, now: NOW }), false);
    const all = await s.itemsRepo.getAll();
    assert.deepEqual(all.map(i => i.title).sort(), ["A link", "Page"]);
    assert.equal(all.find(i => i.title === "Page").favicon, "https://page.com/f.ico");
    const r = await saveEntries({ entries: [{ url: "https://q.com", title: "q" }], setId: "s9", ...s, now: NOW });
    assert.equal(r.created[0].setId, "s9");
});

import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { DAY, trash } from "../src/js/domain/lifecycle.js";
import { searchItems } from "../src/js/domain/search.js";
import { autoSetName } from "../src/js/domain/set-name.js";
import { openDb } from "../src/js/repositories/db.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { createSetsRepo } from "../src/js/repositories/sets-repo.js";
import { captureTabs, undoCapture } from "../src/js/services/capture.js";
import { assignCode, openItem } from "../src/js/services/launcher.js";

const NOW = 1_800_000_000_000;
const tab = (id, url, extra = {}) => ({ id, url, title: `T${id}`, pinned: false, ...extra });

async function setup() {
    const db = await openDb(new IDBFactory());
    const log = [];
    const host = {
        openBlank: async () => log.push("blank"),
        closeTabs: async ids => log.push(["close", ids]),
        openTab: async (url, active) => log.push(["open", url, active]),
        navigateCurrent: async url => log.push(["nav", url])
    };
    return { itemsRepo: createItemsRepo(db), setsRepo: createSetsRepo(db), host, log };
}

test("capture one tab: saved, then closed", async () => {
    const s = await setup();
    const r = await captureTabs({ ...s, tabs: [tab(1, "https://a.com/x?utm_source=z#h")], intent: "later", now: NOW, windowTabCount: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.created.length, 1);
    assert.equal(r.created[0].normalizedUrl, "https://a.com/x");
    assert.equal(r.created[0].intent, "later");
    assert.deepEqual(s.log, [["close", [1]]]);
    assert.equal((await s.itemsRepo.getAll()).length, 1);
});

test("a failed save closes nothing", async () => {
    const s = await setup();
    s.itemsRepo.putMany = async () => { throw new Error("disk full"); };
    const r = await captureTabs({ ...s, tabs: [tab(1, "https://a.com")], now: NOW });
    assert.equal(r.ok, false);
    assert.deepEqual(s.log, []);
});

test("close failure keeps the data and is reported", async () => {
    const s = await setup();
    s.host.closeTabs = async () => { throw new Error("no tab"); };
    const r = await captureTabs({ ...s, tabs: [tab(1, "https://a.com")], now: NOW });
    assert.equal(r.ok, true);
    assert.equal(r.closeFailed, true);
    assert.equal((await s.itemsRepo.getAll()).length, 1);
});

test("skips browser pages and pinned tabs; dedupes the same URL", async () => {
    const s = await setup();
    const tabs = [tab(1, "chrome://settings"), tab(2, "https://a.com", { pinned: true }), tab(3, "https://b.com#x"), tab(4, "https://b.com#y")];
    const r = await captureTabs({ ...s, tabs, now: NOW, windowTabCount: 10 });
    assert.equal(r.skipped, 2);
    assert.equal(r.created.length, 1);
    assert.deepEqual(s.log, [["close", [3, 4]]]);
});

test("save all: auto set, and the window is never emptied", async () => {
    const s = await setup();
    const tabs = [tab(1, "https://github.com/a"), tab(2, "https://github.com/b"), tab(3, "https://php.net")];
    const r = await captureTabs({ ...s, tabs, now: NOW, windowTabCount: 3 });
    assert.equal(r.created.length, 3);
    const sets = await s.setsRepo.getAll();
    assert.equal(sets.length, 1);
    assert.equal(sets[0].auto, true);
    assert.match(sets[0].name, /github\.com$/);
    assert.ok(r.created.every(i => i.setId === sets[0].id));
    assert.deepEqual(s.log, ["blank", ["close", [1, 2, 3]]]);
});

test("re-saving renews instead of duplicating; trashed is restored without its code", async () => {
    const s = await setup();
    await captureTabs({ ...s, tabs: [tab(1, "https://a.com")], now: NOW - 20 * DAY, windowTabCount: 5 });
    const old = (await s.itemsRepo.getAll())[0];
    const r = await captureTabs({ ...s, tabs: [tab(2, "https://a.com#again")], intent: "ref", now: NOW, windowTabCount: 5 });
    assert.equal(r.renewed.length, 1);
    const all = await s.itemsRepo.getAll();
    assert.equal(all.length, 1);
    assert.equal(all[0].id, old.id);
    assert.equal(all[0].touchedAt, NOW);
    assert.equal(all[0].state, "pinned");

    await s.itemsRepo.put({ ...trash(all[0], NOW), code: "a" });
    await captureTabs({ ...s, tabs: [tab(3, "https://a.com")], now: NOW + DAY, windowTabCount: 5 });
    const back = (await s.itemsRepo.getAll())[0];
    assert.equal(back.state, "shelf");
    assert.equal(back.code, null);
});

test("undo: removes new items, restores renewed ones, reopens tabs", async () => {
    const s = await setup();
    await captureTabs({ ...s, tabs: [tab(1, "https://a.com")], now: NOW - 10 * DAY, windowTabCount: 9 });
    const before = (await s.itemsRepo.getAll())[0];
    s.log.length = 0;
    const r = await captureTabs({ ...s, tabs: [tab(2, "https://a.com"), tab(3, "https://b.com")], now: NOW, windowTabCount: 9 });
    await undoCapture({ undo: r.undo, ...s });
    const all = await s.itemsRepo.getAll();
    assert.equal(all.length, 1);
    assert.equal(all[0].touchedAt, before.touchedAt);
    assert.equal((await s.setsRepo.getAll()).length, 0);
    assert.deepEqual(s.log.filter(l => l[0] === "open").map(l => l[1]).sort(), ["https://a.com", "https://b.com"]);
});

test("launcher: assign code rules, open renews", async () => {
    const s = await setup();
    const t = tab(1, "https://github.com", { title: "GitHub" });
    assert.deepEqual(await assignCode({ tab: t, code: "bad code", ...s, now: NOW }), { ok: false, reason: "invalid" });
    assert.equal((await assignCode({ tab: tab(2, "chrome://x"), code: "x", ...s, now: NOW })).reason, "unsavable");
    const ok = await assignCode({ tab: t, code: "Y", ...s, now: NOW });
    assert.equal(ok.ok, true);
    assert.equal(ok.item.code, "y");
    assert.equal((await assignCode({ tab: tab(3, "https://php.net"), code: "y", ...s, now: NOW })).reason, "taken");
    assert.equal((await assignCode({ tab: t, code: "y", ...s, now: NOW })).ok, true); // same item may keep its code

    await openItem({ item: ok.item, ...s, now: NOW + DAY });
    assert.equal((await s.itemsRepo.get(ok.item.id)).touchedAt, NOW + DAY);
    assert.deepEqual(s.log.at(-1), ["open", "https://github.com", undefined]);
});

test("search order and set name", () => {
    const mk = (id, o) => ({ id, state: "shelf", touchedAt: 1, title: "", url: "", domain: "", note: "", code: null, ...o });
    const items = [
        mk("a", { title: "my y notes", touchedAt: 5 }),
        mk("b", { code: "yt", title: "YouTube", touchedAt: 1 }),
        mk("c", { code: "y", title: "GitHub", touchedAt: 1 }),
        mk("d", { code: "y2", title: "x", state: "trashed" })
    ];
    assert.deepEqual(searchItems("y", items).map(i => i.id), ["c", "b", "a"]);
    assert.deepEqual(searchItems("", items), []);
    assert.equal(autoSetName([{ domain: "a.com" }, { domain: "b.com" }, { domain: "b.com" }], NOW), "2027-01-15 · b.com");
    assert.equal(autoSetName([], NOW), "2027-01-15");
});

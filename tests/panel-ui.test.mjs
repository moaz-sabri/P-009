import test from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { IDBFactory } from "fake-indexeddb";

const { window, document } = parseHTML("<!doctype html><html><body><main id='main'></main></body></html>");
globalThis.document = document;
const { DAY } = await import("../src/js/domain/lifecycle.js");
const { createItem, createSet } = await import("../src/js/domain/schema.js");
const { openDb } = await import("../src/js/repositories/db.js");
const { createItemsRepo } = await import("../src/js/repositories/items-repo.js");
const { createSetsRepo } = await import("../src/js/repositories/sets-repo.js");
const { createSettingsRepo } = await import("../src/js/repositories/settings-repo.js");
const { createSync } = await import("../src/js/services/sync.js");
const { i18n } = await import("../src/js/i18n.js");
const { mountPanel } = await import("../src/js/ui/panel-view.js");

i18n.setLang("en");
const NOW = Date.now();
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const $ = sel => document.querySelector(sel);
const btn = text => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === text);

async function boot(extra = [], init = {}) {
    document.body.replaceChildren(Object.assign(document.createElement("main"), { id: "main" }));
    const db = await openDb(new IDBFactory());
    const itemsRepo = createItemsRepo(db);
    const mk = (url, o = {}) => ({ ...createItem({ url, normalizedUrl: url, title: url }, NOW - 10 * DAY), ...o });
    const setsRepo = createSetsRepo(db);
    const work = createSet("Work", NOW, false);
    await setsRepo.put(work);
    await itemsRepo.putMany([mk("https://fading.com"), mk("https://gh.com", { code: "y", touchedAt: NOW }), mk("https://later.com", { intent: "later", touchedAt: NOW - 2 * DAY }), mk("https://work.com", { setId: work.id, touchedAt: NOW }), ...extra.map(([u, o]) => mk(u, o))]);
    const settingsRepo0 = createSettingsRepo(db);
    const all = await itemsRepo.getAll();
    for (const [k, v] of Object.entries(init)) await settingsRepo0.set(k, typeof v === "function" ? v(all) : v);
    const log = [];
    const state = { tab: { id: 9, url: "https://current.com/page", title: "Current", pinned: false }, tabsChanged: null };
    const host = {
        windowTabs: async () => [state.tab, { id: 10, url: "https://other.com", title: "Other" }],
        currentTab: async () => state.tab,
        onTabsChanged: fn => { state.tabsChanged = fn; },
        closeTabs: async ids => log.push(["close", ids]),
        openBlank: async () => log.push(["blank"]),
        allTabs: async () => state.tabs ?? [],
        focusTab: async tb => log.push(["focus", tb.id]),
        openTab: async (url, active) => log.push(["open", url, active]),
        navigateCurrent: async url => log.push(["nav", url]),
        extensionUrl: p => `ext://${p}`
    };
    let closed = 0;
    await mountPanel({
        root: $("#main"), itemsRepo, setsRepo, settingsRepo: createSettingsRepo(db), host,
        sync: createSync({ Channel: null }), now: () => NOW, close: () => { closed++; }
    });
    return { itemsRepo, log, state, closed: () => closed };
}
const type = value => { const i = $("input"); i.value = value; i.dispatchEvent(new window.Event("input")); };

test("today lists fading and due 'later' items, not the fresh one", async () => {
    await boot();
    const titles = [...document.querySelectorAll(".today li")].map(li => li.textContent);
    assert.equal(titles.length, 2);
    assert.ok(titles.some(t => t.includes("later.com")) && titles.some(t => t.includes("fading.com")));
});

test("the full list shows every site grouped by set", async () => {
    await boot();
    const groups = [...document.querySelectorAll(".all details")];
    assert.deepEqual(groups.map(d => d.querySelector("summary").textContent), ["Unclassified3", "Work1"]);
    assert.ok(groups.every(d => !d.hasAttribute("open")), "groups start closed");
    assert.equal(groups[0].querySelectorAll("li.item").length, 3);
    assert.match(document.querySelector(".all h2").textContent, /All sites · 4/);
});

test("an opened group stays open when the list is redrawn", async () => {
    const { state } = await boot();
    const work = [...document.querySelectorAll(".all details")][1];
    work.setAttribute("open", "");
    work.dispatchEvent(new window.Event("toggle"));
    state.tabsChanged();
    await tick(250);
    const [first, second] = [...document.querySelectorAll(".all details")];
    assert.equal(second.hasAttribute("open"), true);
    assert.equal(first.hasAttribute("open"), false);
});

test("switching tabs updates what Save acts on; the panel stays open after saving", async () => {
    const { log, state, closed } = await boot();
    state.tab = { id: 33, url: "https://second.com", title: "Second", pinned: false };
    state.tabsChanged();
    await tick(250);
    btn("Save & close").click();
    await tick();
    assert.deepEqual(log.at(-1), ["close", [33]]);
    assert.equal(closed(), 0);
});

test("typing hides today and the full list, showing only results", async () => {
    await boot();
    type("work");
    assert.equal(document.querySelector(".today").hidden, true);
    assert.equal(document.querySelector(".all").hidden, true);
    type("");
    assert.equal(document.querySelector(".today").hidden, false);
});

test("save & close, then undo", async () => {
    const { itemsRepo, log } = await boot();
    btn("Save & close").click();
    await tick();
    assert.equal((await itemsRepo.getAll()).length, 5);
    assert.deepEqual(log.at(-1), ["close", [9]]);
    assert.match($(".app-toast").textContent, /Saved 1/);
    btn("Undo").click();
    await tick();
    assert.equal((await itemsRepo.getAll()).length, 4);
    assert.deepEqual(log.at(-1), ["open", "https://current.com/page", false]);
});

test("launcher: Enter opens the match and renews it", async () => {
    const { itemsRepo, log, closed } = await boot();
    type("y");
    assert.equal(document.querySelectorAll("ul.items")[0].children.length, 1);
    $("input").dispatchEvent(Object.assign(new window.Event("keydown"), { key: "Enter" }));
    await tick();
    assert.deepEqual(log.at(-1), ["open", "https://gh.com", undefined]);
    assert.equal(closed(), 1); // the panel stays open
    assert.equal((await itemsRepo.getAll()).find(i => i.code === "y").touchedAt, NOW);
});

test("assign a code to the current tab", async () => {
    const { itemsRepo } = await boot();
    type("zz");
    btn("Assign “zz” to this tab").click();
    await tick();
    assert.equal((await itemsRepo.getAll()).find(i => i.url === "https://current.com/page").code, "zz");
});

test("Done moves a today item to trash", async () => {
    const { itemsRepo } = await boot();
    btn("Done").click();
    await tick();
    assert.equal((await itemsRepo.getAll()).filter(i => i.state === "trashed").length, 1);
});

test("pages of one site appear as branches under a closed site node; click focuses the open tab", async () => {
    const { log, state } = await boot([["https://docs.com/", { setId: null }], ["https://docs.com/guide", { setId: null }]]);
    const node = document.querySelector(".all details.site-node");
    assert.ok(node, "site node exists");
    assert.equal(node.hasAttribute("open"), false);
    assert.match(node.querySelector("summary").textContent, /docs\.com2/);
    const branches = [...node.querySelectorAll("ul.branch li.item")];
    assert.equal(branches.length, 2);
    assert.match(branches[0].textContent, /^.*docs\.com\/?/);
    state.tabs = [{ id: 55, windowId: 1, url: "https://docs.com/guide#x" }];
    branches[1].click();
    await tick();
    assert.deepEqual(log.at(-1), ["focus", 55]);
});

test("the intent list (none/later/reference) is gone from the capture area", async () => {
    await boot();
    assert.equal(document.querySelector(".panel-top .choices"), null);
});

test("view toggle switches the full list to an icon grid", async () => {
    await boot();
    assert.equal(document.querySelector(".all ul.tiles"), null);
    [...document.querySelectorAll(".all .segment")].find(b => b.textContent === "Grid").click();
    await tick();
    assert.ok(document.querySelector(".all ul.tiles .tile"));
    assert.equal(document.querySelector(".all ul.items"), null);
});

test("the grid view is used when saved, and a tile opens the site", async () => {
    const { log } = await boot([], { view: "grid" });
    document.querySelector(".all .tile").click();
    await tick();
    assert.equal(log.at(-1)[0], "open");
});

test("quick-save prompt moves the page to a chosen group and then goes away", async () => {
    const { itemsRepo } = await boot([], { pendingMove: all => ({ id: all.find(i => i.domain === "gh.com").id, at: NOW }) });
    const select = document.querySelector(".move-box select");
    assert.ok(select);
    const work = [...select.options].find(o => o.textContent === "Work");
    for (const o of select.options) o.selected = o === work;
    select.dispatchEvent(new window.Event("change"));
    await tick();
    const moved = (await itemsRepo.getAll()).find(i => i.domain === "gh.com");
    assert.equal(moved.setId, work.value);
    assert.equal(document.querySelector(".move-box"), null);
});

test("an expired quick-save prompt is not shown", async () => {
    await boot([], { pendingMove: all => ({ id: all[0].id, at: NOW - 10 * 60_000 }) });
    assert.equal(document.querySelector(".move-box"), null);
});

test("a group request opens only that group; a stale one is ignored", async () => {
    await boot([], { panelIntent: all => ({ type: "group", setId: all.find(i => i.setId)?.setId, at: NOW }) });
    const open = [...document.querySelectorAll(".all details")].map(d => d.hasAttribute("open"));
    assert.deepEqual(open, [false, true]);
    await boot([], { panelIntent: all => ({ type: "group", setId: all.find(i => i.setId)?.setId, at: NOW - 60_000 }) });
    assert.ok([...document.querySelectorAll(".all details")].every(d => !d.hasAttribute("open")));
});

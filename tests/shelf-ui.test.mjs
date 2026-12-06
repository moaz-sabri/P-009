import test from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { IDBFactory } from "fake-indexeddb";

const { window, document } = parseHTML("<!doctype html><html><body></body></html>");
globalThis.document = document;
const { DAY } = await import("../src/js/domain/lifecycle.js");
const { createItem, createSet } = await import("../src/js/domain/schema.js");
const { openDb } = await import("../src/js/repositories/db.js");
const { createItemsRepo } = await import("../src/js/repositories/items-repo.js");
const { createSetsRepo } = await import("../src/js/repositories/sets-repo.js");
const { createSettingsRepo } = await import("../src/js/repositories/settings-repo.js");
const { createSync } = await import("../src/js/services/sync.js");
const { i18n } = await import("../src/js/i18n.js");
const { shelfPage } = await import("../src/js/ui/shelf-page.js");
const { triagePage } = await import("../src/js/ui/triage-page.js");
const { trashPage } = await import("../src/js/ui/trash-page.js");
const { settingsPage } = await import("../src/js/ui/settings-page.js");
const { guidePage } = await import("../src/js/ui/guide-page.js");

i18n.setLang("en");
const NOW = Date.now();
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const btn = text => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === text);
const mk = (url, o = {}) => ({ ...createItem({ url, normalizedUrl: url, title: url }, NOW - 1 * DAY), ...o });
const ago = d => NOW - d * DAY;

async function boot(items = [], sets = []) {
    document.body.replaceChildren();
    const db = await openDb(new IDBFactory());
    const itemsRepo = createItemsRepo(db);
    const setsRepo = createSetsRepo(db);
    await itemsRepo.putMany(items);
    for (const s of sets) await setsRepo.put(s);
    const log = [];
    const leaves = [];
    const ctx = {
        itemsRepo, setsRepo, settingsRepo: createSettingsRepo(db), sync: createSync({ Channel: null }), now: () => NOW,
        host: { openTab: async (url, active) => log.push(["open", url, active]), shortcuts: async () => ({ "open-slot-1": "Alt+1" }) }, rerender: () => log.push("rerender"), onLeave: fn => leaves.push(fn)
    };
    const mount = async page => { document.body.replaceChildren(await page(ctx)); };
    return { ctx, log, leaves, mount };
}

test("shelf: empty state points to the guide", async () => {
    const { mount } = await boot();
    await mount(shelfPage);
    assert.match(document.body.textContent, /The shelf is empty/);
});

test("shelf: unclassified first, then sets; search filters; trash works; backup reminder shows", async () => {
    const work = createSet("Work", NOW, false);
    const { ctx, mount } = await boot([mk("https://a.com"), mk("https://b.com", { setId: work.id }), mk("https://c.com")], [work]);
    await mount(shelfPage);
    const headings = [...document.querySelectorAll("h2")].map(h => h.textContent);
    assert.match(headings[0], /^Unclassified/);
    assert.match(headings[1], /^Work/);
    assert.match(document.body.textContent, /not saved a backup/);

    const closed = [...document.querySelectorAll("details.doc")];
    assert.equal(closed.length, 2);
    assert.ok(closed.every(d => !d.hasAttribute("open")), "groups start closed");

    const search = document.querySelector("input[type=search]");
    search.value = "b.com";
    search.dispatchEvent(new window.Event("input"));
    assert.equal(document.querySelectorAll("li.item").length, 1);
    assert.deepEqual([...document.querySelectorAll("details.doc")].map(d => d.hasAttribute("open")), [true]); // a search opens its matches

    search.value = "";
    search.dispatchEvent(new window.Event("input"));
    btn("×").click();
    await tick();
    assert.equal((await ctx.itemsRepo.getAll()).filter(i => i.state === "trashed").length, 1);
});

test("triage: shows the oldest first; D trashes, K keeps, Shift+D trashes all expired", async () => {
    const { ctx, leaves, mount } = await boot([mk("https://old.com", { touchedAt: ago(60) }), mk("https://mid.com", { touchedAt: ago(40) }), mk("https://fade.com", { touchedAt: ago(10) }), mk("https://new.com")]);
    await mount(triagePage);
    assert.match(document.body.textContent, /old\.com/);
    assert.match(document.body.textContent, /1 of 3/);
    document.dispatchEvent(Object.assign(new window.Event("keydown"), { code: "KeyK" }));
    await tick();
    assert.match(document.body.textContent, /mid\.com/);
    assert.equal((await ctx.itemsRepo.getAll()).find(i => i.url === "https://old.com").touchedAt, NOW);
    document.dispatchEvent(Object.assign(new window.Event("keydown"), { code: "KeyD" }));
    await tick();
    assert.equal((await ctx.itemsRepo.getAll()).find(i => i.url === "https://mid.com").state, "trashed");
    assert.equal(leaves.length, 1);
    leaves[0]();
});

test("triage: bulk trash of expired", async () => {
    const { ctx, mount } = await boot([mk("https://e1.com", { touchedAt: ago(50) }), mk("https://e2.com", { touchedAt: ago(70) }), mk("https://f.com", { touchedAt: ago(10) })]);
    await mount(triagePage);
    btn("Trash all expired (2) — Shift+D").click();
    await tick();
    assert.deepEqual((await ctx.itemsRepo.getAll()).filter(i => i.state === "trashed").map(i => i.url).sort(), ["https://e1.com", "https://e2.com"]);
});

test("trash: restore", async () => {
    const { ctx, mount } = await boot([mk("https://x.com", { state: "trashed", touchedAt: ago(3) })]);
    await mount(trashPage);
    assert.match(document.body.textContent, /Deleted in 27 days/);
    btn("↺").click();
    await tick();
    assert.equal((await ctx.itemsRepo.getAll())[0].state, "shelf");
});

test("settings: valid durations are saved, invalid ones are refused", async () => {
    const { ctx, mount } = await boot();
    await mount(settingsPage);
    const [fresh, fading, trashDays] = [...document.querySelectorAll("input[type=number]")];
    fresh.value = "3"; fading.value = "20"; trashDays.value = "10";
    btn("Save").click();
    await tick();
    assert.deepEqual((await ctx.settingsRepo.get()), { ...(await ctx.settingsRepo.get()), freshDays: 3, fadingDays: 20, trashDays: 10 });
    fresh.value = "25";
    btn("Save").click();
    await tick();
    assert.equal((await ctx.settingsRepo.get()).freshDays, 3);
    assert.match(document.querySelector(".app-toast").textContent, /Invalid values/);
});

test("guide: nine sections with the shortcut", async () => {
    const { mount } = await boot();
    await mount(guidePage);
    assert.equal(document.querySelectorAll("details").length, 9);
    assert.match(document.body.textContent, /Alt\+Shift\+S/);
});

test("slots: show the bound site and the current key; invalid codes are refused; valid ones are saved", async () => {
    const { ctx, log, mount } = await boot([mk("https://gh.com", { code: "gh", title: "GitHub" })]);
    await mount(settingsPage);
    assert.match(document.body.textContent, /Alt\+1/);
    assert.match(document.body.textContent, /No key/);
    const slots = [...document.querySelectorAll("input[type=text]")];
    assert.equal(slots.length, 8);
    slots[0].value = "gh";
    slots[0].dispatchEvent(new window.Event("input"));
    slots[1].value = "nope";
    slots[1].dispatchEvent(new window.Event("input"));
    assert.match(document.body.textContent, /→ GitHub/);
    assert.match(document.body.textContent, /No site has this code/);
    const save = () => [...document.querySelectorAll("button")].filter(b => b.textContent.trim() === "Save")[1].click();
    slots[1].value = "bad code";
    save();
    await tick();
    assert.deepEqual((await ctx.settingsRepo.get()).slots, {});
    slots[1].value = "";
    save();
    await tick();
    assert.deepEqual((await ctx.settingsRepo.get()).slots, { 1: "gh" });
    btn("Set keys").click();
    assert.deepEqual(log.at(-1), ["open", "chrome://extensions/shortcuts", undefined]);
});

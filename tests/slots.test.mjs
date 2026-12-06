import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { DAY } from "../src/js/domain/lifecycle.js";
import { createItem } from "../src/js/domain/schema.js";
import { SLOT_COUNT, findSlotItem, parseSlotCommand, slotCommand } from "../src/js/domain/slots.js";
import { openDb } from "../src/js/repositories/db.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { openSlot } from "../src/js/services/launcher.js";

const NOW = 1_800_000_000_000;
const mk = (url, o = {}) => ({ ...createItem({ url, normalizedUrl: url, title: url }, NOW - 5 * DAY), ...o });

test("slot command names round-trip and out-of-range names are rejected", () => {
    assert.equal(SLOT_COUNT, 8);
    assert.equal(parseSlotCommand(slotCommand(3)), 3);
    for (const bad of ["open-slot-0", "open-slot-9", "open-slot-x", "open-panel", undefined]) assert.equal(parseSlotCommand(bad), null);
});

test("findSlotItem matches live items by code only", () => {
    const items = [mk("https://a.com", { code: "a" }), mk("https://t.com", { code: "t", state: "trashed" })];
    assert.equal(findSlotItem(" A ", items).url, "https://a.com");
    assert.equal(findSlotItem("t", items), null);
    assert.equal(findSlotItem("", items), null);
    assert.equal(findSlotItem(undefined, items), null);
});

test("openSlot opens and renews the bound site; an empty slot does nothing", async () => {
    const itemsRepo = createItemsRepo(await openDb(new IDBFactory()));
    const item = mk("https://gh.com", { code: "gh" });
    await itemsRepo.put(item);
    const opened = [];
    const host = { openTab: async url => opened.push(url) };
    const settings = { slots: { 1: "gh", 2: "gone" } };
    assert.equal((await openSlot({ n: 1, settings, itemsRepo, host, now: NOW })).id, item.id);
    assert.deepEqual(opened, ["https://gh.com"]);
    assert.equal((await itemsRepo.get(item.id)).touchedAt, NOW);
    assert.equal(await openSlot({ n: 2, settings, itemsRepo, host, now: NOW }), null);
    assert.equal(await openSlot({ n: 3, settings, itemsRepo, host, now: NOW }), null);
    assert.equal(opened.length, 1);
});

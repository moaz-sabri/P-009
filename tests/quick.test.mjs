import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { GROUP_SLOT_COUNT, INTENT_MS, groupCommand, isFresh, parseGroupCommand } from "../src/js/domain/panel-commands.js";
import { openDb } from "../src/js/repositories/db.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { createSetsRepo } from "../src/js/repositories/sets-repo.js";
import { createSettingsRepo } from "../src/js/repositories/settings-repo.js";
import { quickSave, requestPanel } from "../src/js/services/quick.js";

const NOW = 1_800_000_000_000;
async function repos() {
    const db = await openDb(new IDBFactory());
    return { itemsRepo: createItemsRepo(db), setsRepo: createSetsRepo(db), settingsRepo: createSettingsRepo(db) };
}

test("group command names round-trip; out of range is rejected", () => {
    assert.equal(parseGroupCommand(groupCommand(GROUP_SLOT_COUNT)), GROUP_SLOT_COUNT);
    for (const bad of ["open-group-0", "open-group-9", "open-slot-1", undefined]) assert.equal(parseGroupCommand(bad), null);
    assert.ok(isFresh({ at: NOW }, NOW + 1, INTENT_MS) && !isFresh({ at: NOW }, NOW + INTENT_MS, INTENT_MS) && !isFresh(null, NOW, INTENT_MS));
});

test("quickSave saves unclassified at once and records the pending move", async () => {
    const r = await repos();
    const item = await quickSave({ tab: { url: "https://a.com/x#y", title: "A" }, ...r, now: NOW });
    assert.equal(item.setId, null);
    assert.equal((await r.itemsRepo.getAll()).length, 1);
    assert.deepEqual((await r.settingsRepo.get()).pendingMove, { id: item.id, at: NOW });
});

test("quickSave refuses unsavable pages and saves nothing", async () => {
    const r = await repos();
    assert.equal(await quickSave({ tab: { url: "chrome://extensions" }, ...r, now: NOW }), null);
    assert.equal((await r.itemsRepo.getAll()).length, 0);
    assert.equal((await r.settingsRepo.get()).pendingMove, null);
});

test("requestPanel stores the request with a timestamp", async () => {
    const r = await repos();
    await requestPanel({ settingsRepo: r.settingsRepo, intent: { type: "group", setId: "s1" }, now: NOW });
    assert.deepEqual((await r.settingsRepo.get()).panelIntent, { type: "group", setId: "s1", at: NOW });
});

import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createItem } from "../src/js/domain/schema.js";
import { groupBySite, pathLabel } from "../src/js/domain/site-groups.js";
import { openDb } from "../src/js/repositories/db.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { openItem, openOrFocus } from "../src/js/services/launcher.js";

const NOW = 1_800_000_000_000;
const mk = (url, touchedAt = NOW) => ({ ...createItem({ url, normalizedUrl: url.split("#")[0], title: url }, NOW), touchedAt });

function fakeHost(tabs) {
    const log = [];
    return { log, allTabs: async () => tabs, focusTab: async tb => log.push(["focus", tb.id]), openTab: async u => log.push(["open", u]), navigateCurrent: async u => log.push(["nav", u]) };
}

test("openOrFocus switches to the open tab, ignoring fragment and utm", async () => {
    const host = fakeHost([{ id: 1, url: "https://a.com/x" }, { id: 2, url: "https://b.com/p?utm_source=n#top" }]);
    assert.equal(await openOrFocus({ item: mk("https://b.com/p"), host }), "focused");
    assert.deepEqual(host.log, [["focus", 2]]);
});

test("openOrFocus opens a new tab when none matches", async () => {
    const host = fakeHost([{ id: 1, url: "https://a.com/x" }]);
    assert.equal(await openOrFocus({ item: mk("https://c.com"), host }), "opened");
    assert.deepEqual(host.log, [["open", "https://c.com"]]);
});

test("openItem focuses by default; in-current-tab still navigates", async () => {
    const itemsRepo = createItemsRepo(await openDb(new IDBFactory()));
    const item = mk("https://a.com/x");
    await itemsRepo.put(item);
    const host = fakeHost([{ id: 7, url: "https://a.com/x" }]);
    await openItem({ item, itemsRepo, host, now: NOW });
    await openItem({ item, itemsRepo, host, now: NOW, inCurrentTab: true });
    assert.deepEqual(host.log, [["focus", 7], ["nav", "https://a.com/x"]]);
});

test("groupBySite: root first, then newest; groups by newest touch", () => {
    const g = groupBySite([mk("https://a.com/old", 1), mk("https://b.com/", 5), mk("https://a.com/new", 9), mk("https://a.com/", 2)]);
    assert.deepEqual(g.map(x => x.domain), ["a.com", "b.com"]);
    assert.deepEqual(g[0].items.map(i => pathLabel(i.url)), ["/", "/new", "/old"]);
});

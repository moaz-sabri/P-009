// Optional account sync on real IndexedDB (fake-indexeddb): change tracking, the v1→v2 upgrade, record checks,
// the merge of duplicates, the sign-in result, and two browsers meeting through an in-memory POST /api/sync.
import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { SYNCED, cleanRecord, planDedupe, prepareRecord } from "../src/js/domain/cloud-records.js";
import { createItem, createSet, STORES } from "../src/js/domain/schema.js";
import { openDb, syncStorage } from "../src/js/repositories/db.js";
import { createAccountRepo } from "../src/js/repositories/account-repo.js";
import { createItemsRepo } from "../src/js/repositories/items-repo.js";
import { createSetsRepo } from "../src/js/repositories/sets-repo.js";
import { createAccountService, normalizeServer, parseAuthResult } from "../src/js/services/account.js";
import { createCloudSync } from "../src/js/services/cloud.js";
import { createCloudSession } from "../src/js/services/cloud-session.js";

const NOW = 1_800_000_000_000;
const make = (url, now = NOW, extra = {}) => ({ ...createItem({ url, normalizedUrl: url, title: url }, now), ...extra });

function server() {
    const rows = new Map();
    let seq = 0;
    const api = async (path, { since, changes }) => {
        const conflicts = [];
        for (const c of changes) {
            const k = `${c.store}/${c.id}`;
            const old = rows.get(k);
            if (old && old.at > c.at) { conflicts.push(old); continue; }
            if (!c.data && !old?.data) continue;
            rows.set(k, { store: c.store, id: c.id, data: c.data, at: c.at, seq: ++seq });
        }
        const page = [...rows.values()].filter(r => r.seq > since).sort((a, b) => a.seq - b.seq);
        return { changes: page, conflicts, rejected: [], cursor: page.at(-1)?.seq ?? since, more: false };
    };
    return { rows, api };
}

async function device(api) {
    const db = await openDb(new IDBFactory());
    const store = syncStorage(db);
    const itemsRepo = createItemsRepo(db);
    const setsRepo = createSetsRepo(db);
    return { db, store, itemsRepo, setsRepo, cloud: createCloudSync({ store, api, stores: SYNCED, clean: cleanRecord, prepare: prepareRecord }) };
}

test("a write notes itself in the outbox, in the same transaction", async () => {
    const { itemsRepo, setsRepo, store } = await device(server().api);
    const item = make("https://a.com");
    await itemsRepo.put(item);
    await setsRepo.put(createSet("Work", NOW));
    await itemsRepo.remove(item.id);
    const ids = (await store.all("outbox")).map(o => o.id);
    assert.equal(ids.length, 2);
    assert.ok(ids.includes(`items/${item.id}`));
});

test("a change callback runs after each tracked write", async () => {
    const db = await openDb(new IDBFactory());
    let n = 0;
    const repo = createItemsRepo(db, () => n++);
    await repo.put(make("https://a.com"));
    await repo.putMany([make("https://b.com")]);
    assert.equal(n, 2);
});

test("a version-1 database upgrades and keeps its data", async () => {
    const factory = new IDBFactory();
    await new Promise((resolve, reject) => {
        const req = factory.open("p009", 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            const items = db.createObjectStore("items", { keyPath: "id" });
            items.createIndex("normalizedUrl", "normalizedUrl");
            items.createIndex("state", "state");
            db.createObjectStore("sets", { keyPath: "id" });
            db.createObjectStore("settings", { keyPath: "key" });
            items.put(make("https://old.com"));
        };
        req.onsuccess = () => { req.result.close(); resolve(); };
        req.onerror = () => reject(req.error);
    });
    const db = await openDb(factory);
    assert.equal((await createItemsRepo(db).getAll()).length, 1);
    for (const s of [STORES.outbox, STORES.sync, STORES.account]) assert.ok(db.objectStoreNames.contains(s));
});

test("sites and groups made on one browser reach the other; edits and deletes follow", async () => {
    const srv = server();
    const a = await device(srv.api);
    const b = await device(srv.api);
    const set = createSet("Work", NOW);
    const item = make("https://a.com", NOW, { setId: set.id });
    await a.setsRepo.put(set);
    await a.itemsRepo.put(item);
    await a.cloud.adopt("7");
    await a.cloud.sync();
    await b.cloud.adopt("7");
    await b.cloud.sync();
    assert.equal((await b.itemsRepo.getAll())[0].id, item.id);
    assert.equal((await b.setsRepo.getAll())[0].name, "Work");

    await b.itemsRepo.put({ ...item, note: "later" });
    await b.cloud.sync();
    await a.cloud.sync();
    assert.equal((await a.itemsRepo.get(item.id)).note, "later");

    await a.itemsRepo.remove(item.id);
    await a.cloud.sync();
    await b.cloud.sync();
    assert.equal(await b.itemsRepo.get(item.id), null);
});

test("local data present before the first sign-in is claimed without overwriting the account", async () => {
    const srv = server();
    const a = await device(srv.api);
    const item = make("https://a.com");
    await a.itemsRepo.put({ ...item, note: "account copy" });
    await a.cloud.adopt("7");
    await a.cloud.sync();

    const b = await device(srv.api);
    await b.store.commit([{ store: "items", put: { ...item, note: "old local" } }, { store: "items", put: make("https://only-here.com") }]);
    await b.cloud.adopt("7");
    await b.cloud.sync();
    assert.equal((await b.itemsRepo.get(item.id)).note, "account copy");
    await a.cloud.sync();
    assert.equal((await a.itemsRepo.getAll()).length, 2);   // what only b had reached the account
});

test("signing in as another account removes the previous account's data from the browser", async () => {
    const a = await device(server().api);
    await a.itemsRepo.put(make("https://a.com"));
    await a.cloud.adopt("7");
    await a.cloud.sync();
    assert.equal(await a.cloud.adopt("8"), "replaced");
    assert.equal((await a.itemsRepo.getAll()).length, 0);
});

test("records from the server are checked; a bad one is skipped, not applied", async () => {
    const srv = server();
    srv.rows.set("items/bad-bad-bad-1", { store: "items", id: "bad-bad-bad-1", data: { id: "bad-bad-bad-1", url: "javascript:alert(1)", normalizedUrl: "x", state: "shelf" }, at: 5, seq: 1 });
    const a = await device(srv.api);
    await a.cloud.adopt("7");
    await a.cloud.sync();
    assert.equal((await a.itemsRepo.getAll()).length, 0);
    assert.throws(() => cleanRecord("items", { id: "short" }));
    assert.throws(() => cleanRecord("settings", { id: "abcdefgh" }));
});

test("an oversized favicon is dropped so one record cannot block the sync", () => {
    const big = make("https://a.com", NOW, { favicon: "x".repeat(70000) });
    assert.equal(prepareRecord("items", big).favicon, "");
    assert.equal(prepareRecord("items", make("https://a.com")).favicon, "");
    const sets = createSet("s", NOW);
    assert.equal(prepareRecord("sets", sets), sets);
});

test("duplicates after two browsers meet: oldest group, latest used site, one shortcut code holder", () => {
    const g1 = { ...createSet("Work", 100), id: "g-aaaaaaaa" };
    const g2 = { ...createSet("work ", 200), id: "g-bbbbbbbb" };
    const x1 = make("https://a.com", NOW, { id: "x-aaaaaaaa", touchedAt: 10, setId: g2.id });
    const x2 = make("https://a.com", NOW, { id: "x-bbbbbbbb", touchedAt: 20, setId: g1.id });
    const y1 = make("https://b.com", NOW, { id: "y-aaaaaaaa", touchedAt: 5, code: "gh" });
    const y2 = make("https://c.com", NOW, { id: "y-bbbbbbbb", touchedAt: 9, code: "gh" });
    const plan = planDedupe([x1, x2, y1, y2], [g2, g1]);
    assert.deepEqual(plan.removeSets, [g2.id]);
    assert.deepEqual(plan.removeItems, [x1.id]);
    assert.equal(plan.putItems.find(i => i.id === y1.id).code, null);
    assert.equal(plan.putItems.find(i => i.id === y2.id), undefined);
    assert.equal(planDedupe([x2], [g1]).merged, 0);
});

test("a trashed copy is not a duplicate of a live site", () => {
    const live = make("https://a.com", NOW, { id: "x-aaaaaaaa" });
    const dead = make("https://a.com", NOW, { id: "x-bbbbbbbb", state: "trashed" });
    assert.equal(planDedupe([live, dead], []).merged, 0);
});

test("the session applies the merge after a pull", async () => {
    const srv = server();
    const a = await device(srv.api);
    const b = await device(srv.api);
    await a.itemsRepo.put(make("https://a.com", NOW, { id: "x-aaaaaaaa", touchedAt: 1 }));
    await b.itemsRepo.put(make("https://a.com", NOW, { id: "x-bbbbbbbb", touchedAt: 2 }));
    const account = { api: srv.api, load: async () => ({ token: "t", server: "s" }), status: async () => ({ enabled: true, user: { id: 7, name: "A", plan: "free" }, limits: null }), forget: async () => {} };
    const session = createCloudSession({ db: a.db, account, itemsRepo: a.itemsRepo, setsRepo: a.setsRepo });
    await session.init();
    assert.equal(session.state.user.id, 7);
    await b.cloud.adopt("7");
    await b.cloud.sync();
    await session.run();
    const live = (await a.itemsRepo.getAll());
    assert.equal(live.length, 1);
    assert.equal(live[0].id, "x-bbbbbbbb");
});

test("sign-in result is read from the redirect fragment; server addresses are checked", () => {
    assert.deepEqual(parseAuthResult("https://abc.chromiumapp.org/auth#token=a.b.c"), { token: "a.b.c" });
    assert.deepEqual(parseAuthResult("https://abc.chromiumapp.org/auth#error=denied"), { error: "denied" });
    assert.deepEqual(parseAuthResult("https://abc.chromiumapp.org/auth"), { error: "failed" });
    assert.equal(normalizeServer("https://sync.example.com/x"), "https://sync.example.com");
    assert.equal(normalizeServer("http://127.0.0.1:8009"), "http://127.0.0.1:8009");
    assert.equal(normalizeServer("http://example.com"), null);
    assert.equal(normalizeServer("javascript:alert(1)"), null);
});

test("account service: bearer token, 401 forgets it, offline throws status 0, login stores the token", async () => {
    const db = await openDb(new IDBFactory());
    const repo = createAccountRepo(db);
    const calls = [];
    let mode = "ok";
    const fetchFn = async (url, init) => {
        calls.push({ url, auth: init.headers.Authorization });
        if (mode === "offline") throw new TypeError("fail");
        if (mode === "401") return { ok: false, status: 401, json: async () => ({ ok: false, error: { code: "unauthorized" } }) };
        return { ok: true, status: 200, json: async () => ({ ok: true, data: { enabled: true, user: { id: 1, name: "S", plan: "free" }, limits: null } }) };
    };
    const host = { ensureIdentity: async () => true, redirectUrl: () => "https://abc.chromiumapp.org/auth", authFlow: async () => "https://abc.chromiumapp.org/auth#token=tok" };
    const account = createAccountService({ repo, host, fetchFn });
    assert.deepEqual(await account.login(), { token: "tok" });
    await account.status();
    assert.equal(calls.at(-1).auth, "Bearer tok");
    mode = "offline";
    await assert.rejects(account.status(), e => e.status === 0);
    mode = "401";
    assert.equal((await account.status()).user, null);
    assert.equal((await account.load()).token, null);
    await assert.rejects(createAccountService({ repo, host: { ...host, ensureIdentity: async () => false }, fetchFn }).login(), /permission/);
});

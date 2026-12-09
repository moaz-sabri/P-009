// IndexedDB plumbing. The only file that knows about upgrades and transactions.
import { DB_NAME, DB_VERSION, STORES } from "../domain/schema.js";

const notes = (tx, store, ids, at) => ids.forEach(rid => tx.objectStore(STORES.outbox).put({ id: `${store}/${rid}`, store, rid, at }));

export function openDb(factory = globalThis.indexedDB, name = DB_NAME) {
    return new Promise((resolve, reject) => {
        const req = factory.open(name, DB_VERSION);
        req.onupgradeneeded = event => {
            const db = req.result;
            if (event.oldVersion < 1) {
                const items = db.createObjectStore(STORES.items, { keyPath: "id" });
                items.createIndex("normalizedUrl", "normalizedUrl");
                items.createIndex("state", "state");
                db.createObjectStore(STORES.sets, { keyPath: "id" });
                db.createObjectStore(STORES.settings, { keyPath: "key" });
            }
            if (event.oldVersion < 2) {
                // outbox: what changed and when · sync: which account this browser syncs with, and the pull cursor
                // · account: the server address and sign-in token (never part of a backup).
                db.createObjectStore(STORES.outbox, { keyPath: "id" });
                db.createObjectStore(STORES.sync, { keyPath: "id" });
                db.createObjectStore(STORES.account, { keyPath: "id" });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error("database upgrade blocked by another tab"));
    });
}

/**
 * Run one transaction on one store. `fn(store)` may return an IDBRequest (its result is returned),
 * or nothing. Resolves only after the transaction commits, so a resolved write is a saved write.
 */
export function call(db, storeName, mode, fn) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const out = fn(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(out && "result" in out ? out.result : out);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
    });
}

/**
 * A write to a shared store (items, sets). Every change is noted in "outbox" inside the same transaction, so it is
 * never lost, also offline and before any sign-in. `fn(store)` returns the ids it wrote or deleted.
 * `onChange` is told afterwards so a sync can be scheduled.
 */
export function callTracked(db, storeName, fn, onChange = () => {}) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction([storeName, STORES.outbox], "readwrite");
        const ids = fn(tx.objectStore(storeName));
        notes(tx, storeName, ids, Date.now());
        tx.oncomplete = () => { onChange(); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
    });
}

/** The raw storage for foundation/sync.js: changes from the account are applied without being noted as local edits. */
export function syncStorage(db) {
    return {
        all: store => call(db, store, "readonly", s => s.getAll()),
        commit(ops) {
            if (!ops.length) return Promise.resolve();
            return new Promise((resolve, reject) => {
                const tx = db.transaction([...new Set(ops.map(op => op.store))], "readwrite");
                for (const op of ops) {
                    const store = tx.objectStore(op.store);
                    if (op.clear) store.clear();
                    else if (op.put) store.put(op.put);
                    else store.delete(op.remove);
                }
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
            });
        }
    };
}

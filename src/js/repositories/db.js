// IndexedDB plumbing. The only file that knows about upgrades and transactions.
import { DB_NAME, DB_VERSION, STORES } from "../domain/schema.js";

export function openDb(factory = globalThis.indexedDB, name = DB_NAME) {
    return new Promise((resolve, reject) => {
        const req = factory.open(name, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            const items = db.createObjectStore(STORES.items, { keyPath: "id" });
            items.createIndex("normalizedUrl", "normalizedUrl");
            items.createIndex("state", "state");
            db.createObjectStore(STORES.sets, { keyPath: "id" });
            db.createObjectStore(STORES.settings, { keyPath: "key" });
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

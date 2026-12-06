import { STORES } from "../domain/schema.js";
import { call } from "./db.js";

const S = STORES.items;

export function createItemsRepo(db) {
    return {
        get: async id => (await call(db, S, "readonly", s => s.get(id))) ?? null,
        getAll: () => call(db, S, "readonly", s => s.getAll()),
        /** The live item for this URL if there is one, else a trashed one, else null. */
        async findByUrl(normalizedUrl) {
            const list = await call(db, S, "readonly", s => s.index("normalizedUrl").getAll(normalizedUrl));
            return list.find(i => i.state !== "trashed") ?? list[0] ?? null;
        },
        put: item => call(db, S, "readwrite", s => { s.put(item); }),
        putMany: items => call(db, S, "readwrite", s => { items.forEach(i => s.put(i)); }),
        remove: id => call(db, S, "readwrite", s => { s.delete(id); }),
        removeMany: ids => call(db, S, "readwrite", s => { ids.forEach(id => s.delete(id)); })
    };
}

import { STORES } from "../domain/schema.js";
import { call, callTracked } from "./db.js";

const S = STORES.items;

/** onChange: told after a write, so the account sync can run soon (see foundation/sync.js). */
export function createItemsRepo(db, onChange) {
    return {
        get: async id => (await call(db, S, "readonly", s => s.get(id))) ?? null,
        getAll: () => call(db, S, "readonly", s => s.getAll()),
        /** The live item for this URL if there is one, else a trashed one, else null. */
        async findByUrl(normalizedUrl) {
            const list = await call(db, S, "readonly", s => s.index("normalizedUrl").getAll(normalizedUrl));
            return list.find(i => i.state !== "trashed") ?? list[0] ?? null;
        },
        put: item => callTracked(db, S, s => { s.put(item); return [item.id]; }, onChange),
        putMany: items => callTracked(db, S, s => { items.forEach(i => s.put(i)); return items.map(i => i.id); }, onChange),
        remove: id => callTracked(db, S, s => { s.delete(id); return [id]; }, onChange),
        removeMany: ids => callTracked(db, S, s => { ids.forEach(id => s.delete(id)); return ids; }, onChange)
    };
}

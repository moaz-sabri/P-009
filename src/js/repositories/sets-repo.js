import { STORES } from "../domain/schema.js";
import { call, callTracked } from "./db.js";

const S = STORES.sets;

export function createSetsRepo(db, onChange) {
    return {
        get: async id => (await call(db, S, "readonly", s => s.get(id))) ?? null,
        getAll: () => call(db, S, "readonly", s => s.getAll()),
        put: set => callTracked(db, S, s => { s.put(set); return [set.id]; }, onChange),
        remove: id => callTracked(db, S, s => { s.delete(id); return [id]; }, onChange)
    };
}

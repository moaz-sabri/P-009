import { STORES } from "../domain/schema.js";
import { call } from "./db.js";

const S = STORES.sets;

export function createSetsRepo(db) {
    return {
        get: async id => (await call(db, S, "readonly", s => s.get(id))) ?? null,
        getAll: () => call(db, S, "readonly", s => s.getAll()),
        put: set => call(db, S, "readwrite", s => { s.put(set); }),
        remove: id => call(db, S, "readwrite", s => { s.delete(id); })
    };
}

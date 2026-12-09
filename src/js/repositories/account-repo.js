// The server address and this browser's sign-in token. Kept apart from settings so it never reaches a backup.
import { STORES } from "../domain/schema.js";
import { call } from "./db.js";

const S = STORES.account;

export function createAccountRepo(db) {
    return {
        get: async () => (await call(db, S, "readonly", s => s.get("me"))) ?? null,
        set: record => call(db, S, "readwrite", s => { s.put({ ...record, id: "me" }); }),
        clear: () => call(db, S, "readwrite", s => { s.delete("me"); })
    };
}

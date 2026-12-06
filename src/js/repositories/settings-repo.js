import { DEFAULT_SETTINGS, STORES } from "../domain/schema.js";
import { call } from "./db.js";

const S = STORES.settings;

export function createSettingsRepo(db) {
    return {
        /** Stored values over defaults. */
        async get() {
            const rows = await call(db, S, "readonly", s => s.getAll());
            return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map(r => [r.key, r.value])) };
        },
        async set(key, value) {
            if (!(key in DEFAULT_SETTINGS)) throw new Error(`unknown setting: ${key}`);
            await call(db, S, "readwrite", s => { s.put({ key, value }); });
        }
    };
}

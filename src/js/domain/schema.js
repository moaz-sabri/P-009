// Database shape and item factory. Pure.
import { domainOf } from "./url-normalize.js";

export const DB_NAME = "p009";
export const DB_VERSION = 2;
export const STORES = Object.freeze({ items: "items", sets: "sets", settings: "settings", outbox: "outbox", sync: "sync", account: "account" });
/** What is shared between browsers and devices once signed in: saved sites and groups only. */
export const SYNCED = Object.freeze(["items", "sets"]);
export const INTENTS = Object.freeze(["later", "ref"]);

export const DEFAULT_SETTINGS = Object.freeze({
    freshDays: 7,
    fadingDays: 30,
    trashDays: 30,
    lang: null,
    theme: null,
    lastBackupAt: null,
    lastUndo: null,
    slots: Object.freeze({}),
    groupSlots: Object.freeze({}),
    view: "list",
    panelIntent: null,
    pendingMove: null
});

export const newId = () => globalThis.crypto.randomUUID();

/** A new shelf item. `ref` intent means pinned (permanent reference). */
export function createItem({ url, normalizedUrl, title = "", favicon = "", intent = null, setId = null }, now) {
    const kind = INTENTS.includes(intent) ? intent : null;
    return {
        id: newId(),
        url,
        normalizedUrl,
        title: title || url,
        domain: domainOf(url),
        favicon,
        note: "",
        intent: kind,
        state: kind === "ref" ? "pinned" : "shelf",
        code: null,
        capturedAt: now,
        touchedAt: now,
        snoozeUntil: null,
        setId
    };
}

export function createSet(name, now, auto = true) {
    return { id: newId(), name, auto, createdAt: now };
}

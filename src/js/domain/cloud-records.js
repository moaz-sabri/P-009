// What is shared between browsers and devices once signed in — saved sites and groups only — and how a record
// is checked and fitted. Settings, shortcuts, the panel state and undo never leave the browser. Pure.
import { cleanItem, cleanSet } from "./export-format.js";
import { isSavable } from "./url-normalize.js";

export { SYNCED } from "./schema.js";

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_JSON = 60_000;

/** A record from the server, or an error when this version cannot read it (it then stays on the server). */
export function cleanRecord(store, data) {
    if (!data || typeof data !== "object" || !ID.test(data.id ?? "")) throw new Error("bad record");
    if (store === "items") {
        const item = cleanItem(data);
        if (!item || !isSavable(item.url)) throw new Error("bad item");
        return { ...item, title: item.title.slice(0, 1000), note: item.note.slice(0, 5000) };
    }
    if (store === "sets") {
        const set = cleanSet(data);
        if (!set) throw new Error("bad set");
        return { ...set, name: set.name.slice(0, 200) };
    }
    throw new Error("unknown store");
}

/** Fits a record to what the server accepts (64 KB): a huge icon or note is dropped rather than blocking the sync. */
export function prepareRecord(store, record) {
    if (store !== "items" || JSON.stringify(record).length <= MAX_JSON) return record;
    const slim = { ...record, favicon: "" };
    return JSON.stringify(slim).length <= MAX_JSON ? slim : { ...slim, note: String(slim.note ?? "").slice(0, 2000), title: String(slim.title ?? "").slice(0, 500) };
}

const earlier = (a, b, field) => (a[field] ?? 0) - (b[field] ?? 0) || (a.id < b.id ? -1 : 1);

/**
 * After two browsers meet in one account the same site or group can exist twice. Every device reaches the same
 * answer from the same data, so they converge without talking to each other:
 *  · groups with the same name → the oldest stays; its sites move into it
 *  · live sites with the same address → the most recently used stays
 *  · a shortcut code held by several live sites → the most recently used keeps it
 * @returns {{putItems:object[], removeItems:string[], removeSets:string[], merged:number}}
 */
export function planDedupe(items, sets) {
    const put = new Map();
    const remove = new Set();
    const removeSets = [];

    const winners = new Map();
    const remap = new Map();
    for (const set of [...sets].sort((a, b) => earlier(a, b, "createdAt"))) {
        const key = set.name.trim().toLowerCase();
        if (!winners.has(key)) winners.set(key, set.id);
        else { remap.set(set.id, winners.get(key)); removeSets.push(set.id); }
    }
    const view = items.map(i => (remap.has(i.setId) ? { ...i, setId: remap.get(i.setId) } : i));
    view.forEach((i, n) => { if (i !== items[n]) put.set(i.id, i); });

    const live = view.filter(i => i.state !== "trashed");
    const byUrl = new Map();
    for (const item of live) byUrl.set(item.normalizedUrl, [...(byUrl.get(item.normalizedUrl) ?? []), item]);
    for (const group of byUrl.values()) {
        if (group.length < 2) continue;
        const [, ...losers] = [...group].sort((a, b) => (b.touchedAt ?? 0) - (a.touchedAt ?? 0) || (a.id < b.id ? -1 : 1));
        losers.forEach(l => { remove.add(l.id); put.delete(l.id); });
    }

    const byCode = new Map();
    for (const item of live.filter(i => i.code && !remove.has(i.id))) byCode.set(item.code, [...(byCode.get(item.code) ?? []), item]);
    for (const group of byCode.values()) {
        if (group.length < 2) continue;
        const [, ...losers] = [...group].sort((a, b) => (b.touchedAt ?? 0) - (a.touchedAt ?? 0) || (a.id < b.id ? -1 : 1));
        losers.forEach(l => put.set(l.id, { ...(put.get(l.id) ?? l), code: null }));
    }
    return { putItems: [...put.values()], removeItems: [...remove], removeSets, merged: remove.size + removeSets.length };
}

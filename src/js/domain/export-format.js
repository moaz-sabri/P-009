// Backup file: build, validate and merge. Pure.
export const SCHEMA_VERSION = 1;
const STATES = new Set(["shelf", "pinned", "trashed"]);
const INTENTS = new Set(["later", "ref", null]);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const str = v => (typeof v === "string" ? v : "");

export function buildExport({ items, sets, settings }, now) {
    const { lastUndo: _undo, ...kept } = settings;
    return { app: "tab-shelf", schemaVersion: SCHEMA_VERSION, exportedAt: now, items, sets, settings: kept };
}

export function cleanItem(raw) {
    if (!raw || typeof raw !== "object" || !str(raw.id) || !str(raw.url) || !str(raw.normalizedUrl) || !STATES.has(raw.state)) return null;
    return {
        id: raw.id, url: raw.url, normalizedUrl: raw.normalizedUrl, title: str(raw.title) || raw.url, domain: str(raw.domain),
        favicon: str(raw.favicon), note: str(raw.note), intent: INTENTS.has(raw.intent) ? raw.intent : null, state: raw.state,
        code: str(raw.code) || null, capturedAt: num(raw.capturedAt), touchedAt: num(raw.touchedAt), snoozeUntil: raw.snoozeUntil == null ? null : num(raw.snoozeUntil),
        setId: str(raw.setId) || null
    };
}

export function cleanSet(raw) {
    if (!raw || typeof raw !== "object" || !str(raw.id) || !str(raw.name)) return null;
    return { id: raw.id, name: raw.name, auto: raw.auto === true, createdAt: num(raw.createdAt) };
}

/** @returns {{ok:true, items:object[], sets:object[], dropped:number}|{ok:false, reason:"json"|"format"|"version"}} */
export function parseImport(text) {
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: "json" }; }
    if (!data || data.app !== "tab-shelf" || !Array.isArray(data.items) || !Array.isArray(data.sets)) return { ok: false, reason: "format" };
    if (!(data.schemaVersion <= SCHEMA_VERSION)) return { ok: false, reason: "version" };
    const items = data.items.map(cleanItem).filter(Boolean);
    return { ok: true, items, sets: data.sets.map(cleanSet).filter(Boolean), dropped: data.items.length - items.length };
}

/**
 * Merge: skip items whose id exists or whose URL is already live; drop a code that is taken.
 * Sets are added by id; an item pointing to a missing set becomes unclassified.
 */
export function planMerge({ items, sets }, existingItems, existingSets) {
    const ids = new Set(existingItems.map(i => i.id));
    const urls = new Set(existingItems.filter(i => i.state !== "trashed").map(i => i.normalizedUrl));
    const codes = new Set(existingItems.filter(i => i.state !== "trashed" && i.code).map(i => i.code));
    const setIds = new Set(existingSets.map(s => s.id));
    const newSets = sets.filter(s => !setIds.has(s.id));
    newSets.forEach(s => setIds.add(s.id));
    const add = [];
    for (const item of items) {
        if (ids.has(item.id) || (item.state !== "trashed" && urls.has(item.normalizedUrl))) continue;
        const code = item.code && item.state !== "trashed" && !codes.has(item.code) ? item.code : null;
        if (code) codes.add(code);
        if (item.state !== "trashed") urls.add(item.normalizedUrl);
        add.push({ ...item, code, setId: item.setId && setIds.has(item.setId) ? item.setId : null });
    }
    return { items: add, sets: newSets, skipped: items.length - add.length };
}

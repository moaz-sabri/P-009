// Save pages to the shelf. A tab is closed only after its item is committed to the database.
import { restore, touch } from "../domain/lifecycle.js";
import { createItem, createSet } from "../domain/schema.js";
import { autoSetName } from "../domain/set-name.js";
import { isSavable, normalizeUrl } from "../domain/url-normalize.js";

function withIntent(item, intent) {
    if (intent === "ref") return { ...item, intent: "ref", state: "pinned" };
    if (intent === "later") return { ...item, intent: "later" };
    return item;
}

/**
 * Write entries ({url, title, favIconUrl}) to the database. Nothing is opened or closed here.
 * setId: the chosen set (null = unclassified). Several entries without a chosen set get an automatic set.
 * @returns {Promise<{created:object[], renewed:object[], undo:object}>}
 */
export async function persistEntries({ entries, intent = null, setId = null, itemsRepo, setsRepo, now }) {
    const auto = !setId && entries.length > 1 ? createSet("", now) : null;
    const seen = new Set();
    const previous = [];
    const toPut = [];
    const created = [];
    const renewed = [];
    for (const entry of entries) {
        const normalizedUrl = normalizeUrl(entry.url);
        if (!normalizedUrl || seen.has(normalizedUrl)) continue;
        seen.add(normalizedUrl);
        const existing = await itemsRepo.findByUrl(normalizedUrl);
        if (existing) {
            previous.push(existing);
            const base = existing.state === "trashed" ? { ...restore(existing, now), code: null } : touch(existing, now);
            let item = withIntent(base, intent);
            if (setId) item = { ...item, setId };
            else if (auto && !item.setId) item = { ...item, setId: auto.id };
            toPut.push(item);
            renewed.push(item);
        } else {
            const item = createItem({
                url: entry.url, normalizedUrl, title: entry.title, favicon: entry.favIconUrl ?? "", intent, setId: setId ?? auto?.id ?? null
            }, now);
            toPut.push(item);
            created.push(item);
        }
    }
    const members = auto ? toPut.filter(i => i.setId === auto.id) : [];
    if (members.length) await setsRepo.put({ ...auto, name: autoSetName(members, now) });
    if (toPut.length) await itemsRepo.putMany(toPut);
    return { created, renewed, undo: { createdIds: created.map(i => i.id), previous, setId: members.length ? auto.id : null, urls: [] } };
}

/** Save without closing anything (context menu). */
export async function saveEntries(args) {
    try {
        return { ok: true, ...(await persistEntries(args)) };
    } catch (error) {
        return { ok: false, error, created: [], renewed: [], undo: null };
    }
}

/**
 * Save tabs, then close them.
 * @returns {Promise<{ok:boolean, error?:Error, created:object[], renewed:object[], skipped:number, closeFailed:boolean, undo:object|null}>}
 */
export async function captureTabs({ tabs, intent = null, setId = null, itemsRepo, setsRepo, host, now, windowTabCount = tabs.length }) {
    const candidates = tabs.filter(t => t.id != null && !t.pinned && isSavable(t.url));
    const result = { ok: true, created: [], renewed: [], skipped: tabs.length - candidates.length, closeFailed: false, undo: null };
    if (!candidates.length) return result;

    try {
        const saved = await persistEntries({ entries: candidates, intent, setId, itemsRepo, setsRepo, now });
        result.created = saved.created;
        result.renewed = saved.renewed;
        result.undo = { ...saved.undo, urls: [...new Set(candidates.map(t => t.url))] };
    } catch (error) {
        return { ...result, ok: false, error };
    }

    // Committed. Only now do tabs close.
    try {
        if (candidates.length >= windowTabCount) await host.openBlank(); // never close the whole window
        await host.closeTabs(candidates.map(t => t.id));
    } catch {
        result.closeFailed = true; // data is safe; tabs just stay open
    }
    return result;
}

/** Reverse a save: drop new items, restore previous states, reopen the tabs that were closed. */
export async function undoCapture({ undo, itemsRepo, setsRepo, host }) {
    if (undo.createdIds.length) await itemsRepo.removeMany(undo.createdIds);
    if (undo.previous.length) await itemsRepo.putMany(undo.previous);
    if (undo.setId) await setsRepo.remove(undo.setId);
    for (const url of undo.urls) await host.openTab(url, false);
}

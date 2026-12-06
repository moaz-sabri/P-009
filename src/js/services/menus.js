// Right-click menu: save the page or link, to "unclassified" or to one of the named sets.
import ar from "../../i18n/ar.json" with { type: "json" };
import en from "../../i18n/en.json" with { type: "json" };
import { saveEntries } from "./capture.js";

export const MENU_ROOT = "ts-root";
export const SAVE_PREFIX = "ts-save:";
const MAX_SETS = 15;
const MESSAGES = { ar, en };
const CONTEXTS = ["page", "link"];

export const message = (lang, key) => MESSAGES[lang]?.[key] ?? en[key] ?? key;
const label = text => text.replaceAll("%", "%%"); // "%s" is special in menu titles

/** Menu entries for the current sets. Without named sets there is one clickable entry. */
export function menuModel(sets, lang) {
    const named = sets.filter(s => !s.auto && s.name).sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SETS);
    if (!named.length) return [{ id: SAVE_PREFIX, title: message(lang, "menu.save"), contexts: CONTEXTS }];
    return [
        { id: MENU_ROOT, title: message(lang, "menu.save"), contexts: CONTEXTS },
        { id: SAVE_PREFIX, parentId: MENU_ROOT, title: message(lang, "set.none"), contexts: CONTEXTS },
        { id: "ts-sep", parentId: MENU_ROOT, type: "separator", contexts: CONTEXTS },
        ...named.map(s => ({ id: `${SAVE_PREFIX}${s.id}`, parentId: MENU_ROOT, title: label(s.name), contexts: CONTEXTS }))
    ];
}

/** @returns {{setId:string|null}|null} */
export function parseMenuId(id) {
    return typeof id === "string" && id.startsWith(SAVE_PREFIX) ? { setId: id.slice(SAVE_PREFIX.length) || null } : null;
}

export async function rebuildMenus({ host, setsRepo, settingsRepo }) {
    const [sets, settings] = await Promise.all([setsRepo.getAll(), settingsRepo.get()]);
    await host.resetMenus(menuModel(sets, settings.lang ?? "ar"));
}

/** Save the clicked link, or the page. The tab stays open. @returns {Promise<boolean>} saved something */
export async function handleMenuClick({ info, tab, itemsRepo, setsRepo, now }) {
    const parsed = parseMenuId(info.menuItemId);
    if (!parsed) return false;
    const entry = info.linkUrl
        ? { url: info.linkUrl, title: info.selectionText || info.linkUrl }
        : { url: info.pageUrl ?? tab?.url, title: tab?.title, favIconUrl: tab?.favIconUrl };
    const r = await saveEntries({ entries: [entry], setId: parsed.setId, itemsRepo, setsRepo, now });
    return r.ok && r.created.length + r.renewed.length > 0;
}

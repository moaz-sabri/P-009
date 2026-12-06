// Open items from the launcher and give the current tab a personal code.
import { restore, touch } from "../domain/lifecycle.js";
import { createItem } from "../domain/schema.js";
import { isCodeFree, isValidCode, normalizeCode } from "../domain/shortcut-code.js";
import { findSlotItem } from "../domain/slots.js";
import { normalizeUrl } from "../domain/url-normalize.js";

/** Opening an item renews its life. */
export async function openItem({ item, itemsRepo, host, now, inCurrentTab = false }) {
    await itemsRepo.put(touch(item, now));
    if (inCurrentTab) await host.navigateCurrent(item.url);
    else await openOrFocus({ item, host });
}

/** Switch to the item's tab if it is already open (fragment/utm ignored), else open a new one. @returns {Promise<"focused"|"opened">} */
export async function openOrFocus({ item, host }) {
    const target = item.normalizedUrl ?? normalizeUrl(item.url);
    const tabs = (await host.allTabs?.()) ?? [];
    const found = tabs.find(tb => tb.url && normalizeUrl(tb.url) === target);
    if (found) { await host.focusTab(found); return "focused"; }
    await host.openTab(item.url);
    return "opened";
}

/** @returns {Promise<{ok:true, item:object}|{ok:false, reason:"invalid"|"unsavable"|"taken"}>} */
export async function assignCode({ tab, code, itemsRepo, now }) {
    const c = normalizeCode(code);
    if (!isValidCode(c)) return { ok: false, reason: "invalid" };
    const normalizedUrl = normalizeUrl(tab?.url ?? "");
    if (!normalizedUrl) return { ok: false, reason: "unsavable" };
    const existing = await itemsRepo.findByUrl(normalizedUrl);
    if (!isCodeFree(c, await itemsRepo.getAll(), existing?.id ?? null)) return { ok: false, reason: "taken" };
    const base = !existing
        ? createItem({ url: tab.url, normalizedUrl, title: tab.title, favicon: tab.favIconUrl ?? "" }, now)
        : existing.state === "trashed" ? restore(existing, now) : touch(existing, now);
    const item = { ...base, code: c };
    await itemsRepo.put(item);
    return { ok: true, item };
}

/** Shortcut slot N: open the site bound to it. @returns {Promise<object|null>} the item, or null if the slot is empty or its site is gone */
export async function openSlot({ n, settings, itemsRepo, host, now }) {
    const item = findSlotItem(settings.slots?.[n], await itemsRepo.getAll());
    if (item) await openItem({ item, itemsRepo, host, now });
    return item;
}

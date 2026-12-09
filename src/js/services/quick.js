// Keyboard shortcuts that act on the current tab or steer the side panel.
import { saveEntries } from "./capture.js";
import { isSavable } from "../domain/url-normalize.js";

/**
 * Save the tab at once, unclassified, and remember it so the panel can offer a group.
 * If nobody picks one, it simply stays unclassified.
 * @returns {Promise<object|null>} the saved item, or null when the page cannot be saved
 */
export async function quickSave({ tab, itemsRepo, setsRepo, settingsRepo, now }) {
    if (!tab || !isSavable(tab.url ?? "")) return null;
    const r = await saveEntries({ entries: [{ url: tab.url, title: tab.title, favIconUrl: tab.favIconUrl }], itemsRepo, setsRepo, now });
    const item = r.ok ? (r.created[0] ?? r.renewed[0] ?? null) : null;
    if (item) await settingsRepo.set("pendingMove", { id: item.id, at: now });
    return item;
}

/** Ask the panel to focus search or to show one group. */
export const requestPanel = ({ settingsRepo, intent, now }) => settingsRepo.set("panelIntent", { ...intent, at: now });

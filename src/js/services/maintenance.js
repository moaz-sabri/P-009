// Background housekeeping: purge old trash, then update the "today" badge.
import { isPurgeDue, resolveLife } from "../domain/lifecycle.js";
import { pickToday, TODAY_LIMIT } from "../domain/today.js";

export async function purgeTrash({ itemsRepo, settingsRepo, now }) {
    const life = resolveLife(await settingsRepo.get());
    const due = (await itemsRepo.getAll()).filter(i => isPurgeDue(i, now, life)).map(i => i.id);
    if (due.length) await itemsRepo.removeMany(due);
    return due.length;
}

/** @returns {Promise<number>} how many items are in "today" */
export async function refreshBadge({ itemsRepo, settingsRepo, host, now }) {
    const life = resolveLife(await settingsRepo.get());
    const count = pickToday(await itemsRepo.getAll(), now, TODAY_LIMIT, life).length;
    await host.setBadge(count ? String(count) : "");
    return count;
}

export async function runMaintenance(deps) {
    const purged = await purgeTrash(deps);
    const today = await refreshBadge(deps);
    return { purged, today };
}

// Export / import the whole shelf as one JSON file.
import { buildExport, parseImport, planMerge } from "../domain/export-format.js";

export async function exportAll({ itemsRepo, setsRepo, settingsRepo, now }) {
    const [items, sets, settings] = await Promise.all([itemsRepo.getAll(), setsRepo.getAll(), settingsRepo.get()]);
    const text = JSON.stringify(buildExport({ items, sets, settings }, now), null, 2);
    await settingsRepo.set("lastBackupAt", now);
    return { text, filename: `tab-shelf-${new Date(now).toISOString().slice(0, 10)}.json`, count: items.length };
}

/** @returns {Promise<{ok:true, added:number, skipped:number, dropped:number}|{ok:false, reason:string}>} */
export async function importAll({ text, itemsRepo, setsRepo }) {
    const parsed = parseImport(text);
    if (!parsed.ok) return parsed;
    const plan = planMerge(parsed, await itemsRepo.getAll(), await setsRepo.getAll());
    for (const set of plan.sets) await setsRepo.put(set);
    if (plan.items.length) await itemsRepo.putMany(plan.items);
    return { ok: true, added: plan.items.length, skipped: plan.skipped, dropped: parsed.dropped };
}

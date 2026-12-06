// Launcher search over live items. Order: exact code, code prefix, then text matches; newest first inside a group.
import { normalizeCode } from "./shortcut-code.js";

const text = i => `${i.title ?? ""} ${i.url ?? ""} ${i.domain ?? ""} ${i.note ?? ""}`.toLowerCase();

export function searchItems(query, items, limit = 8) {
    const q = String(query ?? "").trim().toLowerCase();
    if (!q) return [];
    const code = normalizeCode(q);
    const newest = (a, b) => b.touchedAt - a.touchedAt;
    const live = items.filter(i => i.state !== "trashed");
    const exact = live.filter(i => i.code === code);
    const prefix = live.filter(i => i.code && i.code !== code && i.code.startsWith(code)).sort(newest);
    const seen = new Set([...exact, ...prefix]);
    const rest = live.filter(i => !seen.has(i) && text(i).includes(q)).sort(newest);
    return [...exact, ...prefix, ...rest].slice(0, limit);
}

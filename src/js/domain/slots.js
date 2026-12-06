// Instant-open shortcuts: N command "slots", each bound by the user to a saved site's launcher code.
import { normalizeCode } from "./shortcut-code.js";

export const SLOT_COUNT = 8;
export const slotCommand = n => `open-slot-${n}`;

/** @returns {number|null} slot number for a command name like "open-slot-3" */
export function parseSlotCommand(name) {
    const m = /^open-slot-(\d+)$/.exec(String(name));
    const n = m ? Number(m[1]) : 0;
    return n >= 1 && n <= SLOT_COUNT ? n : null;
}

/** The live item whose code equals `code`, or null. */
export function findSlotItem(code, items) {
    const c = normalizeCode(code);
    return c ? (items.find(i => i.code === c && i.state !== "trashed") ?? null) : null;
}

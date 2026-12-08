// Shortcuts that steer the side panel: open a group, focus search, move a just-saved page.
export const GROUP_SLOT_COUNT = 8;
export const groupCommand = n => `open-group-${n}`;
export const INTENT_MS = 15_000; // a panel request older than this is stale
export const MOVE_MS = 60_000; // the "choose a group" prompt stays this long

/** @returns {number|null} group slot number for a command like "open-group-2" */
export function parseGroupCommand(name) {
    const m = /^open-group-(\d+)$/.exec(String(name));
    const n = m ? Number(m[1]) : 0;
    return n >= 1 && n <= GROUP_SLOT_COUNT ? n : null;
}

export const isFresh = (entry, now, ttl) => Boolean(entry) && now - entry.at < ttl;

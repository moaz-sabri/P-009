// Item lifecycle. Pure: stage is computed from touchedAt, never stored.
export const DAY = 86_400_000;
export const LIFE = Object.freeze({ freshDays: 7, fadingDays: 30, trashDays: 30, snoozeDays: 3 });

/** Merge user settings over defaults; invalid values (non-positive, fresh >= fading) fall back to defaults. */
export function resolveLife(settings = {}) {
    const pick = (k) => (Number.isFinite(settings[k]) && settings[k] > 0 ? settings[k] : LIFE[k]);
    const life = { ...LIFE, freshDays: pick("freshDays"), fadingDays: pick("fadingDays"), trashDays: pick("trashDays") };
    return life.freshDays < life.fadingDays ? Object.freeze(life) : LIFE;
}

export function ageDays(item, now) {
    return Math.max(0, (now - item.touchedAt) / DAY);
}

/** @returns {"pinned"|"trashed"|"fresh"|"fading"|"expired"} */
export function stage(item, now, life = LIFE) {
    if (item.state === "trashed") return "trashed";
    if (item.state === "pinned") return "pinned";
    const age = ageDays(item, now);
    if (age < life.freshDays) return "fresh";
    if (age < life.fadingDays) return "fading";
    return "expired";
}

/** Any interaction renews life. */
export function touch(item, now) {
    return { ...item, touchedAt: now, snoozeUntil: null };
}

export function snooze(item, now, days = LIFE.snoozeDays) {
    return { ...touch(item, now), snoozeUntil: now + days * DAY };
}

export function trash(item, now) {
    return { ...touch(item, now), state: "trashed" };
}

export function restore(item, now) {
    return { ...touch(item, now), state: "shelf" };
}

export function pin(item, now) {
    return { ...touch(item, now), state: "pinned" };
}

/** Trashed items are purged after trashDays in the trash. */
export function isPurgeDue(item, now, life = LIFE) {
    return item.state === "trashed" && ageDays(item, now) >= life.trashDays;
}

export function isSnoozed(item, now) {
    return item.snoozeUntil != null && item.snoozeUntil > now;
}

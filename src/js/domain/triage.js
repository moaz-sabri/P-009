// What needs a decision: fading and expired items that are not snoozed, oldest first.
import { isSnoozed, stage } from "./lifecycle.js";

export function triageQueue(items, now, life) {
    return items
        .filter(i => i.state === "shelf" && !isSnoozed(i, now) && ["fading", "expired"].includes(stage(i, now, life)))
        .sort((a, b) => a.touchedAt - b.touchedAt);
}

export const expiredItems = (items, now, life) => items.filter(i => i.state === "shelf" && stage(i, now, life) === "expired");

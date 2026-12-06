// "Today": at most 5 items. `later` items due first, then the oldest fading ones.
import { DAY, LIFE, isSnoozed, stage } from "./lifecycle.js";

export const TODAY_LIMIT = 5;

export function pickToday(items, now, limit = TODAY_LIMIT, life = LIFE) {
    const live = items.filter((i) => i.state === "shelf" && !isSnoozed(i, now));
    const byAge = (a, b) => a.touchedAt - b.touchedAt;
    const due = live.filter((i) => i.intent === "later" && now - i.touchedAt >= DAY).sort(byAge);
    const fading = live.filter((i) => stage(i, now, life) === "fading" && !due.includes(i)).sort(byAge);
    return [...due, ...fading].slice(0, limit);
}

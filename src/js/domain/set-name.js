// Name of an automatic set: "2026-12-06 · github.com" (date + the most common domain).
export function autoSetName(items, now) {
    const counts = new Map();
    for (const i of items) if (i.domain) counts.set(i.domain, (counts.get(i.domain) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    const date = new Date(now).toISOString().slice(0, 10);
    return top ? `${date} · ${top}` : date;
}

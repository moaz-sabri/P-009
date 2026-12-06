// Pages of the same site are shown as branches of one site node (derived at render time, nothing stored).

/** Short label for a page inside its site: path + query, "/" for the root. */
export function pathLabel(url) {
    try {
        const u = new URL(url);
        const p = decodeURIComponent(u.pathname) + u.search;
        return p || "/";
    } catch {
        return url;
    }
}

const isRoot = item => pathLabel(item.url) === "/";

/**
 * Group items by site domain. Inside a group the root page comes first, then newest touched.
 * Groups are ordered by their newest touch.
 * @returns {{domain:string, items:object[]}[]}
 */
export function groupBySite(items) {
    const map = new Map();
    for (const item of items) {
        if (!map.has(item.domain)) map.set(item.domain, []);
        map.get(item.domain).push(item);
    }
    const newest = list => Math.max(...list.map(i => i.touchedAt ?? 0));
    return [...map.entries()]
        .map(([domain, list]) => ({
            domain,
            items: list.sort((a, b) => (isRoot(b) - isRoot(a)) || ((b.touchedAt ?? 0) - (a.touchedAt ?? 0)))
        }))
        .sort((a, b) => newest(b.items) - newest(a.items));
}

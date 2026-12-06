// Personal launcher codes: unique, short, lowercase.
const CODE_RE = /^[a-z0-9]{1,12}$/;

export function normalizeCode(code) {
    return String(code ?? "").trim().toLowerCase();
}

export function isValidCode(code) {
    return CODE_RE.test(normalizeCode(code));
}

/** A code is free if no other live (non-trashed) item uses it. */
export function isCodeFree(code, items, exceptId = null) {
    const c = normalizeCode(code);
    return !items.some((i) => i.code === c && i.id !== exceptId && i.state !== "trashed");
}

/**
 * Resolve launcher input.
 * exact: item whose code equals the query. partial: other items whose code starts with it
 * or whose title/domain contains it. Trashed items never match.
 */
export function resolve(query, items) {
    const q = normalizeCode(query);
    if (!q) return { exact: null, partial: [] };
    const live = items.filter((i) => i.state !== "trashed");
    const exact = live.find((i) => i.code === q) ?? null;
    const partial = live.filter((i) => i !== exact && matches(i, q));
    return { exact, partial };
}

function matches(item, q) {
    return (
        (item.code && item.code.startsWith(q)) ||
        (item.title ?? "").toLowerCase().includes(q) ||
        (item.domain ?? "").toLowerCase().includes(q)
    );
}

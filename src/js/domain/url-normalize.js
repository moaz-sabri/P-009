// URL rules. Only http(s) pages are savable; only #fragment and utm_* are stripped.
export function isSavable(url) {
    try {
        const { protocol } = new URL(url);
        return protocol === "http:" || protocol === "https:";
    } catch {
        return false;
    }
}

/** @returns {string|null} normalized URL, or null if not savable */
export function normalizeUrl(url) {
    if (!isSavable(url)) return null;
    const u = new URL(url);
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
        if (key.toLowerCase().startsWith("utm_")) u.searchParams.delete(key);
    }
    return u.toString();
}

export function domainOf(url) {
    try {
        return new URL(url).hostname.replace(/^www\./, "");
    } catch {
        return "";
    }
}

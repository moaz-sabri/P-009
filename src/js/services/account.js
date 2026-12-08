// The optional account: sign-in through TAM, with the token kept in this browser (an extension has no cookies for the server).
// Without a server or without TAM settings the extension simply stays local.
export const DEFAULT_SERVER = "http://127.0.0.1:8009";

export class ApiError extends Error {
    constructor(status, code) { super(code); this.status = status; this.code = code; }
}

/** "https://host" or "http://localhost:8009" → its origin; anything else → null. Plain http only for this machine. */
export function normalizeServer(value) {
    let url;
    try { url = new URL(String(value).trim()); } catch { return null; }
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
    return url.origin;
}

/** The result TAM's redirect carries back: "#token=…" or "#error=code". */
export function parseAuthResult(finalUrl) {
    const hash = String(finalUrl ?? "").split("#")[1] ?? "";
    const params = new URLSearchParams(hash);
    const token = params.get("token");
    if (token) return { token };
    return { error: params.get("error") || "failed" };
}

/** @param {{repo: {get, set, clear}, host: object, fetchFn?: Function}} deps */
export function createAccountService({ repo, host, fetchFn = (...a) => fetch(...a) }) {
    const load = async () => ({ server: DEFAULT_SERVER, token: null, user: null, ...(await repo.get()) });

    /** JSON API of the server. Network failure → ApiError(0, "offline"). */
    async function api(path, body) {
        const a = await load();
        const headers = { Accept: "application/json" };
        if (a.token) headers.Authorization = `Bearer ${a.token}`;
        let res;
        try {
            res = await fetchFn(a.server + path, body === undefined
                ? { headers }
                : { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        } catch {
            throw new ApiError(0, "offline");
        }
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new ApiError(res.status, json?.error?.code ?? "unavailable");
        return json.data;
    }

    return {
        api,
        load,
        /** @returns {Promise<{enabled:boolean, user:{id:number,name:string,plan:string}|null, limits:object|null}>} */
        async status() {
            try {
                return await api("/api/auth/me");
            } catch (e) {
                if (e.status === 0) throw e;
                if (e.status === 401) {
                    const a = await load();
                    await repo.set({ ...a, token: null, user: null });
                    return { enabled: true, user: null, limits: null };   // the session ended: stay local
                }
                return { enabled: false, user: null, limits: null };       // no sign-in on that server
            }
        },
        async setServer(value) {
            const server = normalizeServer(value);
            if (!server) return false;
            await repo.set({ ...(await load()), server, token: null, user: null });
            return true;
        },
        /** Opens TAM's sign-in in a browser window. Throws Error("permission") when the user refuses the window. */
        async login() {
            if (!(await host.ensureIdentity())) throw new Error("permission");   // first, while the click still counts as a gesture
            const a = await load();
            const url = `${a.server}/auth/login?redirect=${encodeURIComponent(host.redirectUrl())}`;
            let result;
            try {
                result = parseAuthResult(await host.authFlow(url));
            } catch {
                return { error: "denied" };
            }
            if (result.token) await repo.set({ ...a, token: result.token });
            return result;
        },
        /** The server no longer accepts the token: forget it here. */
        forget: async () => repo.set({ ...(await load()), token: null, user: null }),
        async logout() {
            try { await api("/api/auth/logout", {}); } catch (e) { if (e.status === 0) throw e; }
            await repo.set({ ...(await load()), token: null, user: null });
        }
    };
}

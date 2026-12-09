// Ties the account to the sync: who is signed in, when to sync, and what the settings card shows.
// The extension works the same without it; every failure here leaves the local data as it is.
import { SYNCED, cleanRecord, planDedupe, prepareRecord } from "../domain/cloud-records.js";
import { syncStorage } from "../repositories/db.js";
import { createSync } from "../foundation/sync.js";

const AUTH_ERRORS = ["state", "failed", "unavailable", "expired", "denied"];

/**
 * @param {{ db: IDBDatabase, account: object, itemsRepo: object, setsRepo: object, notify?: Function, delay?: number }} deps
 * itemsRepo/setsRepo are the tracked repositories (their writes are noted for the account).
 */
export function createCloudSession({ db, account, itemsRepo, setsRepo, notify = () => {}, delay = 3000 }) {
    const cloud = createSync({ store: syncStorage(db), api: account.api, stores: SYNCED, clean: cleanRecord, prepare: prepareRecord, lock: "p009-cloud-sync" });
    const state = { detail: "", enabled: false, user: null, offline: false, pending: 0, lastSync: 0, server: "", notice: null };
    const listeners = new Set();
    let timer = 0;
    const redraw = () => listeners.forEach(fn => fn(state));
    const say = (key, error = false, n) => { state.notice = { key, error, n }; redraw(); };

    async function refresh() {
        state.pending = await cloud.pending();
        state.lastSync = (await cloud.meta()).at;
        state.server = (await account.load()).server;
        redraw();
    }

    /** Several browsers can end up with the same site or group: every device settles on the same one. */
    async function dedupe() {
        const plan = planDedupe(await itemsRepo.getAll(), await setsRepo.getAll());
        if (!plan.merged && !plan.putItems.length) return 0;
        if (plan.putItems.length) await itemsRepo.putMany(plan.putItems);
        if (plan.removeItems.length) await itemsRepo.removeMany(plan.removeItems);
        for (const id of plan.removeSets) await setsRepo.remove(id);
        return plan.merged;
    }

    /** One sync. Works from any page or the background: it needs only a token. */
    async function run(manual = false) {
        if (!(await account.load()).token) return null;
        try {
            const result = await cloud.sync();
            state.offline = false;
            if (result?.applied) {
                const merged = await dedupe();
                if (merged) say("account.merged", false, merged);
                notify();
            }
            if (result?.rejected.length) say("sync.limit", true, result.rejected.length);
            else if (manual) say("sync.done");
            return result;
        } catch (e) {
            state.offline = e.status === 0;
            if (e.status === 401) {
                state.user = null;
                await account.forget();
                await cloud.release();
                say("account.error.expired", true);
            } else if (manual) {
                say(state.offline ? "account.offline" : "sync.failed", true);
            }
            return null;
        } finally {
            await refresh();
        }
    }

    /** Called after every local write: sync soon, once, however many writes came. */
    const schedule = () => {
        if (!state.user) return;
        clearTimeout(timer);
        timer = setTimeout(run, delay);
    };

    async function start(result) {
        try {
            Object.assign(state, await account.status(), { offline: false, detail: "" });
        } catch (e) {
            state.offline = true;
            state.detail = e.status ? `${e.status} ${e.code}` : "network";
            return refresh();
        }
        if (state.user) {
            if ((await cloud.adopt(String(state.user.id))) === "replaced") say("account.replaced");
            await run();
        } else if ((await cloud.meta()).cursor !== null) {
            await cloud.release();   // the session ended elsewhere: stay local
        }
        if (result?.error) say(`account.error.${AUTH_ERRORS.includes(result.error) ? result.error : "failed"}`, true);
        else if (result?.token) say("account.signedIn");
        await refresh();
    }

    return {
        state,
        run,
        schedule,
        /** Reads the sign-in state; run once by each page (the background only calls run). */
        init: () => start().catch(e => console.warn("account:", e)),
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        async login() {
            let result;
            try {
                result = await account.login();
            } catch {
                return say("account.permission", true);
            }
            await start(result);
        },
        async logout() {
            await run();
            try {
                await account.logout();
            } catch (e) {
                if (e.status === 0) return say("account.offline", true);
            }
            await cloud.release();
            state.user = null;
            say("account.signedOut");
            await refresh();
        },
        pending: () => cloud.pending(),
        async setServer(value) {
            if (!(await account.setServer(value))) return say("account.serverInvalid", true);
            await cloud.release();
            await start();
        }
    };
}

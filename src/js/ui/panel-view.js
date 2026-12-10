// The side panel: launcher, capture, today, and every saved site. It stays open while you browse.
import { resolveLife, trash } from "../domain/lifecycle.js";
import { createSet } from "../domain/schema.js";
import { searchItems } from "../domain/search.js";
import { isValidCode, normalizeCode } from "../domain/shortcut-code.js";
import { TODAY_LIMIT, pickToday } from "../domain/today.js";
import { isSavable } from "../domain/url-normalize.js";
import { action, button, empty, row, segmented, toast } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { t } from "../i18n.js";
import { captureTabs, undoCapture } from "../services/capture.js";
import { pathLabel } from "../domain/site-groups.js";
import { siteList } from "./site-list.js";
import { assignCode, openItem } from "../services/launcher.js";
import { UNDO_MS, favicon, offerUndo, setSelect, sortedSets, stageText, tile } from "./common.js";
import { INTENT_MS, MOVE_MS, isFresh } from "../domain/panel-commands.js";

const NEW_SET = "__new__";

export function mountPanel({ root, itemsRepo, setsRepo, settingsRepo, host, sync, now = Date.now, close = () => {} }) {
    const state = { open: new Set(), setId: "", creatingSet: false, query: "", items: [], sets: [], settings: null, tab: null };
    const deps = () => ({ itemsRepo, setsRepo, host });

    const input = h("input.form-control.mb-2", {
        type: "search", autocomplete: "off", spellcheck: "false", dir: "auto",
        placeholder: t("popup.search"), "aria-label": t("popup.search")
    });
    const assignBox = h("div.mb-2");
    const captureBox = h("div");
    const results = h("ul.items.mb-3");
    const todayBox = h("div.today.mb-4");
    const allBox = h("div.all");
    const moveBox = h("div.mb-3");
    root.replaceChildren(
        h("div.panel-top", {}, moveBox, input, assignBox, captureBox),
        h("div.panel-body", {}, results, todayBox, allBox));

    const safe = fn => async (...args) => {
        try { return await fn(...args); } catch { toast(t("popup.failed"), { error: true }); }
    };
    const undoable = (message, undoFn, remaining) => offerUndo(message, safe(async () => { await undoFn(); await load(); }), remaining);

    async function open(item, inCurrentTab = false) {
        await openItem({ item, itemsRepo, host, now: now(), inCurrentTab });
        sync.notify();
        close();
    }

    function itemRow(item, extra = {}) {
        const li = row({ lead: favicon(item), title: item.title, subtitle: `${item.domain} · ${stageText(item, now(), state.settings)}`, ...extra });
        li.addEventListener("click", e => { if (!e.target.closest("button")) safe(open)(item); });
        return li;
    }

    function renderResults() {
        const q = state.query.trim();
        const found = searchItems(q, state.items);
        const code = normalizeCode(q);
        const canAssign = isValidCode(code) && isSavable(state.tab?.url ?? "") && !found.some(i => i.code === code);
        assignBox.replaceChildren(...(canAssign ? [button(t("popup.assign", { code }), safe(assign), "outline-primary")] : []));
        results.replaceChildren(...(q ? (found.length ? found.map(i => itemRow(i, { end: i.code })) : [h("li", {}, empty(t("popup.noResults")))]) : []));
        results.hidden = !q;
        todayBox.hidden = allBox.hidden = Boolean(q);
    }

    async function assign() {
        const r = await assignCode({ tab: state.tab, code: state.query, itemsRepo, now: now() });
        if (!r.ok) return void toast(t({ invalid: "popup.codeInvalid", taken: "popup.codeTaken", unsavable: "popup.nothing" }[r.reason]), { error: true });
        sync.notify();
        toast(t("popup.codeSet"));
        input.value = state.query = "";
        await load();
    }

    async function capture(all) {
        const windowTabs = await host.windowTabs();
        const r = await captureTabs({
            ...deps(), tabs: all ? windowTabs : [state.tab], intent: null, setId: state.setId || null,
            now: now(), windowTabCount: windowTabs.length
        });
        if (!r.ok) return void toast(t("popup.failed"), { error: true });
        if (!r.created.length && !r.renewed.length) return void toast(t("popup.nothing"));
        await settingsRepo.set("lastUndo", { at: now(), undo: r.undo });
        sync.notify();
        if (r.closeFailed) toast(t("popup.closeFailed"), { error: true });
        else undoable(t("popup.saved", { n: r.created.length, r: r.renewed.length }), () => undoSaved(r.undo));
        await load();
    }

    async function undoSaved(undo) {
        await undoCapture({ undo, ...deps() });
        await settingsRepo.set("lastUndo", null);
        sync.notify();
        toast(t("popup.undone"));
    }

    async function done(item) {
        await itemsRepo.put(trash(item, now()));
        sync.notify();
        undoable(t("popup.done"), async () => { await itemsRepo.put(item); sync.notify(); });
        await load();
    }

    async function createNamedSet(name) {
        const clean = name.trim();
        state.creatingSet = false;
        if (clean) {
            const set = createSet(clean, now(), false);
            await setsRepo.put(set);
            state.setId = set.id;
            sync.notify();
            await load();
        } else renderCapture();
    }

    function setControl() {
        if (!state.creatingSet) {
            return setSelect(state.sets, state.setId, v => {
                if (v === NEW_SET) { state.creatingSet = true; renderCapture(); } else state.setId = v;
            }, [[NEW_SET, `＋ ${t("set.new")}`]]);
        }
        const field = h("input.form-control.form-control-sm", { type: "text", maxlength: "40", dir: "auto", placeholder: t("set.newPlaceholder"), "aria-label": t("set.new") });
        field.addEventListener("keydown", e => {
            if (e.key === "Enter") { e.preventDefault(); safe(createNamedSet)(field.value); }
            if (e.key === "Escape") { state.creatingSet = false; renderCapture(); }
        });
        setTimeout(() => field.focus?.(), 0)?.unref?.();
        return field;
    }

    function renderCapture() {
        const canSave = isSavable(state.tab?.url ?? "");
        const shelfUrl = page => () => { host.openTab(host.extensionUrl(`index.html${page}`)); close(); };
        captureBox.replaceChildren(
            h("div.mb-2", {}, setControl()),
            h("div.d-flex.gap-2", {},
                button(t("popup.save"), safe(() => capture(false)), "primary", { disabled: !canSave }),
                button(t("popup.saveAll"), safe(() => capture(true)), "outline-primary"),
                h("span.ms-auto"),
                button(t("popup.openShelf"), shelfUrl(""), "outline-secondary"),
                button("?", shelfUrl("#guide"), "outline-secondary", { "aria-label": t("nav.guide"), title: t("nav.guide") }),
                button("⚙", shelfUrl("#settings"), "outline-secondary", { "aria-label": t("nav.settings"), title: t("nav.settings") })));
    }

    function renderToday() {
        const picked = pickToday(state.items, now(), TODAY_LIMIT, resolveLife(state.settings));
        todayBox.replaceChildren(
            h("h2.h6.text-body-secondary.mb-2", {}, t("popup.today")),
            picked.length
                ? h("ul.items", {}, picked.map(i => itemRow(i, { actions: action(t("popup.doneBtn"), t("popup.doneBtn"), safe(() => done(i)), "outline-secondary") })))
                : empty(t("popup.todayEmpty")));
    }

    function renderAll() {
        const ids = new Set(state.sets.map(s => s.id));
        const live = state.items.filter(i => i.state !== "trashed").sort((a, b) => b.touchedAt - a.touchedAt);
        const groups = [[null, live.filter(i => !ids.has(i.setId))], ...sortedSets(state.sets).map(s => [s, live.filter(i => i.setId === s.id)])].filter(([, list]) => list.length);
        allBox.replaceChildren(
            h("div.d-flex.align-items-center.justify-content-between.mb-2", {},
                h("h2.h6.text-body-secondary.mb-0", {}, `${t("panel.all")} · ${live.length}`),
                segmented([["list", t("view.list")], ["grid", t("view.grid")]], state.settings.view, safe(async v => {
                    state.settings.view = v;
                    await settingsRepo.set("view", v);
                    sync.notify();
                    renderAll();
                }))),
            ...(live.length
                ? groups.map(([set, list]) => {
                    const key = set?.id ?? "none";
                    const group = h("details.doc", { open: state.open.has(key), "data-key": key },
                        h("summary", {}, set ? set.name : t("set.none"), h("span.badge.badge-line", {}, String(list.length))),
                        siteList({ items: list, openSet: state.open, scope: key, grid: state.settings.view === "grid", tileFor: i => tile(i, safe(open)), rowFor: (i, branch) => itemRow(i, { ...(branch ? { subtitle: `${pathLabel(i.url)} · ${stageText(i, now(), state.settings)}` } : {}), actions: action("×", t("common.trash"), safe(() => done(i)), "outline-secondary") }) }));
                    group.addEventListener("toggle", () => { // a closed group stays closed when the list is redrawn
                        if (group.hasAttribute("open")) state.open.add(key); else state.open.delete(key);
                    });
                    return group;
                })
                : [empty(t("shelf.empty.title"))]));
    }

    /** After the "save now" shortcut: offer a group. Ignoring or closing it leaves the page unclassified. */
    function renderMove() {
        const pending = state.settings.pendingMove;
        const item = isFresh(pending, now(), MOVE_MS) ? state.items.find(i => i.id === pending.id) : null;
        if (!item) return void moveBox.replaceChildren();
        const finish = async () => { await settingsRepo.set("pendingMove", null); moveBox.replaceChildren(); };
        moveBox.replaceChildren(h("div.move-box", {},
            h("div.small.mb-1", {}, `✓ ${t("move.saved", { title: item.title })}`),
            h("div.d-flex.gap-2", {},
                h("div.flex-grow-1", {}, setSelect(state.sets, item.setId ?? "", safe(async v => {
                    await itemsRepo.put({ ...item, setId: v || null });
                    sync.notify();
                    await finish();
                    toast(t("move.done"));
                    await load();
                }))),
                button("×", finish, "outline-secondary", { "aria-label": t("move.dismiss") }))));
    }

    /** Requests from the search / group shortcuts, consumed once. */
    async function applyIntents() {
        const req = state.settings.panelIntent;
        if (!req) return;
        await settingsRepo.set("panelIntent", null);
        if (!isFresh(req, now(), INTENT_MS)) return;
        if (req.type === "search") { input.focus?.(); input.select?.(); return; }
        const key = state.sets.some(s => s.id === req.setId) ? req.setId : "none";
        state.open = new Set([key]);
        input.value = state.query = "";
        renderResults();
        renderAll();
        allBox.querySelector(`[data-key="${key}"]`)?.scrollIntoView?.({ block: "start" });
    }

    async function load() {
        [state.items, state.sets, state.settings, state.tab] = await Promise.all([itemsRepo.getAll(), setsRepo.getAll(), settingsRepo.get(), host.currentTab()]);
        if (state.setId && !state.sets.some(s => s.id === state.setId)) state.setId = "";
        renderResults();
        renderCapture();
        renderToday();
        renderAll();
        renderMove();
        await applyIntents();
    }

    input.addEventListener("input", () => { state.query = input.value; renderResults(); });
    input.addEventListener("keydown", e => {
        if (e.key === "Escape") { input.value = state.query = ""; renderResults(); }
        if (e.key !== "Enter") return;
        e.preventDefault();
        const first = searchItems(state.query, state.items)[0];
        if (first) safe(open)(first, e.shiftKey);
        else if (isValidCode(normalizeCode(state.query))) safe(assign)();
    });
    sync.onChange(() => load());
    let pending = null;
    host.onTabsChanged(() => { // the panel stays open while you switch tabs
        clearTimeout(pending);
        pending = setTimeout(() => load().catch((error) => console.warn("[panel] reload after tab change failed", error)), 150);
        pending?.unref?.();
    });

    return load().then(() => {
        input.focus?.();
        const last = state.settings.lastUndo;
        if (last && now() - last.at < UNDO_MS) {
            undoable(t("popup.saved", { n: last.undo.createdIds.length, r: last.undo.previous.length }), () => undoSaved(last.undo), UNDO_MS - (now() - last.at));
        }
    });
}

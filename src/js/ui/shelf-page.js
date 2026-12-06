// The shelf: every saved site, grouped by set (unclassified first), with search and quick actions.
import { DAY, touch, trash } from "../domain/lifecycle.js";
import { createSet } from "../domain/schema.js";
import { searchItems } from "../domain/search.js";
import { action, button, card, empty, row, toast } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { t } from "../i18n.js";
import { exportAll } from "../services/backup.js";
import { pathLabel } from "../domain/site-groups.js";
import { siteList } from "./site-list.js";
import { openItem } from "../services/launcher.js";
import { confirmButton, favicon, offerUndo, setSelect, sortedSets, stageText } from "./common.js";
import { download } from "./download.js";

const BACKUP_EVERY = 30 * DAY;

export async function shelfPage(ctx) {
    const { itemsRepo, setsRepo, settingsRepo, host, sync, now } = ctx;
    const view = (ctx.shelf ??= { q: "", filter: "all", open: new Set() });
    let items = [];
    let sets = [];
    let settings = null;
    const listBox = h("div");
    const reminderBox = h("div");
    const toolbar = h("div.d-flex.flex-wrap.gap-2.mb-3");

    async function fetchAll() {
        [items, sets, settings] = await Promise.all([itemsRepo.getAll(), setsRepo.getAll(), settingsRepo.get()]);
    }
    const save = async (item, undoItem) => {
        await itemsRepo.put(item);
        sync.notify();
        if (undoItem) offerUndo(t("popup.done"), async () => { await itemsRepo.put(undoItem); sync.notify(); await reload(); });
        await reload();
    };
    async function reload() { await fetchAll(); renderReminder(); renderList(); }

    const live = () => items.filter(i => i.state !== "trashed");
    const setIds = () => new Set(sets.map(s => s.id));
    const groupOf = i => (i.setId && setIds().has(i.setId) ? i.setId : null);

    function visible() {
        let list = live();
        if (view.filter === "none") list = list.filter(i => groupOf(i) === null);
        else if (view.filter !== "all") list = list.filter(i => groupOf(i) === view.filter);
        return view.q.trim() ? searchItems(view.q, list, Infinity) : list.sort((a, b) => b.touchedAt - a.touchedAt);
    }

    function itemRow(item, branch = false) {
        const meta = [branch ? pathLabel(item.url) : item.domain, stageText(item, now(), settings), item.code && `⌨ ${item.code}`].filter(Boolean).join(" · ");
        const li = row({
            lead: favicon(item), title: item.title, subtitle: meta,
            extra: h("div.mt-1", {}, setSelect(sets, groupOf(item), v => save({ ...item, setId: v || null }))),
            actions: [
                action(item.state === "pinned" ? "★" : "☆", item.state === "pinned" ? t("common.unpin") : t("common.pin"),
                    () => save(item.state === "pinned" ? { ...touch(item, now()), state: "shelf", intent: null } : { ...touch(item, now()), state: "pinned", intent: "ref" }), "outline-secondary"),
                action("×", t("common.trash"), () => save(trash(item, now()), item), "outline-secondary")
            ]
        });
        li.addEventListener("click", e => {
            if (e.target.closest("button,select")) return;
            openItem({ item, itemsRepo, host, now: now() }).then(() => { sync.notify(); return reload(); });
        });
        return li;
    }

    function groupSummary(set, count) {
        const title = h("h2.h6.mb-0.flex-grow-1", {}, set ? set.name : t("set.none"), h("span.badge.badge-line.ms-2", {}, String(count)));
        const summary = h("summary", {}, title);
        summary.addEventListener("click", e => { if (e.target.closest("button,input")) e.preventDefault(); }); // buttons must not toggle the group
        if (!set) return summary;
        const rename = () => {
            const field = h("input.form-control.form-control-sm", { type: "text", maxlength: "40", value: set.name, dir: "auto", "aria-label": t("set.rename") });
            field.addEventListener("keydown", async e => {
                if (e.key === "Escape") renderList();
                if (e.key !== "Enter") return;
                const name = field.value.trim();
                if (name) { await setsRepo.put({ ...set, name, auto: false }); sync.notify(); await reload(); }
            });
            title.replaceWith(field);
            field.focus?.();
        };
        const remove = async () => {
            const members = items.filter(i => i.setId === set.id).map(i => ({ ...i, setId: null }));
            if (members.length) await itemsRepo.putMany(members);
            await setsRepo.remove(set.id);
            if (view.filter === set.id) view.filter = "all";
            sync.notify();
            ctx.rerender();
        };
        summary.append(action("✎", t("set.rename"), rename, "outline-secondary"), confirmButton("🗑", remove));
        return summary;
    }

    function renderList() {
        const shown = visible();
        if (!live().length) {
            listBox.replaceChildren(card(t("shelf.empty.title"), empty(t("shelf.empty.body")), h("div.text-center", {}, button(t("shelf.empty.guide"), () => { location.hash = "#guide"; }, "outline-primary"))));
            return;
        }
        const groups = [[null, shown.filter(i => groupOf(i) === null)], ...sortedSets(sets).map(s => [s, shown.filter(i => groupOf(i) === s.id)])];
        const searching = view.q.trim() !== "" || view.filter !== "all"; // matches are shown, not hidden in a closed group
        const blocks = groups.filter(([set, list]) => list.length || (set && view.filter === set.id)).map(([set, list]) => {
            const key = set?.id ?? "none";
            const group = h("details.doc", { open: searching || view.open.has(key) }, groupSummary(set, list.length),
                list.length ? siteList({ items: list, openSet: view.open, scope: key, rowFor: itemRow, forceOpen: searching }) : empty(t("shelf.noMatch")));
            group.addEventListener("toggle", () => {
                if (searching) return;
                if (group.hasAttribute("open")) view.open.add(key); else view.open.delete(key);
            });
            return group;
        });
        listBox.replaceChildren(...(blocks.length ? blocks : [empty(t("shelf.noMatch"))]));
    }

    function renderReminder() {
        const due = live().length > 0 && (!settings.lastBackupAt || now() - settings.lastBackupAt > BACKUP_EVERY);
        reminderBox.replaceChildren(...(due ? [card("", h("div.d-flex.align-items-center.gap-2.flex-wrap", {}, h("span.flex-grow-1", {}, t("shelf.backupDue")),
            button(t("shelf.backupNow"), async () => {
                const file = await exportAll({ itemsRepo, setsRepo, settingsRepo, now: now() });
                download(file.filename, file.text);
                toast(t("backup.exported", { n: file.count }));
                await reload();
            }, "primary")))] : []));
    }

    function renderToolbar() {
        const search = h("input.form-control.flex-grow-1", { type: "search", dir: "auto", value: view.q, placeholder: t("shelf.search"), "aria-label": t("shelf.search") });
        search.addEventListener("input", () => { view.q = search.value; renderList(); });
        const filter = h("select.form-select.w-auto", { "aria-label": t("set.filter"), onchange: e => { view.filter = e.target.value; renderList(); } },
            h("option", { value: "all", selected: view.filter === "all" }, t("set.all")), h("option", { value: "none", selected: view.filter === "none" }, t("set.none")),
            sortedSets(sets).map(s => h("option", { value: s.id, selected: view.filter === s.id }, s.name)));
        const newSet = button(`＋ ${t("set.new")}`, () => {
            const field = h("input.form-control.w-auto", { type: "text", maxlength: "40", dir: "auto", placeholder: t("set.newPlaceholder"), "aria-label": t("set.new") });
            field.addEventListener("keydown", async e => {
                if (e.key === "Escape") field.replaceWith(newSet);
                if (e.key !== "Enter" || !field.value.trim()) return;
                await setsRepo.put(createSet(field.value.trim(), now(), false));
                sync.notify();
                ctx.rerender();
            });
            newSet.replaceWith(field);
            field.focus?.();
        }, "outline-primary");
        toolbar.replaceChildren(search, filter, newSet);
    }

    await fetchAll();
    renderToolbar();
    renderReminder();
    renderList();
    return h("div", {}, reminderBox, toolbar, listBox);
}

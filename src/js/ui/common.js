// Pieces shared by the popup and the shelf pages.
import { resolveLife, stage } from "../domain/lifecycle.js";
import { toast } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { t } from "../i18n.js";

export const UNDO_MS = 10_000;
export const SHORTCUT = "Alt+Shift+S";

export function stageText(item, now, settings) {
    return ({
        fresh: t("stage.fresh"), fading: t("stage.fading"), expired: t("stage.expired"), pinned: t("stage.pinned"), trashed: t("stage.trashed")
    })[stage(item, now, resolveLife(settings))];
}

export const favicon = item => item.favicon
    ? h("img.fav", { src: item.favicon, alt: "", onerror: e => e.target.remove() })
    : (item.domain?.[0] ?? "•").toUpperCase();

/** Grid cell: a large icon, the domain below; the title is the tooltip. */
export function tile(item, onOpen, label = item.domain) {
    const li = h("li.tile-cell", {}, h("button.tile", { type: "button", title: `${item.title}\n${item.url}`, "aria-label": item.title }, h("span.tile-icon", {}, favicon(item)), h("span.tile-label", {}, label)));
    li.firstChild.addEventListener("click", () => onOpen(item));
    return li;
}

/** A toast with an Undo button that goes away after `remaining` ms. */
export function offerUndo(message, undoFn, remaining = UNDO_MS) {
    const el = toast(message, { action: [t("popup.undo"), undoFn] });
    setTimeout(() => el.remove(), remaining)?.unref?.();
    return el;
}

/** Two-step button: the first click asks "Confirm?", the second runs it. */
export function confirmButton(label, onconfirm, variant = "outline-danger") {
    let armed = null;
    const el = h(`button.btn.btn-sm.btn-${variant}`, { type: "button" }, label);
    el.addEventListener("click", () => {
        if (armed) { clearTimeout(armed); armed = null; el.textContent = label; onconfirm(); return; }
        el.textContent = t("common.confirm");
        armed = setTimeout(() => { armed = null; el.textContent = label; }, 3000);
        armed?.unref?.();
    });
    return el;
}

/** Sets sorted for display: named ones by name, then automatic ones, newest first. */
export function sortedSets(sets) {
    return [...sets].sort((a, b) => (a.auto - b.auto) || (a.auto ? b.createdAt - a.createdAt : a.name.localeCompare(b.name)));
}

export const setLabel = (sets, setId) => sets.find(s => s.id === setId)?.name ?? t("set.none");

/** <select> of sets with "Unclassified" first. `extra` = [[value, label]] appended (e.g. "new set"). */
export function setSelect(sets, value, onchange, extra = []) {
    const current = value ?? "";
    return h("select.form-select.form-select-sm", { "aria-label": t("popup.set"), onchange: e => onchange(e.target.value) },
        h("option", { value: "", selected: current === "" }, t("set.none")),
        sortedSets(sets).map(s => h("option", { value: s.id, selected: current === s.id }, s.name)),
        extra.map(([v, text]) => h("option", { value: v }, text)));
}

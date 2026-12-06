// Triage: one decision at a time for what is fading or expired. Keys (any keyboard layout): K keep · O open & finish · S snooze · D trash.
import { ageDays, resolveLife, snooze, touch, trash } from "../domain/lifecycle.js";
import { expiredItems, triageQueue } from "../domain/triage.js";
import { button, card, empty, toast } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { t } from "../i18n.js";
import { offerUndo, stageText } from "./common.js";
import { openOrFocus } from "../services/launcher.js";

export async function triagePage(ctx) {
    const { itemsRepo, settingsRepo, host, sync, now } = ctx;
    const [all, settings] = await Promise.all([itemsRepo.getAll(), settingsRepo.get()]);
    const life = resolveLife(settings);
    const queue = triageQueue(all, now(), life);
    const total = queue.length;
    const box = h("div");

    async function step(next, undoItem) {
        const item = queue.shift();
        await itemsRepo.put(next(item));
        sync.notify();
        if (undoItem) offerUndo(t("popup.done"), async () => { await itemsRepo.put(item); sync.notify(); ctx.rerender(); });
        render();
    }

    const actions = {
        keep: () => step(i => touch(i, now())),
        open: () => { openOrFocus({ item: queue[0], host }); return step(i => trash(i, now())); },
        snooze: () => step(i => snooze(i, now())),
        trash: () => step(i => trash(i, now()), true)
    };

    async function trashExpired() {
        const expired = expiredItems(await itemsRepo.getAll(), now(), life);
        if (!expired.length) return;
        await itemsRepo.putMany(expired.map(i => trash(i, now())));
        sync.notify();
        offerUndo(t("triage.moved", { n: expired.length }), async () => { await itemsRepo.putMany(expired); sync.notify(); ctx.rerender(); });
        ctx.rerender();
    }

    function render() {
        const item = queue[0];
        const expiredCount = expiredItems(all, now(), life).length;
        const bulk = expiredCount ? button(t("triage.trashExpired", { n: expiredCount }), trashExpired, "outline-secondary") : null;
        if (!item) return void box.replaceChildren(card("", empty(t("triage.empty")), bulk && h("div.text-center", {}, bulk)));
        box.replaceChildren(card("",
            h("div.small.text-body-secondary.mb-2", {}, t("triage.progress", { i: total - queue.length + 1, n: total })),
            h("h2.h5.text-break", { dir: "auto" }, item.title),
            h("div.small.text-body-secondary.text-break.mb-1", { dir: "ltr" }, item.url),
            h("div.small.mb-3", {}, `${stageText(item, now(), settings)} · ${t("triage.age", { d: Math.floor(ageDays(item, now())) })}`),
            h("div.d-flex.flex-wrap.gap-2.mb-3", {},
                button(t("triage.keep"), actions.keep, "primary"), button(t("triage.open"), actions.open, "outline-primary"),
                button(t("triage.snooze"), actions.snooze, "outline-secondary"), button(t("triage.trash"), actions.trash, "outline-secondary")),
            h("div.small.text-body-secondary", {}, t("triage.hint")), bulk && h("div.mt-3", {}, bulk)));
    }

    const onKey = e => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input,select,textarea")) return;
        const map = { KeyK: "keep", KeyO: "open", KeyS: "snooze", KeyD: "trash" };
        if (e.code === "KeyD" && e.shiftKey) { e.preventDefault(); trashExpired().catch(() => toast(t("popup.failed"), { error: true })); return; }
        if (map[e.code] && queue.length) { e.preventDefault(); actions[map[e.code]]().catch(() => toast(t("popup.failed"), { error: true })); }
    };
    document.addEventListener("keydown", onKey);
    ctx.onLeave(() => document.removeEventListener("keydown", onKey));

    render();
    return box;
}

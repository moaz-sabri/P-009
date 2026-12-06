// Trash: restore or delete for good. Items leave by themselves after the trash period.
import { ageDays, resolveLife, restore } from "../domain/lifecycle.js";
import { isCodeFree } from "../domain/shortcut-code.js";
import { action, card, empty, row } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { t } from "../i18n.js";
import { confirmButton, favicon } from "./common.js";

export async function trashPage(ctx) {
    const { itemsRepo, settingsRepo, sync, now } = ctx;
    const [all, settings] = await Promise.all([itemsRepo.getAll(), settingsRepo.get()]);
    const days = resolveLife(settings).trashDays;
    const trashed = all.filter(i => i.state === "trashed").sort((a, b) => b.touchedAt - a.touchedAt);
    const changed = async fn => { await fn(); sync.notify(); ctx.rerender(); };

    const rows = trashed.map(item => row({
        lead: favicon(item), title: item.title,
        subtitle: `${item.domain} · ${t("trash.left", { d: Math.max(0, Math.ceil(days - ageDays(item, now()))) })}`,
        actions: [
            action("↺", t("common.restore"), () => changed(() => itemsRepo.put({ ...restore(item, now()), code: item.code && isCodeFree(item.code, all, item.id) ? item.code : null })), "outline-primary"),
            confirmButton("🗑", () => changed(() => itemsRepo.remove(item.id)))
        ]
    }));
    return h("div", {}, card("",
        h("p.small.text-body-secondary", {}, t("trash.note", { d: days })),
        trashed.length ? h("div.mb-2", {}, confirmButton(t("trash.emptyAll"), () => changed(() => itemsRepo.removeMany(trashed.map(i => i.id))))) : null,
        trashed.length ? h("ul.items", {}, rows) : empty(t("trash.empty"))));
}

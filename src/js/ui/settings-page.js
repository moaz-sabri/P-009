// Settings: language, theme, life durations, backup.
import { resolveLife } from "../domain/lifecycle.js";
import { DEFAULT_SETTINGS } from "../domain/schema.js";
import { isValidCode, normalizeCode } from "../domain/shortcut-code.js";
import { GROUP_SLOT_COUNT, groupCommand } from "../domain/panel-commands.js";
import { SLOT_COUNT, findSlotItem, slotCommand } from "../domain/slots.js";
import { setSelect } from "./common.js";
import { button, card, segmented, toast } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { i18n, t } from "../i18n.js";
import { exportAll, importAll } from "../services/backup.js";
import { theme } from "../theme.js";
import { accountCard } from "./account.js";
import { download } from "./download.js";

const DURATIONS = [["freshDays", "settings.fresh"], ["fadingDays", "settings.fading"], ["trashDays", "settings.trash"]];

export async function settingsPage(ctx) {
    const { itemsRepo, setsRepo, settingsRepo, host, sync, now } = ctx;
    const settings = await settingsRepo.get();
    const items = await itemsRepo.getAll();
    const keys = await host.shortcuts().catch(() => ({}));
    const life = resolveLife(settings);
    const fields = Object.fromEntries(DURATIONS.map(([key]) => [key, h("input.form-control", { type: "number", min: "1", max: "3650", step: "1", value: String(life[key]), dir: "ltr" })]));

    const setLang = async code => {
        await settingsRepo.set("lang", code);
        i18n.setLang(code);
        i18n.apply();
        sync.notify();
        ctx.rerender();
    };

    async function saveDurations() {
        const next = Object.fromEntries(DURATIONS.map(([key]) => [key, Number(fields[key].value)]));
        const valid = Object.values(next).every(n => Number.isInteger(n) && n >= 1) && next.freshDays < next.fadingDays;
        if (!valid) return void toast(t("settings.invalid"), { error: true });
        for (const [key, value] of Object.entries(next)) await settingsRepo.set(key, value);
        sync.notify();
        toast(t("settings.saved"));
    }

    async function resetDurations() {
        for (const [key] of DURATIONS) await settingsRepo.set(key, DEFAULT_SETTINGS[key]);
        sync.notify();
        ctx.rerender();
    }

    const slotRows = Array.from({ length: SLOT_COUNT }, (_, i) => i + 1).map(n => {
        const field = h("input.form-control.form-control-sm", { type: "text", maxlength: "12", dir: "ltr", value: settings.slots?.[n] ?? "", placeholder: t("slots.code"), "aria-label": t("slots.slot", { n }) });
        const status = h("small.text-body-secondary.d-block");
        const update = () => {
            const code = normalizeCode(field.value);
            const item = findSlotItem(code, items);
            status.textContent = !code ? "" : item ? `→ ${item.title}` : t("slots.missing");
        };
        field.addEventListener("input", update);
        update();
        const key = h("code.small.text-nowrap", { dir: "ltr" }, keys[slotCommand(n)] || t("slots.noKey"));
        return { field, row: h("div.d-flex.align-items-start.gap-2.mb-2", {}, h("span.fw-medium.text-nowrap.pt-1", {}, t("slots.slot", { n })), h("div.flex-grow-1", {}, field, status), h("span.pt-1", {}, key)) };
    });

    const sets = await setsRepo.getAll();
    const groupRows = Array.from({ length: GROUP_SLOT_COUNT }, (_, i) => i + 1).map(n => {
        let value = sets.some(x => x.id === settings.groupSlots?.[n]) ? settings.groupSlots[n] : "";
        const select = setSelect(sets.filter(x => !x.auto), value, v => { value = v; });
        const key = h("code.small.text-nowrap", { dir: "ltr" }, keys[groupCommand(n)] || t("slots.noKey"));
        return { get value() { return value; }, row: h("div.d-flex.align-items-center.gap-2.mb-2", {}, h("span.fw-medium.text-nowrap", {}, t("groups.slot", { n })), h("div.flex-grow-1", {}, select), key) };
    });

    async function saveGroupSlots() {
        const map = {};
        for (const [i, r] of groupRows.entries()) if (r.value) map[i + 1] = r.value;
        await settingsRepo.set("groupSlots", map);
        sync.notify();
        toast(t("settings.saved"));
    }

    async function saveSlots() {
        const slots = {};
        for (const [i, { field }] of slotRows.entries()) {
            const code = normalizeCode(field.value);
            if (!code) continue;
            if (!isValidCode(code)) return void toast(t("slots.invalid"), { error: true });
            slots[i + 1] = code;
        }
        await settingsRepo.set("slots", slots);
        sync.notify();
        toast(t("settings.saved"));
    }

    const fileInput = h("input.form-control", { type: "file", accept: "application/json,.json", "aria-label": t("settings.import") });
    fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        const r = await importAll({ text: await file.text(), itemsRepo, setsRepo });
        if (!r.ok) return void toast(t(`backup.err.${r.reason}`), { error: true });
        sync.notify();
        toast(t("backup.imported", { n: r.added, s: r.skipped }));
        ctx.rerender();
    });

    const date = settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleDateString(i18n.locale()) : null;
    return h("div", {},
        card(t("settings.appearance"),
            h("label.form-label", {}, t("settings.language")),
            h("select.form-select.mb-3", { onchange: e => setLang(e.target.value) }, i18n.languages.map(l => h("option", { value: l, selected: l === i18n.getLang() }, i18n.name(l)))),
            segmented([["auto", t("settings.theme.auto")], ["light", t("settings.theme.light")], ["dark", t("settings.theme.dark")]], theme.get(), mode => { theme.set(mode); ctx.rerender(); })),
        card(t("settings.durations"),
            h("div.row.g-2.mb-3", {}, DURATIONS.map(([key, label]) => h("div.col-12.col-sm-4", {}, h("label.form-label.small", {}, t(label)), fields[key]))),
            h("div.d-flex.gap-2", {}, button(t("common.save"), saveDurations, "primary"), button(t("settings.reset"), resetDurations, "outline-secondary"))),
        card(t("settings.slots"),
            h("ul.small.text-body-secondary", {}, t("slots.help").split("\n").map(line => h("li", {}, line))),
            slotRows.map(r => r.row),
            h("div.d-flex.gap-2", {}, button(t("common.save"), saveSlots, "primary"), button(t("slots.openShortcuts"), () => host.openTab("chrome://extensions/shortcuts"), "outline-secondary"))),
        card(t("settings.groupSlots"),
            h("ul.small.text-body-secondary", {}, t("groups.help").split("\n").map(line => h("li", {}, line))),
            groupRows.map(r => r.row),
            h("div.d-flex.gap-2", {}, button(t("common.save"), saveGroupSlots, "primary"), button(t("slots.openShortcuts"), () => host.openTab("chrome://extensions/shortcuts"), "outline-secondary"))),
        ctx.cloud && accountCard(ctx.cloud),
        card(t("settings.backup"),
            h("p.small.text-body-secondary", {}, date ? t("settings.lastBackup", { date }) : t("settings.neverBackup")),
            h("div.mb-3", {}, button(t("settings.export"), async () => {
                const file = await exportAll({ itemsRepo, setsRepo, settingsRepo, now: now() });
                download(file.filename, file.text);
                toast(t("backup.exported", { n: file.count }));
                ctx.rerender();
            }, "primary")),
            h("label.form-label.small", {}, t("settings.import")), fileInput));
}

// Guide: what the extension does and how to use it. Shown on first install.
import { h } from "../foundation/ui/dom.js";
import { t } from "../i18n.js";
import { SHORTCUT } from "./common.js";

export async function guidePage() {
    const sections = [
        [t("guide.what.t"), t("guide.what.b")],
        [t("guide.save.t"), t("guide.save.b")],
        [t("guide.menu.t"), t("guide.menu.b")],
        [t("guide.today.t"), t("guide.today.b")],
        [t("guide.triage.t"), t("guide.triage.b")],
        [t("guide.launcher.t"), t("guide.launcher.b", { key: SHORTCUT })],
        [t("guide.keys.t"), t("guide.keys.b")],
        [t("guide.slots.t"), t("guide.slots.b")],
        [t("guide.life.t"), t("guide.life.b")],
        [t("guide.backup.t"), t("guide.backup.b")]
    ];
    return h("section.card.mb-3", {}, h("div.card-body", {}, sections.map(([title, body], i) =>
        h("details.doc", { open: i < 2 }, h("summary", {}, title), h("ul.doc-body", {}, body.split("\n").map(line => h("li", {}, line)))))));
}

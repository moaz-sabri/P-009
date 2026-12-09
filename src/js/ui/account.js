// The Settings card for the optional account. Names come from TAM: they are set as text, never as HTML.
import { button, card } from "../foundation/ui/components.js";
import { h } from "../foundation/ui/dom.js";
import { i18n, t } from "../i18n.js";

/** @returns {HTMLElement} a card that redraws itself when the account state changes. */
export function accountCard(session) {
    const root = h("div");
    const server = h("input.form-control.form-control-sm", { type: "url", dir: "ltr", "aria-label": t("account.server") });

    const draw = state => {
        server.value = state.server;
        const line = (text, className = "small.text-body-secondary") => h(`p.${className}.mb-2`, {}, text);
        const body = [];
        if (!state.user) {
            body.push(line(t("account.hint")));
            if (state.offline) body.push(line(`${t("account.unreachable")} (${state.detail || "…"})`), h("div.mb-3", {}, button(t("account.retry"), () => session.init(), "outline-primary")));
            else if (!state.enabled) body.push(line(t("account.error.unavailable")));
            else body.push(h("div.mb-3", {}, button(t("account.login"), () => session.login(), "primary")));
        } else {
            body.push(line(t("account.as", { n: state.user.name }), "fw-medium"));
            body.push(line(t("account.plan", { n: state.user.plan })));
            body.push(line(state.lastSync ? t("account.lastSync", { n: new Date(state.lastSync).toLocaleString(i18n.locale()) }) : t("account.never")));
            if (state.pending > 0) body.push(line(t("account.pending", { n: state.pending })));
            if (state.offline) body.push(line(t("account.offline")));
            body.push(h("div.d-flex.gap-2.mb-3", {}, button(t("account.syncNow"), () => session.run(true), "primary"), button(t("account.logout"), () => confirmLogout(), "outline-secondary")));
        }
        if (state.notice) body.push(line(t(state.notice.key, { n: state.notice.n }), state.notice.error ? "small.text-danger" : "small.text-success"));
        if (!state.user) {
            body.push(h("label.form-label.small", {}, t("account.server")), h("div.d-flex.gap-2", {}, server, button(t("common.save"), () => session.setServer(server.value), "outline-secondary")), h("small.text-body-secondary", {}, t("account.serverHint")));
        }
        root.replaceChildren(...body);
    };

    async function confirmLogout() {
        const pending = await session.pending();
        if (pending && !confirm(t("account.logoutPending", { n: pending }))) return;
        await session.logout();
    }

    session.subscribe(draw);
    draw(session.state);
    return card(t("account.title"), root);
}

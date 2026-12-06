import test from "node:test";
import assert from "node:assert/strict";
import { createI18n } from "../src/js/foundation/i18n.js";

test("t() falls back to English, then to the key", () => {
    const i18n = createI18n({ messages: { ar: { a: "أ" }, en: { a: "A", b: "B" } } });
    assert.equal(i18n.t("a"), "أ");
    assert.equal(i18n.t("b"), "B");
    assert.equal(i18n.t("missing"), "missing");
});

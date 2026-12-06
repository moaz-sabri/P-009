import { createI18n } from "./foundation/i18n.js";
import ar from "../i18n/ar.json" with { type: "json" };
import en from "../i18n/en.json" with { type: "json" };

export const i18n = createI18n({ messages: { ar, en }, storageKey: "p009.lang" });
export const t = i18n.t;

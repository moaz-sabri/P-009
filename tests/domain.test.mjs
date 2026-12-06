import test from "node:test";
import assert from "node:assert/strict";
import { DAY, resolveLife, stage, touch, snooze, trash, restore, isPurgeDue } from "../src/js/domain/lifecycle.js";
import { normalizeUrl, isSavable, domainOf } from "../src/js/domain/url-normalize.js";
import { isValidCode, isCodeFree, resolve } from "../src/js/domain/shortcut-code.js";
import { pickToday } from "../src/js/domain/today.js";

const NOW = 1_800_000_000_000;
const item = (o = {}) => ({ id: "a", state: "shelf", touchedAt: NOW, snoozeUntil: null, intent: null, ...o });
const ago = (days) => NOW - days * DAY;

test("stage boundaries", () => {
    assert.equal(stage(item({ touchedAt: ago(6.9) }), NOW), "fresh");
    assert.equal(stage(item({ touchedAt: ago(7) }), NOW), "fading");
    assert.equal(stage(item({ touchedAt: ago(29.9) }), NOW), "fading");
    assert.equal(stage(item({ touchedAt: ago(30) }), NOW), "expired");
    assert.equal(stage(item({ state: "pinned", touchedAt: ago(500) }), NOW), "pinned");
    assert.equal(stage(item({ state: "trashed" }), NOW), "trashed");
});

test("touch renews life and clears snooze; snooze/trash/restore", () => {
    const old = item({ touchedAt: ago(40), snoozeUntil: NOW + DAY });
    assert.equal(stage(touch(old, NOW), NOW), "fresh");
    assert.equal(touch(old, NOW).snoozeUntil, null);
    assert.equal(snooze(item(), NOW).snoozeUntil, NOW + 3 * DAY);
    const t = trash(item(), NOW);
    assert.equal(t.state, "trashed");
    assert.equal(isPurgeDue(t, NOW + 29 * DAY), false);
    assert.equal(isPurgeDue(t, NOW + 30 * DAY), true);
    assert.equal(restore(t, NOW).state, "shelf");
});

test("normalizeUrl strips #fragment and utm_* only", () => {
    assert.equal(normalizeUrl("https://a.com/p?utm_source=x&id=1#top"), "https://a.com/p?id=1");
    assert.equal(normalizeUrl("https://a.com/p?UTM_Medium=x"), "https://a.com/p");
    assert.equal(normalizeUrl("chrome://settings"), null);
    assert.equal(isSavable("about:blank"), false);
    assert.equal(isSavable("not a url"), false);
    assert.equal(domainOf("https://www.github.com/x"), "github.com");
});

test("shortcut codes", () => {
    assert.equal(isValidCode("Y"), true);
    assert.equal(isValidCode("a b"), false);
    assert.equal(isValidCode(""), false);
    const items = [
        { id: "1", code: "y", title: "GitHub", domain: "github.com", state: "shelf" },
        { id: "2", code: "php", title: "PHP Docs", domain: "php.net", state: "shelf" },
        { id: "3", code: "yt", title: "YouTube", domain: "youtube.com", state: "trashed" },
    ];
    assert.equal(isCodeFree("y", items), false);
    assert.equal(isCodeFree("y", items, "1"), true);
    assert.equal(isCodeFree("yt", items), true); // trashed doesn't hold a code
    const r = resolve("y", items);
    assert.equal(r.exact.id, "1");
    assert.deepEqual(r.partial.map((i) => i.id), []);
    assert.equal(resolve("ph", items).partial[0].id, "2");
    assert.equal(resolve("", items).exact, null);
});

test("pickToday: limit, order, snooze, pinned", () => {
    const later = (id, d) => item({ id, intent: "later", touchedAt: ago(d) });
    const fading = (id, d) => item({ id, touchedAt: ago(d) });
    const items = [
        later("L1", 3), later("L2", 2), later("Lnew", 0.2),
        fading("F1", 20), fading("F2", 10),
        item({ id: "S", intent: "later", touchedAt: ago(5), snoozeUntil: NOW + DAY }),
        item({ id: "P", state: "pinned", touchedAt: ago(15) }),
        fading("E", 40),
    ];
    assert.deepEqual(pickToday(items, NOW).map((i) => i.id), ["L1", "L2", "F1", "F2"]);
    assert.equal(pickToday(items, NOW, 2).length, 2);
    const many = Array.from({ length: 12 }, (_, n) => fading(`x${n}`, 8 + n));
    assert.equal(pickToday(many, NOW).length, 5);
});

test("custom durations via settings", () => {
    const life = resolveLife({ freshDays: 3, fadingDays: 10, trashDays: 5 });
    assert.equal(stage(item({ touchedAt: ago(4) }), NOW, life), "fading");
    assert.equal(stage(item({ touchedAt: ago(10) }), NOW, life), "expired");
    assert.equal(isPurgeDue(trash(item(), NOW), NOW + 5 * DAY, life), true);
    assert.equal(pickToday([item({ id: "a", touchedAt: ago(4) })], NOW, 5, life).length, 1);
    // invalid: fresh >= fading, or non-numeric -> defaults
    assert.equal(resolveLife({ freshDays: 20, fadingDays: 10 }).freshDays, 7);
    assert.equal(resolveLife({ freshDays: "x", fadingDays: -1 }).fadingDays, 30);
});

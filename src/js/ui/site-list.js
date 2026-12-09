// A list where several pages of one site collapse into one expandable site node with branches.
import { groupBySite } from "../domain/site-groups.js";
import { h } from "../foundation/ui/dom.js";
import { favicon } from "./common.js";

/**
 * @param {{items:object[], openSet:Set<string>, scope:string, rowFor:(item:object, branch:boolean)=>HTMLElement, forceOpen?:boolean, grid?:boolean, tileFor?:(item:object)=>HTMLElement}} o
 */
export function siteList({ items, openSet, scope, rowFor, forceOpen = false, grid = false, tileFor }) {
    if (grid && tileFor) return h("ul.tiles.mb-2", {}, groupBySite(items).flatMap(g => g.items).map(tileFor));
    const ul = h("ul.items.mb-2");
    for (const { domain, items: pages } of groupBySite(items)) {
        if (pages.length === 1) { ul.append(rowFor(pages[0], false)); continue; }
        const key = `${scope}|${domain}`;
        const node = h("details.doc.site-node", { open: forceOpen || openSet.has(key) },
            h("summary", {}, favicon(pages[0]), h("span.site-name", {}, domain), h("span.badge.badge-line", {}, String(pages.length))),
            h("ul.items.branch", {}, pages.map(p => rowFor(p, true))));
        node.addEventListener("toggle", () => {
            if (forceOpen) return;
            if (node.hasAttribute("open")) openSet.add(key); else openSet.delete(key);
        });
        ul.append(h("li", {}, node));
    }
    return ul;
}

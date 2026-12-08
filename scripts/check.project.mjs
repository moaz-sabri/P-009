// Project rules for Tab Shelf (run by scripts/check.mjs).
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const errors = [];
const manifest = JSON.parse(await readFile("public/manifest.json", "utf8"));
const pkg = JSON.parse(await readFile("package.json", "utf8"));

if (manifest.manifest_version !== 3) errors.push("manifest.json: manifest_version must be 3");
if (manifest.version !== pkg.version) errors.push(`manifest.json: version ${manifest.version} != package.json ${pkg.version}`);
if (JSON.stringify(manifest.permissions) !== '["tabs","contextMenus","sidePanel"]') errors.push('manifest.json: permissions must be exactly ["tabs","contextMenus","sidePanel"]');
// "identity" is asked for only when the user presses Sign in (it opens the TAM sign-in window); nothing else is optional.
if (JSON.stringify(manifest.optional_permissions) !== '["identity"]') errors.push('manifest.json: optional_permissions must be exactly ["identity"]');
for (const key of ["host_permissions", "optional_host_permissions", "content_scripts"]) {
    if (key in manifest) errors.push(`manifest.json: "${key}" is not allowed (no site access)`);
}

const commands = manifest.commands ?? {};
const SLOTS = 8; // keep in step with SLOT_COUNT in src/js/domain/slots.js
for (let n = 1; n <= SLOTS; n++) if (!commands[`open-slot-${n}`]) errors.push(`manifest.json: missing command open-slot-${n}`);
for (const name of ["save-current", "search"]) if (!commands[name]) errors.push(`manifest.json: missing command ${name}`);
for (let n = 1; n <= 8; n++) if (!commands[`open-group-${n}`]) errors.push(`manifest.json: missing command open-group-${n}`); // keep in step with GROUP_SLOT_COUNT
if (!commands["open-panel"]) errors.push("manifest.json: missing command open-panel");
if (Object.values(commands).filter(c => c.suggested_key).length > 4) errors.push("manifest.json: Chrome allows at most 4 commands with suggested_key");

// chrome.* / browser.* only inside src/js/browser/.
const walk = async dir => (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter(f => f.isFile() && f.name.endsWith(".js"))
    .map(f => join(f.parentPath ?? f.path, f.name).replaceAll("\\", "/"));
const API = /\b(chrome|browser)\.(tabs|runtime|action|storage|commands|windows|contextMenus|alarms|menus|sidePanel)\b/;
for (const f of await walk("src/js")) {
    if (f.includes("/browser/") || f.includes("/foundation/")) continue;
    if (API.test(await readFile(f, "utf8"))) errors.push(`${f}: extension API outside src/js/browser/`);
}

if (errors.length) {
    for (const e of errors) console.error(`error ${e}`);
    process.exit(1);
}

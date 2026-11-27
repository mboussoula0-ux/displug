// Applies the 8ubah overlay onto a freshly cloned Kettu checkout, at build time.
// It does NOT contain any Kettu source — it only copies our own plugin folders in, registers them,
// and renames the user-visible "Kettu" strings to "8ubah". Run:  node scripts/apply-overlay.mjs <kettuDir> <overlayDir>
import { readFileSync, writeFileSync, cpSync, existsSync } from "node:fs";
import { join } from "node:path";

const KETTU = process.argv[2] || "kettu";
const OVERLAY = process.argv[3] || "overlay";

// 1) our built-in plugins (folder name under overlay/plugins == folder name under src/core/plugins)
const PLUGINS = ["8ubah-noblocked", "8ubah-callidle", "8ubah-relnotify", "8ubah-hidden", "8ubah-questify"];
for (const p of PLUGINS) {
    cpSync(join(OVERLAY, "plugins", p), join(KETTU, "src/core/plugins", p), { recursive: true });
    console.log("copied plugin:", p);
}

// 2) register them inside getCorePlugins() — insert require() lines right after the object opens `=> ({`
const idxPath = join(KETTU, "src/core/plugins/index.ts");
let idx = readFileSync(idxPath, "utf8");
const entries = PLUGINS.map(p => `        "8ubah.${p.replace("8ubah-", "")}": require("./${p}"),`).join("\n");
if (!idx.includes("8ubah.")) {
    idx = idx.replace(/=>\s*\(\{/, m => `${m}\n${entries}`);
    writeFileSync(idxPath, idx);
    console.log("registered", PLUGINS.length, "plugins in getCorePlugins()");
} else {
    console.log("plugins already registered, skipping");
}

// 3) rebrand: rename the user-visible "Kettu" display strings to "8ubah" (leave URLs/repo links alone)
const i18nPath = join(KETTU, "src/core/i18n/default.json");
if (existsSync(i18nPath)) {
    let j = readFileSync(i18nPath, "utf8");
    j = j
        .replace(/"Kettu"/g, '"8ubah"')
        .replace(/Kettu URL/g, "8ubah URL")
        .replace(/Load Kettu from/g, "Load 8ubah from")
        .replace(/Send Kettu debug/g, "Send 8ubah debug")
        .replace(/Failed to load Kettu/g, "Failed to load 8ubah");
    writeFileSync(i18nPath, j);
    console.log("rebranded i18n strings Kettu -> 8ubah");
} else {
    console.log("WARNING: default.json not found — adjust the rebrand path for this Kettu version");
}

console.log("8ubah overlay applied successfully.");

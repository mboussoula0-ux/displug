// Applies the 8ubah overlay onto a freshly cloned Kettu checkout, at build time.
// It does NOT contain any Kettu source — it only copies our own plugin folders in, registers them,
// and renames the user-visible "Kettu" strings to "8ubah". Run:  node scripts/apply-overlay.mjs <kettuDir> <overlayDir>
import { readFileSync, writeFileSync, cpSync, existsSync } from "node:fs";
import { join } from "node:path";

const KETTU = process.argv[2] || "kettu";
const OVERLAY = process.argv[3] || "overlay";

// 1) our built-in plugins (folder name under overlay/plugins == folder name under src/core/plugins)
const PLUGINS = ["8ubah-noblocked", "8ubah-callidle", "8ubah-relnotify", "8ubah-hidden", "8ubah-questify", "8ubah-rpc", "8ubah-statusrotator", "8ubah-dontcontrol", "8ubah-controller", "8ubah-questdebug"];
for (const p of PLUGINS) {
    cpSync(join(OVERLAY, "plugins", p), join(KETTU, "src/core/plugins", p), { recursive: true });
    console.log("copied plugin:", p);
}

// 1b) our custom settings page(s) (overlay/pages/<name> -> src/core/ui/settings/pages/<name>)
const PAGES = ["8ubahFeatures"];
for (const pg of PAGES) {
    cpSync(join(OVERLAY, "pages", pg), join(KETTU, "src/core/ui/settings/pages", pg), { recursive: true });
    console.log("copied page:", pg);
}

// 1c) shared lib files (overlay/lib/<file> -> src/lib/<file>, imported as @lib/<file>)
const LIBS = ["8ubahFlags.ts"];
for (const lf of LIBS) {
    cpSync(join(OVERLAY, "lib", lf), join(KETTU, "src/lib", lf));
    console.log("copied lib:", lf);
}

// 2) register them inside getCorePlugins() — insert require() lines right after the object opens `=> ({`
const idxPath = join(KETTU, "src/core/plugins/index.ts");
let idx = readFileSync(idxPath, "utf8");
// Each plugin require() is wrapped: if a plugin throws WHILE LOADING, it is skipped (replaced by a
// disabled stub shown as "(failed to load)") and logged, instead of taking the whole mod down with it.
const entries = PLUGINS.map(p => {
    const id = `8ubah.${p.replace("8ubah-", "")}`;
    return `        "${id}": (() => { try { return require("./${p}"); } catch (e) { try { console.log("[8ubah] plugin failed to load: ${id}:", String((e && e.message) || e)); } catch (_e) {} return { default: { manifest: { id: "${id}", version: "0.0.0", type: "plugin", spec: 3, main: "", display: { name: "${id} (failed to load)", description: "This plugin threw while loading and was skipped.", authors: [] } }, start() {}, stop() {} }, preenabled: false }; } })(),`;
}).join("\n");
if (!idx.includes("8ubah.")) {
    idx = idx.replace(/=>\s*\(\{/, m => `${m}\n${entries}`);
    writeFileSync(idxPath, idx);
    console.log("registered", PLUGINS.length, "plugins in getCorePlugins()");
} else {
    console.log("plugins already registered, skipping");
}

// 3) full rebrand + links. edit() safely patches a file only if it exists.
function edit(rel, fn) {
    const p = join(KETTU, rel);
    if (!existsSync(p)) { console.log("skip (not found):", rel); return; }
    const before = readFileSync(p, "utf8");
    const after = fn(before);
    if (after !== before) { writeFileSync(p, after); console.log("edited:", rel); }
    else console.log("no change:", rel);
}

// 3a) i18n display strings (page title, info-row label, debug/custom-url text)
edit("src/core/i18n/default.json", s => s
    .replace(/"Kettu"/g, '"8ubah"')
    .replace(/Kettu URL/g, "8ubah URL")
    .replace(/Send Kettu debug/g, "Send 8ubah debug")
    .replace(/Load Kettu from/g, "Load 8ubah from"));

// 3b) settings section name (hardcoded in the settings registry)
edit("src/core/ui/settings/index.ts", s => s.replace(/name:\s*"Kettu"/g, 'name: "8ubah"'));

// 3c) Discord invite -> your server
edit("src/lib/utils/constants.ts", s => s.replace(/(DISCORD_SERVER\s*=\s*)"[^"]*"/, '$1"https://discord.gg/ulp"'));

// 3d) General settings page: rename the Safe Mode subtitle, and REMOVE the Codeberg + GitHub link rows.
edit("src/core/ui/settings/pages/General/index.tsx", s => s
    .replace(/Load Kettu without loading add-ons/g, "Load 8ubah without loading add-ons")
    // Each row is anchored on its unique onPress openURL(CODEBERG/GITHUB) and extended to the row's own
    // "/>". The (?!<TableRow[\s>]) guard allows the nested <TableRow.Icon .../> yet stops the match from
    // crossing into the NEXT row, so we never cut a row in half (that stray "}" was the old build break).
    .replace(/<TableRow\b(?:(?!<TableRow[\s>])[\s\S])*?Linking\.openURL\(CODEBERG\)\s*\}\s*\/>\s*/g, "")
    .replace(/<TableRow\b(?:(?!<TableRow[\s>])[\s\S])*?Linking\.openURL\(GITHUB\)\s*\}\s*\/>\s*/g, ""));

// 3e) startup / crash strings, AND copy any load failure to the clipboard (alert() is unreliable in
// Discord's RN — it can fail silently — so on a crash we copy the full stack to the clipboard and
// show a toast telling the user to paste it. This is our on-device error channel.)
edit("src/entry.ts", s => s
    .replace(/Failed to load Kettu/g, "Failed to load 8ubah")
    .replace(/`Kettu: /g, "`8ubah: ")
    .replace(
        "console.log(stack ?? e?.toString?.() ?? e);",
        `console.log(stack ?? e?.toString?.() ?? e);
        try {
            const _m = require("@metro");
            const _txt = "Failed to load 8ubah!\\n" + (stack || (e && e.toString && e.toString()) || String(e));
            const _cb = _m.findByProps("setString", "getString") || _m.findByProps("setString");
            if (_cb && _cb.setString) _cb.setString(_txt);
            const _t = _m.findByProps("showToast");
            if (_t && _t.showToast) _t.showToast("8ubah error copied to clipboard — paste it to rayan");
        } catch (_c) {}`
    ));

// 3f) settings menu: put our "الإضافات" (8ubah Features) page at the TOP, and remove the Kettu
// plugin/theme/font/browser repo pages so only our own system shows. Each removed item is a flat
// object with no nested braces, so the lazy match ends at the item's own closing "},".
edit("src/core/ui/settings/index.ts", s => s
    .replace(/items:\s*\[/, m => `${m}
            {
                key: "8UBAH_FEATURES",
                title: () => "الإضافات",
                icon: findAssetId("AppsIcon"),
                render: () => import("@core/ui/settings/pages/8ubahFeatures")
            },`)
    .replace(/\{\s*key:\s*"BUNNY_PLUGINS"[\s\S]*?\},\s*/, "")
    .replace(/\{\s*key:\s*"BUNNY_THEMES"[\s\S]*?\},\s*/, "")
    .replace(/\{\s*key:\s*"BUNNY_FONTS"[\s\S]*?\},\s*/, "")
    .replace(/\{\s*key:\s*"KETTU_BROWSER"[\s\S]*?\},\s*/, ""));

console.log("8ubah overlay applied successfully.");

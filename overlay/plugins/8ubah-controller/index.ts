// 8ubah Controller — internal, always-on. Reads the native panel's feature flags
// (pyoncord/8ubah-features.json) and starts/stops the matching 8ubah plugins to match, on launch and
// then every couple of seconds so toggling a switch in the native dylib panel takes effect live.
// The native file is the source of truth: an id missing from it counts as OFF.
import { defineCorePlugin } from "..";
import { enablePlugin, disablePlugin, isPluginEnabled } from "@lib/addons/plugins";
import { readFlags, FEATURE_IDS } from "@lib/8ubahFlags";

let timer: any = null;
let lastRaw = "";

async function apply(): Promise<void> {
    let flags: Record<string, boolean> = {};
    try { flags = await readFlags(); } catch { return; }
    for (const id of FEATURE_IDS) {
        const want = !!flags[id];
        const have = isPluginEnabled(id);
        try {
            if (want && !have) await enablePlugin(id, true);
            else if (!want && have) disablePlugin(id);
        } catch { /* a plugin that fails to start just stays off */ }
    }
}

async function poll(): Promise<void> {
    try {
        const flags = await readFlags();
        const raw = JSON.stringify(flags);
        if (raw !== lastRaw) { lastRaw = raw; await apply(); }
    } catch { /* ignore */ }
}

export const preenabled = true; // internal: always runs

export default defineCorePlugin({
    manifest: {
        id: "8ubah.controller", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Controller", description: "Applies the native panel's plugin switches", authors: [{ name: "rayan" }] },
    },
    start() {
        poll();                         // apply current flags immediately (lastRaw starts "")
        timer = setInterval(poll, 2000); // then reconcile live every 2s
    },
    stop() { if (timer) { clearInterval(timer); timer = null; } },
});

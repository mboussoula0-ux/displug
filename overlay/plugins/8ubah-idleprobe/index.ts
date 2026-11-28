// 8ubah Idle Probe — TEMPORARY one-shot. Finds the CallIdleManager (the module that kicks you from a call
// when alone) and copies its function list to the clipboard ONCE, a few seconds after launch, so No Call
// Idle can disable the timer at its source. Removed right after.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName, findExports } from "@metro";
import { showToast } from "@lib/ui/toasts";

let done = false;
const BASE = /^(doEmitChanges|.*ChangeListener|_?mustEmitChanges|emitChange|getName|initialize|getClass|constructor|waitFor|registerActionHandlers|syncWith|hasChangeCallbacks|getDispatchToken)$/;
function allFns(obj: any): string[] {
    const out = new Set<string>();
    try { let o = obj, d = 0; while (o && o !== Object.prototype && d < 8) { for (const k of Object.getOwnPropertyNames(o)) { try { if (typeof obj[k] === "function" && !BASE.test(k)) out.add(k); } catch { /* ignore */ } } o = Object.getPrototypeOf(o); d++; } } catch { /* ignore */ }
    return [...out];
}
function copy(t: string) {
    try { (findByProps("setString", "getString") || findByProps("setString"))?.setString?.(t); } catch { /* ignore */ }
    try { showToast("Idle probe نُسخ — الصقه وأرسله"); } catch { /* ignore */ }
}

function run(): void {
    if (done) return; done = true;
    const L: string[] = ["=== 8ubah idle probe ==="];
    const tries: Record<string, any> = {
        "props:handleIdleTime": (() => { try { return findByProps("handleIdleTime"); } catch { return null; } })(),
        "props:getIdleSince": (() => { try { return findByProps("getIdleSince"); } catch { return null; } })(),
        "store:CallIdleManager": (() => { try { return findByStoreName("CallIdleManager"); } catch { return null; } })(),
        "store:CallIdleStore": (() => { try { return findByStoreName("CallIdleStore"); } catch { return null; } })(),
    };
    for (const [label, mod] of Object.entries(tries)) {
        try { L.push(`${label}: ${mod ? allFns(mod).join(",") : "null"}`); } catch (e: any) { L.push(`${label}: ERR ${e?.message || e}`); }
    }
    // also find a module whose source mentions the CallIdle disconnect, and dump its fn names
    try {
        const m: any = findExports((x: any) => { try { return x && typeof x === "object" && (typeof x.handleIdleTime === "function" || typeof x.getIdleSince === "function" || typeof x.startIdleTimer === "function"); } catch { return false; } });
        L.push("byShape: " + (m ? allFns(m).join(",") : "null"));
    } catch (e: any) { L.push("byShape ERR: " + (e?.message || e)); }
    copy(L.join("\n"));
}

export const preenabled = true;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.idleprobe", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Idle Probe", description: "one-shot", authors: [{ name: "rayan" }] },
    },
    start() { setTimeout(() => { try { run(); } catch { /* ignore */ } }, 6000); },
    stop() { /* nothing */ },
});

// 8ubah Diag — TEMPORARY diagnostic. Always on. On launch it gathers the real Discord module shapes on
// THIS device (store function names, whether key actions/props exist, the 8ubah flag/config files, which
// plugins are enabled) and copies a compact report to the clipboard, then shows a toast. Paste it to rayan.
// This is how we fix plugins with real data instead of guessing. It will be removed once things work.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { before } from "@lib/api/patcher";
import { showToast } from "@lib/ui/toasts";
import { pluginSettings } from "@lib/addons/plugins";
import { readFlags, readConfig, FEATURE_IDS } from "@lib/8ubahFlags";

// Rolling log of voice/call/idle dispatches — so when you get idle-kicked we can SEE the exact action.
const monitor: string[] = [];
let monUnpatch: (() => void) | undefined;
let copyPending = false;
function startMonitor(): void {
    try {
        const Flux: any = findByProps("dispatch", "subscribe");
        if (!Flux || monUnpatch) return;
        monUnpatch = before("dispatch", Flux, (args: any[]) => {
            try {
                const t = args?.[0]?.type;
                if (typeof t === "string" && /VOICE|CALL|IDLE|AFK|DISCONNECT|RTC_CONNECTION|STREAM/i.test(t)) {
                    const ts = new Date().toISOString().slice(11, 19);
                    monitor.push(`${ts} ${t}`);
                    if (monitor.length > 60) monitor.shift();
                    // re-copy the report shortly after (debounced) so a kick lands in your clipboard
                    if (!copyPending) { copyPending = true; setTimeout(() => { copyPending = false; buildReport().then(copy).catch(() => {}); }, 2500); }
                }
            } catch { /* ignore */ }
        });
    } catch { /* ignore */ }
}

// walk the prototype chain — Discord store methods (isBlocked, can, getChannel…) live on the prototype,
// not as own keys, so plain Object.keys misses them.
const BASE = /^(doEmitChanges|.*ChangeListener|_?mustEmitChanges|emitChange|getName|initialize|getClass|constructor|waitFor|registerActionHandlers|syncWith|hasChangeCallbacks|getDispatchToken|__proto__)$/;
function allFns(obj: any): string[] {
    const out = new Set<string>();
    try {
        let o = obj; let depth = 0;
        while (o && o !== Object.prototype && depth < 8) {
            for (const k of Object.getOwnPropertyNames(o)) {
                try { if (typeof obj[k] === "function" && !BASE.test(k)) out.add(k); } catch { /* getter threw */ }
            }
            o = Object.getPrototypeOf(o); depth++;
        }
    } catch { /* ignore */ }
    return [...out];
}
function storeFns(name: string): string {
    try {
        const s: any = findByStoreName(name);
        if (!s) return `${name}: NOT_FOUND`;
        return `${name}: ${allFns(s).join(",")}`;
    } catch (e: any) { return `${name}: ERR ${e?.message || e}`; }
}
function propsFound(label: string, ...props: string[]): string {
    try { const m: any = findByProps(...props); return `${label}: ${m ? "FOUND(" + Object.keys(m).filter(k => typeof m[k] === "function").slice(0, 12).join(",") + ")" : "no"}`; }
    catch (e: any) { return `${label}: ERR ${e?.message || e}`; }
}

async function buildReport(): Promise<string> {
    const L: string[] = ["=== 8ubah diag ==="];
    try {
        const di: any = findByProps("getDebugInfo")?.getDebugInfo?.();
        if (di) L.push(`discord: ${di?.discord?.version} (${di?.discord?.build})  os:${di?.os?.name} ${di?.os?.version}`);
    } catch { /* ignore */ }
    // plugin enabled state
    try {
        const en = FEATURE_IDS.concat(["8ubah.controller", "8ubah.diag"]).map(id => `${id}=${pluginSettings[id]?.enabled ? 1 : 0}`);
        L.push("enabled: " + en.join(" "));
    } catch (e: any) { L.push("enabled: ERR " + (e?.message || e)); }
    // flag + config files
    try { L.push("flags: " + JSON.stringify(await readFlags())); } catch (e: any) { L.push("flags: ERR " + (e?.message || e)); }
    try { for (const id of ["8ubah.rpc", "8ubah.statusrotator", "8ubah.dontcontrol"]) L.push(`cfg[${id}]: ` + JSON.stringify(await readConfig(id))); } catch (e: any) { L.push("cfg: ERR " + (e?.message || e)); }
    // store shapes (this is the part that tells us the real function names on mobile)
    for (const s of ["RelationshipStore", "PermissionStore", "VoiceStateStore", "ChannelStore", "SelectedChannelStore", "UserStore", "GuildStore", "QuestsStore", "RunningGameStore", "ApplicationStreamingStore"]) L.push(storeFns(s));
    // quest internals (for Questify)
    L.push(propsFound("claimQuestReward", "claimQuestReward"));
    L.push(propsFound("sendHeartbeat/quest", "sendHeartbeat"));
    try {
        const holder: any = findByProps("quests", "getQuest") || findByStoreName("QuestsStore") || findByStoreName("QuestStore");
        L.push("questHolder: " + (holder ? Object.getOwnPropertyNames(holder).filter((k: string) => { try { return typeof holder[k] !== "function"; } catch { return false; } }).slice(0, 20).join(",") : "none"));
        const q = holder?.quests;
        let qarr: any[] = [];
        if (q) qarr = (typeof q.values === "function") ? [...q.values()] : (Array.isArray(q) ? q : Object.values(q));
        L.push("questCount: " + qarr.length);
        const now = Date.now();
        const active = qarr.find((x: any) => { try { const e = x?.config?.expiresAt ? new Date(x.config.expiresAt).getTime() : 0; return e > now && !x?.userStatus?.claimedAt; } catch { return false; } });
        if (active) {
            L.push("activeQuest.id: " + active.id + "  name: " + (active?.config?.messages?.questName || "?"));
            L.push("activeQuest.tasks: " + JSON.stringify(active?.config?.taskConfigV2?.tasks || active?.config?.taskConfig?.tasks || {}).slice(0, 700));
            L.push("activeQuest.userStatus: " + JSON.stringify(active?.userStatus || null).slice(0, 500));
        } else {
            L.push("activeQuest: none (all expired/claimed)");
        }
    } catch (e: any) { L.push("quests: ERR " + (e?.message || e)); }
    // key modules
    L.push(propsFound("selectVoiceChannel", "selectVoiceChannel"));
    L.push(propsFound("fetchAssetIds", "fetchAssetIds"));
    L.push(propsFound("showToast", "showToast"));
    L.push(propsFound("setString(clipboard)", "setString", "getString"));
    L.push(propsFound("getCurrentUser", "getCurrentUser"));
    L.push("monitor(voice/call, newest last):\n" + (monitor.length ? monitor.join("\n") : "(none yet — join a call)"));
    return L.join("\n");
}

function copy(text: string): void {
    try {
        const cb: any = findByProps("setString", "getString") || findByProps("setString");
        cb?.setString?.(text);
    } catch { /* ignore */ }
    try { showToast("8ubah diag نُسخ — الصقه وأرسله"); } catch { /* ignore */ }
}

export const preenabled = true; // temporary: always run so the report is ready after launch

export default defineCorePlugin({
    manifest: {
        id: "8ubah.diag", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Diag", description: "Copies a device diagnostic to the clipboard", authors: [{ name: "rayan" }] },
    },
    start() {
        startMonitor();
        // slight delay so stores/metro are fully ready
        setTimeout(() => { buildReport().then(copy).catch(() => {}); }, 4000);
    },
    stop() { try { monUnpatch?.(); } catch { /* ignore */ } monUnpatch = undefined; },
});

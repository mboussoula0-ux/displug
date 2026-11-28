// 8ubah Diag — TEMPORARY diagnostic. Always on. On launch it gathers the real Discord module shapes on
// THIS device (store function names, whether key actions/props exist, the 8ubah flag/config files, which
// plugins are enabled) and copies a compact report to the clipboard, then shows a toast. Paste it to rayan.
// This is how we fix plugins with real data instead of guessing. It will be removed once things work.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { pluginSettings } from "@lib/addons/plugins";
import { readFlags, readConfig, FEATURE_IDS } from "@lib/8ubahFlags";

function storeFns(name: string): string {
    try {
        const s: any = findByStoreName(name);
        if (!s) return `${name}: NOT_FOUND`;
        const fns = Object.keys(s).filter(k => { try { return typeof s[k] === "function"; } catch { return false; } });
        return `${name}: ${fns.join(",")}`;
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
    for (const s of ["RelationshipStore", "PermissionStore", "VoiceStateStore", "ChannelStore", "SelectedChannelStore", "UserStore", "GuildStore"]) L.push(storeFns(s));
    // key modules
    L.push(propsFound("selectVoiceChannel", "selectVoiceChannel"));
    L.push(propsFound("fetchAssetIds", "fetchAssetIds"));
    L.push(propsFound("showToast", "showToast"));
    L.push(propsFound("setString(clipboard)", "setString", "getString"));
    L.push(propsFound("getCurrentUser", "getCurrentUser"));
    return L.join("\n");
}

function copy(text: string): void {
    try {
        const cb: any = findByProps("setString", "getString") || findByProps("setString");
        cb?.setString?.(text);
    } catch { /* ignore */ }
    try { findByProps("showToast")?.showToast?.("8ubah diag نُسخ — الصقه وأرسله"); } catch { /* ignore */ }
}

export const preenabled = true; // temporary: always run so the report is ready after launch

export default defineCorePlugin({
    manifest: {
        id: "8ubah.diag", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Diag", description: "Copies a device diagnostic to the clipboard", authors: [{ name: "rayan" }] },
    },
    start() {
        // slight delay so stores/metro are fully ready
        setTimeout(() => { buildReport().then(copy).catch(() => {}); }, 4000);
    },
    stop() { /* nothing */ },
});

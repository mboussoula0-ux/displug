// 8ubah Custom RPC — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Sets a custom Rich Presence (status/activity) on your account that stays while Discord is open.
// Supports: name, details, state, activity type, big/small image + tooltips, two buttons, elapsed time, stream link.
// The dispatch (LOCAL_ACTIVITY_UPDATE / socketId "CustomRPC") matches how Discord itself applies a local activity.
import { defineCorePlugin } from "..";
import { findByProps } from "@metro";
import { FluxDispatcher } from "@metro/common";
import {
    Stack, TableRow, TableRowGroup, TableSwitchRow,
    TableRadioGroup, TableRadioRow, TextInput, Button, Text,
} from "@metro/common/components";
import { ScrollView } from "react-native";
import * as React from "react";
import { createStorageAsync } from "@lib/api/storage";
import { readConfig } from "@lib/8ubahFlags";
import { showToast } from "@lib/ui/toasts";

// --- activity types ---
const ActivityType = { PLAYING: 0, STREAMING: 1, LISTENING: 2, WATCHING: 3, COMPETING: 5 } as const;

interface RpcConfig {
    enabled: boolean;
    appID: string;
    name: string;
    details: string;
    state: string;
    type: number;
    streamLink: string;
    showTime: boolean;
    bigImage: string;   // asset key or external image URL
    bigText: string;
    smallImage: string;
    smallText: string;
    btn1Text: string; btn1URL: string;
    btn2Text: string; btn2URL: string;
}

const DEFAULTS: RpcConfig = {
    enabled: false, appID: "", name: "", details: "", state: "",
    type: ActivityType.PLAYING, streamLink: "", showTime: true,
    bigImage: "", bigText: "", smallImage: "", smallText: "",
    btn1Text: "", btn1URL: "", btn2Text: "", btn2URL: "",
};

// In-memory config (works even if disk persistence fails). Persistence is best-effort.
let cfg: RpcConfig = { ...DEFAULTS };
let storage: any = null;

async function loadConfig(): Promise<void> {
    try {
        storage = await createStorageAsync("8ubah/rpc.json", { dflt: { ...DEFAULTS } });
        cfg = { ...DEFAULTS, ...storage };
    } catch { /* keep in-memory defaults */ }
}

function saveConfig(): void {
    try { if (storage) Object.assign(storage, cfg); } catch { /* ignore */ }
}

// Resolve an image into something Discord accepts as large_image/small_image.
// - An EXTERNAL http(s) URL (e.g. a Discord CDN link) → media-proxy asset via getAssetFromImageURL; this
//   needs NO application id, which is why a plain image URL now actually shows.
// - A bare asset KEY registered under an app id → fetchAssetIds.
async function resolveAsset(appID: string, key: string): Promise<string | undefined> {
    if (!key) return undefined;
    const AAU: any = findByProps("getAssetFromImageURL", "fetchAssetIds") || findByProps("fetchAssetIds") || findByProps("getAssetFromImageURL");
    const isUrl = /^https?:\/\//i.test(key);
    // fetchAssetIds(appId, [key]) is the reliable path on mobile: for an EXTERNAL url it returns an
    // "mp:external/…" media-proxy id (what Discord actually renders as large_image); for a bare asset KEY it
    // returns the registered asset id. A raw url as large_image does NOT render, which is why the image was blank.
    try {
        if (AAU?.fetchAssetIds && appID) {
            const ids = await AAU.fetchAssetIds(appID, [key]);
            if (ids && ids[0]) return ids[0];
        }
    } catch { /* try next */ }
    if (isUrl) {
        try { if (AAU?.getAssetFromImageURL) { const r = await AAU.getAssetFromImageURL(key); if (r) return r; } } catch { /* next */ }
        try { if (AAU?.getAssetFromImageURL) { const r = await AAU.getAssetFromImageURL(appID, key); if (r) return r; } } catch { /* next */ }
    }
    return key; // last resort
}

let revision = 0;

async function applyRpc(): Promise<void> {
    const rev = ++revision;
    try {
        if (!cfg.enabled || !cfg.name) {
            FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "CustomRPC", activity: null });
            return;
        }
        // Discord drops images AND buttons from an activity whose application_id is "0"/invalid (only the text
        // survives). So a VALID application id is required — default to a real public app when the user set none,
        // which is exactly why the picture, the button and its link never appeared.
        const appID = (cfg.appID && /^\d{17,20}$/.test(cfg.appID)) ? cfg.appID : "1108588077900898424";
        // STREAMING only renders with a valid stream url (twitch/youtube). Without one it shows nothing, so
        // fall back to PLAYING — that's almost certainly why a "Streaming" RPC appeared blank.
        let type = cfg.type;
        const streamOk = !!(cfg.streamLink && /^https?:\/\//i.test(cfg.streamLink));
        if (type === ActivityType.STREAMING && !streamOk) type = ActivityType.PLAYING;
        const activity: any = {
            application_id: appID,
            name: cfg.name,
            type,
            flags: 1 << 0,
        };
        if (cfg.details) activity.details = cfg.details;
        if (cfg.state) activity.state = cfg.state;
        if (type === ActivityType.STREAMING && streamOk) activity.url = cfg.streamLink;
        if (cfg.showTime) activity.timestamps = { start: Date.now() };

        // Buttons: a malformed URL (e.g. "discord.gg/x" with no scheme) makes Discord reject the WHOLE
        // activity, so the presence shows nothing. Normalize to https:// and only add a button that has
        // BOTH a label and a valid http(s) URL (paired by index).
        const norm = (u: string): string => {
            u = (u || "").trim();
            if (!u) return "";
            if (!/^https?:\/\//i.test(u)) u = "https://" + u;
            return /^https?:\/\/.+\..+/i.test(u) ? u : "";
        };
        const btns: string[] = [];
        const urls: string[] = [];
        const u1 = norm(cfg.btn1URL); if (cfg.btn1Text && u1) { btns.push(cfg.btn1Text); urls.push(u1); }
        const u2 = norm(cfg.btn2URL); if (cfg.btn2Text && u2) { btns.push(cfg.btn2Text); urls.push(u2); }
        if (btns.length) { activity.buttons = btns; activity.metadata = { button_urls: urls }; }
        if (cfg.bigImage) {
            activity.assets = activity.assets || {};
            activity.assets.large_image = await resolveAsset(appID, cfg.bigImage);
            if (cfg.bigText) activity.assets.large_text = cfg.bigText;
            try { showToast("صورة RPC: " + String(activity.assets.large_image ?? "—").slice(0, 44)); } catch { /* ignore */ }
        }
        if (cfg.smallImage) {
            activity.assets = activity.assets || {};
            activity.assets.small_image = await resolveAsset(appID, cfg.smallImage);
            if (cfg.smallText) activity.assets.small_text = cfg.smallText;
        }
        // drop empty fields
        for (const k of Object.keys(activity)) {
            if (k === "type" || k === "flags") continue;
            const v = activity[k];
            if (v == null || (typeof v === "string" && v.length === 0)) delete activity[k];
        }
        if (rev !== revision) return; // a newer apply ran while we awaited
        FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "CustomRPC", activity });
    } catch { /* never crash the client over presence */ }
}

// read a string out of whatever the TextInput hands onChange (string in the new design, event in legacy)
const asText = (v: any): string => (typeof v === "string" ? v : (v?.nativeEvent?.text ?? v?.target?.value ?? ""));

function RpcSettings(): any {
    const [, force] = React.useState(0);
    const [ready, setReady] = React.useState(!!storage || true);
    React.useEffect(() => { if (!storage) loadConfig().then(() => { setReady(true); force(x => x + 1); }); }, []);

    const set = (patch: Partial<RpcConfig>) => { cfg = { ...cfg, ...patch }; saveConfig(); force(x => x + 1); applyRpc(); };
    const field = (label: string, key: keyof RpcConfig, placeholder = "") =>
        React.createElement(TextInput, {
            key, label, placeholder, value: String((cfg as any)[key] ?? ""),
            onChange: (v: any) => set({ [key]: asText(v) } as any),
        });

    if (!ready) return React.createElement(Text, null, "…");

    return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 48 } },
        React.createElement(Stack, { style: { paddingVertical: 20, paddingHorizontal: 12 }, spacing: 16 },
            React.createElement(TableRowGroup, { title: "RPC" },
                React.createElement(TableSwitchRow, {
                    label: "Enabled", value: cfg.enabled,
                    onValueChange: (v: boolean) => set({ enabled: v }),
                }),
            ),
            field("App name", "name", "My Game"),
            field("Details", "details", "Line 2"),
            field("State", "state", "Line 3"),
            field("App ID", "appID", "optional — a Discord application id"),
            React.createElement(TableRadioGroup, {
                title: "Type",
                value: cfg.type,
                onChange: (v: number) => set({ type: Number(v) }),
            },
                React.createElement(TableRadioRow, { label: "Playing", value: ActivityType.PLAYING }),
                React.createElement(TableRadioRow, { label: "Streaming", value: ActivityType.STREAMING }),
                React.createElement(TableRadioRow, { label: "Listening", value: ActivityType.LISTENING }),
                React.createElement(TableRadioRow, { label: "Watching", value: ActivityType.WATCHING }),
                React.createElement(TableRadioRow, { label: "Competing", value: ActivityType.COMPETING }),
            ),
            field("Stream link", "streamLink", "https://twitch.tv/… (Streaming only)"),
            field("Large image", "bigImage", "asset name or image URL"),
            field("Large image text", "bigText"),
            field("Small image", "smallImage", "asset name or image URL"),
            field("Small image text", "smallText"),
            field("Button 1 text", "btn1Text"),
            field("Button 1 URL", "btn1URL"),
            field("Button 2 text", "btn2Text"),
            field("Button 2 URL", "btn2URL"),
            React.createElement(TableRowGroup, { title: "Time" },
                React.createElement(TableSwitchRow, {
                    label: "Show elapsed time", value: cfg.showTime,
                    onValueChange: (v: boolean) => set({ showTime: v }),
                }),
            ),
            React.createElement(Button, {
                text: "Apply now", variant: "primary",
                onPress: () => applyRpc(),
            }),
        ),
    );
}

// Pull config set from the NATIVE panel's ⚙️ screen (8ubah-config.json). It is the source of truth when
// present, so what you type in the dylib panel drives the RPC. Fields map onto the in-memory cfg.
let nativeTimer: any = null;
let lastNativeRaw = "";
async function syncFromNative(): Promise<void> {
    try {
        const nc: any = await readConfig("8ubah.rpc");
        const raw = JSON.stringify(nc || {});
        if (raw === lastNativeRaw) return;
        lastNativeRaw = raw;
        // Only override a field when the panel actually set a non-empty value, so an empty native config
        // never wipes a presence you set elsewhere. (This fixed RPC vanishing after the native-config change.)
        const s = (v: any, cur: any) => (typeof v === "string" && v.length > 0) ? v : cur;
        cfg.enabled = true; // the plugin running IS the on-state; the panel toggles that separately
        cfg.appID = s(nc.appID, cfg.appID);
        cfg.name = s(nc.name, cfg.name);
        cfg.details = s(nc.details, cfg.details);
        cfg.state = s(nc.state, cfg.state);
        cfg.bigImage = s(nc.image, cfg.bigImage);
        cfg.btn1Text = s(nc.button1, cfg.btn1Text);
        cfg.btn1URL = s(nc.button1url, cfg.btn1URL);
        if (typeof nc.type === "number") cfg.type = nc.type;
        applyRpc();
    } catch { /* ignore */ }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.rpc", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Custom RPC", description: "Set a custom Rich Presence on your account", authors: [{ name: "rayan" }] },
    },
    SettingsComponent: RpcSettings,
    start() {
        loadConfig().then(() => { syncFromNative(); });
        nativeTimer = setInterval(syncFromNative, 3000);
    },
    stop() {
        if (nativeTimer) { clearInterval(nativeTimer); nativeTimer = null; }
        try { FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "CustomRPC", activity: null }); } catch { /* ignore */ }
    },
});

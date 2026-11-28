// 8ubah Dont Control Me — built-in plugin. Original code.
// Fights others moving or disconnecting you from a voice channel: it remembers the channel you joined
// (your "anchor") and, if you get MOVED to another channel or DISCONNECTED, it rejoins the anchor.
// Each protection can be turned off in its settings. NOTE: a server MUTE/DEAFEN set by a moderator is
// enforced by Discord's server and cannot be removed from the client, so those are not offered here.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { before } from "@lib/api/patcher";
import { instead } from "@lib/api/patcher";
import {
    Stack, TableRowGroup, TableSwitchRow, Text,
} from "@metro/common/components";
import { ScrollView } from "react-native";
import * as React from "react";
import { createStorageAsync } from "@lib/api/storage";
import { readConfig } from "@lib/8ubahFlags";

interface DCMConfig { antiMove: boolean; antiDisconnect: boolean; }
const DEFAULTS: DCMConfig = { antiMove: true, antiDisconnect: true };

let cfg: DCMConfig = { ...DEFAULTS };
let storage: any = null;

async function loadConfig(): Promise<void> {
    try { storage = await createStorageAsync("8ubah/dontcontrol.json", { dflt: { ...DEFAULTS } }); cfg = { ...DEFAULTS, ...storage }; }
    catch { /* keep defaults */ }
}
function saveConfig(): void { try { if (storage) Object.assign(storage, cfg); } catch { /* ignore */ } }

const Flux = findByProps("dispatch", "subscribe");
const UserStore = findByStoreName("UserStore");
// The action module that actually (re)joins a voice channel. Names vary between Discord builds, so try a few.
const VoiceActions = findByProps("selectVoiceChannel", "disconnect")
    || findByProps("selectVoiceChannel");

let anchorChannelId: string | null = null; // the channel we consider "home"
let programmatic = false;                   // true while WE are moving the user, so we don't re-anchor
const unpatches: Array<() => void> = [];

function myId(): string | undefined {
    try { return UserStore?.getCurrentUser?.()?.id; } catch { return undefined; }
}
function rejoin(channelId: string): void {
    try {
        if (!VoiceActions?.selectVoiceChannel) return;
        programmatic = true;
        VoiceActions.selectVoiceChannel(channelId);
        setTimeout(() => { programmatic = false; }, 1500);
    } catch { programmatic = false; }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.dontcontrol", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Dont Control Me", description: "Rejoins you if you're moved or disconnected from voice", authors: [{ name: "rayan" }] },
    },
    SettingsComponent: function DCMSettings(): any {
        const [, force] = React.useState(0);
        const [ready, setReady] = React.useState(!!storage);
        React.useEffect(() => { if (!storage) loadConfig().then(() => { setReady(true); force(x => x + 1); }); else setReady(true); }, []);
        const set = (p: Partial<DCMConfig>) => { cfg = { ...cfg, ...p }; saveConfig(); force(x => x + 1); };
        if (!ready) return React.createElement(Text, null, "…");
        return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 40 } },
            React.createElement(Stack, { style: { paddingVertical: 20, paddingHorizontal: 12 }, spacing: 14 },
                React.createElement(TableRowGroup, { title: "Dont Control Me" },
                    React.createElement(TableSwitchRow, {
                        label: "Anti-move", subLabel: "لو أحد سحبك لروم ثاني يرجّعك",
                        value: cfg.antiMove, onValueChange: (v: boolean) => set({ antiMove: v }),
                    }),
                    React.createElement(TableSwitchRow, {
                        label: "Anti-disconnect", subLabel: "لو أحد فصلك من المكالمة يرجّعك",
                        value: cfg.antiDisconnect, onValueChange: (v: boolean) => set({ antiDisconnect: v }),
                    }),
                ),
                React.createElement(Text, { variant: "text-sm/medium", color: "text-muted", style: { paddingHorizontal: 12 } },
                    "ملاحظة: السكر/الدفن من مشرف (server mute/deafen) يفرضه السيرفر وما ينشال من الجوال."),
            ),
        );
    },
    start() {
        loadConfig();
        // The native panel's ⚙️ writes antiMove/antiDisconnect to 8ubah-config.json — honor it when present.
        const syncNative = () => readConfig("8ubah.dontcontrol").then((nc: any) => {
            if (nc && typeof nc === "object") {
                if (typeof nc.antiMove === "boolean") cfg.antiMove = nc.antiMove;
                if (typeof nc.antiDisconnect === "boolean") cfg.antiDisconnect = nc.antiDisconnect;
            }
        }).catch(() => {});
        syncNative();
        unpatches.push(((id: any) => () => clearInterval(id))(setInterval(syncNative, 3000)));
        if (!Flux) return;
        // Learn the channel the user manually joins/moves to (so we rejoin the right place).
        if (VoiceActions?.selectVoiceChannel) {
            unpatches.push(instead("selectVoiceChannel", VoiceActions, (args: any[], orig: any) => {
                const ret = orig.apply(VoiceActions, args);
                try { if (!programmatic && args[0]) anchorChannelId = String(args[0]); } catch { /* ignore */ }
                return ret;
            }));
        }
        // React to forced voice-state changes for me.
        unpatches.push(before("dispatch", Flux, (args: any[]) => {
            const a = args[0];
            if (!a || a.type !== "VOICE_STATE_UPDATES" || !Array.isArray(a.voiceStates)) return;
            const me = myId(); if (!me) return;
            try {
                for (const vs of a.voiceStates) {
                    if (String(vs?.userId ?? vs?.user_id) !== String(me)) continue;
                    const ch = vs?.channelId ?? vs?.channel_id ?? null;
                    if (programmatic) { anchorChannelId = ch ? String(ch) : anchorChannelId; continue; }
                    if (ch == null) {
                        // disconnected
                        if (cfg.antiDisconnect && anchorChannelId) rejoin(anchorChannelId);
                    } else if (anchorChannelId && String(ch) !== anchorChannelId) {
                        // moved somewhere I didn't choose
                        if (cfg.antiMove) rejoin(anchorChannelId);
                        else anchorChannelId = String(ch);
                    } else {
                        anchorChannelId = String(ch);
                    }
                }
            } catch { /* keep the dispatcher safe */ }
        }));
    },
    stop() {
        while (unpatches.length) { try { unpatches.pop()!(); } catch { /* ignore */ } }
        anchorChannelId = null; programmatic = false;
    },
});

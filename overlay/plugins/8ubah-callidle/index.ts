// 8ubah No Call Idle — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Discord kicks you from a DM/group call after ~3 min alone: the live capture showed the sequence
// VOICE_CHANNEL_SELECT (disconnect) → CALL_DELETE. We can't see the private timer that fires it, so we
// treat any disconnect you did NOT trigger yourself as the idle-kick and rejoin the same channel at once.
// Leaving a call yourself (tap the button) sets a short "I'm leaving" flag so we DON'T rejoin then.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { before, instead } from "@lib/api/patcher";

export const preenabled = false;

const unpatches: Array<() => void> = [];
const Flux = findByProps("dispatch", "subscribe");
const Voice = findByProps("selectVoiceChannel", "disconnect") || findByProps("selectVoiceChannel");
const VoiceStateStore = findByStoreName("VoiceStateStore");
const UserStore = findByStoreName("UserStore");

let lastChannel: string | null = null; // the voice channel we're anchored to
let userLeaving = false;               // true briefly after YOU tap leave, so we don't rejoin
let rejoining = false;                 // true while WE are rejoining, so we don't loop

function myId(): string | undefined {
    try { return UserStore?.getCurrentUser?.()?.id; } catch { return undefined; }
}
function markLeaving(): void { userLeaving = true; setTimeout(() => { userLeaving = false; }, 4000); }

export default defineCorePlugin({
    manifest: {
        id: "8ubah.callidle", version: "2.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Call Idle", description: "Rejoins you if you're kicked for being alone/idle in a call", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!Flux || !Voice?.selectVoiceChannel) return;
        // seed the anchor if we're already in a call
        try { const c = VoiceStateStore?.getCurrentClientVoiceChannelId?.(); if (c) lastChannel = String(c); } catch { /* ignore */ }

        // explicit leave: disconnect() or selectVoiceChannel(null) that WE didn't fire
        if (typeof Voice.disconnect === "function") {
            unpatches.push(instead("disconnect", Voice, (args: any[], orig: any) => {
                if (!rejoining) markLeaving();
                return orig.apply(Voice, args);
            }));
        }
        unpatches.push(instead("selectVoiceChannel", Voice, (args: any[], orig: any) => {
            try {
                if (!rejoining) {
                    if (!args[0]) markLeaving();            // selecting "no channel" = leaving
                    else lastChannel = String(args[0]);     // joining/moving = new anchor
                }
            } catch { /* ignore */ }
            return orig.apply(Voice, args);
        }));

        // watch my voice state: if I drop to no channel and I wasn't leaving, rejoin the anchor
        unpatches.push(before("dispatch", Flux, (args: any[]) => {
            const a = args[0];
            if (!a || a.type !== "VOICE_STATE_UPDATES" || !Array.isArray(a.voiceStates)) return;
            const me = myId(); if (!me) return;
            try {
                for (const vs of a.voiceStates) {
                    if (String(vs?.userId ?? vs?.user_id) !== String(me)) continue;
                    const ch = vs?.channelId ?? vs?.channel_id ?? null;
                    if (ch) { lastChannel = String(ch); rejoining = false; }
                    else if (!userLeaving && !rejoining && lastChannel) {
                        rejoining = true;
                        const target = lastChannel;
                        setTimeout(() => {
                            try { Voice.selectVoiceChannel(target); } catch { /* ignore */ }
                            setTimeout(() => { rejoining = false; }, 4000);
                        }, 700);
                    }
                }
            } catch { /* keep the dispatcher safe */ }
        }));
    },
    stop() {
        while (unpatches.length) { try { unpatches.pop()!(); } catch { /* ignore */ } }
        lastChannel = null; userLeaving = false; rejoining = false;
    },
});

// 8ubah No Call Idle — built-in plugin. Original code.
// Discord kicks you from a DM/group call after ~3 min alone (captured sequence: VOICE_CHANNEL_SELECT to
// no channel → CALL_DELETE). We do TWO things so you're never actually out:
//   1) PREVENT: drop the "disconnect to no channel" dispatch that you did NOT trigger yourself.
//   2) FALLBACK: if you still get dropped (the server can force it), rejoin the same channel at once.
// Leaving a call yourself (tapping leave) sets a short "I'm leaving" flag so neither path fights you.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { instead } from "@lib/api/patcher";

export const preenabled = false;

const unpatches: Array<() => void> = [];
const Flux = findByProps("dispatch", "subscribe");
const Voice = findByProps("selectVoiceChannel", "disconnect") || findByProps("selectVoiceChannel");
const VoiceStateStore = findByStoreName("VoiceStateStore");
const UserStore = findByStoreName("UserStore");

let lastChannel: string | null = null;
let userLeaving = false;
let rejoining = false;

function myId(): string | undefined { try { return UserStore?.getCurrentUser?.()?.id; } catch { return undefined; } }
function markLeaving(): void { userLeaving = true; setTimeout(() => { userLeaving = false; }, 5000); }

export default defineCorePlugin({
    manifest: {
        id: "8ubah.callidle", version: "3.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Call Idle", description: "Never get kicked for being alone/idle in a call", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!Flux || !Voice?.selectVoiceChannel) return;
        try { const c = VoiceStateStore?.getCurrentClientVoiceChannelId?.(); if (c) lastChannel = String(c); } catch { /* ignore */ }

        // note explicit user leaves so we don't block/rejoin them
        if (typeof Voice.disconnect === "function") {
            unpatches.push(instead("disconnect", Voice, (args: any[], orig: any) => {
                if (!rejoining) markLeaving();
                return orig.apply(Voice, args);
            }));
        }
        unpatches.push(instead("selectVoiceChannel", Voice, (args: any[], orig: any) => {
            try { if (!rejoining) { if (!args[0]) markLeaving(); else lastChannel = String(args[0]); } } catch { /* ignore */ }
            return orig.apply(Voice, args);
        }));

        // one wrapper over dispatch: prevent the idle-kick, and rejoin if we still get dropped
        unpatches.push(instead("dispatch", Flux, function (this: any, args: any[], orig: any) {
            try {
                const a = args[0];
                if (a && typeof a.type === "string") {
                    // 1) PREVENT: a "select no channel" we didn't ask for = the idle kick → drop it
                    if (a.type === "VOICE_CHANNEL_SELECT" && a.channelId == null && a.channel_id == null && !userLeaving && lastChannel) {
                        return undefined;
                    }
                    // 2) track my voice state; rejoin if I end up with no channel unexpectedly
                    if (a.type === "VOICE_STATE_UPDATES" && Array.isArray(a.voiceStates)) {
                        const me = myId();
                        if (me) {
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
                                    }, 600);
                                }
                            }
                        }
                    }
                }
            } catch { /* never break the dispatcher */ }
            return orig.apply(this, args);
        }));
    },
    stop() {
        while (unpatches.length) { try { unpatches.pop()!(); } catch { /* ignore */ } }
        lastChannel = null; userLeaving = false; rejoining = false;
    },
});

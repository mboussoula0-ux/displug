// 8ubah No Call Idle — built-in plugin. Original code.
// Discord's SERVER kicks you from a DM/group call after ~3 min ALONE (it ends empty calls); the client
// can't stop that. So we beat it a different way: we remember whether you were ALONE in your call, and if
// you get disconnected while alone we rejoin the same channel at once — the idle kick only happens when
// alone, so this effectively means you're never kicked for being idle. If you leave a call that had OTHER
// people in it, we leave you alone. (To leave a call while you're alone, just turn this switch off first.)
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { before } from "@lib/api/patcher";

export const preenabled = false;

let unpatch: (() => void) | undefined;
const Flux = findByProps("dispatch", "subscribe");
const Voice = findByProps("selectVoiceChannel", "disconnect") || findByProps("selectVoiceChannel");
const VoiceStateStore = findByStoreName("VoiceStateStore");
const UserStore = findByStoreName("UserStore");

let lastChannel: string | null = null;
let wasAlone = false;
let rejoining = false;
let lastRejoinAt = 0;

function myId(): string | undefined { try { return UserStore?.getCurrentUser?.()?.id; } catch { return undefined; } }
function aloneIn(ch: string): boolean {
    try {
        const s: any = VoiceStateStore?.getVoiceStatesForChannel?.(ch);
        const n = s ? (Array.isArray(s) ? s.length : Object.keys(s).length) : 0;
        return n <= 1; // only me (or the store hasn't got others yet)
    } catch { return false; }
}

export default defineCorePlugin({
    manifest: {
        id: "8ubah.callidle", version: "4.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Call Idle", description: "Rejoins you if you're kicked for being alone in a call", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!Flux || !Voice?.selectVoiceChannel) return;
        try { const c = VoiceStateStore?.getCurrentClientVoiceChannelId?.(); if (c) { lastChannel = String(c); wasAlone = aloneIn(lastChannel); } } catch { /* ignore */ }

        unpatch = before("dispatch", Flux, (args: any[]) => {
            const a = args[0];
            if (!a || a.type !== "VOICE_STATE_UPDATES" || !Array.isArray(a.voiceStates)) return;
            const me = myId(); if (!me) return;
            try {
                for (const vs of a.voiceStates) {
                    if (String(vs?.userId ?? vs?.user_id) !== String(me)) continue;
                    const ch = vs?.channelId ?? vs?.channel_id ?? null;
                    if (ch) { lastChannel = String(ch); rejoining = false; }
                    else if (!rejoining && lastChannel && wasAlone) {
                        // dropped while alone → this is the idle kick, so rejoin
                        const now = Date.now();
                        if (now - lastRejoinAt < 2000) continue; // debounce
                        lastRejoinAt = now; rejoining = true;
                        const target = lastChannel;
                        setTimeout(() => {
                            try { Voice.selectVoiceChannel(target); } catch { /* ignore */ }
                            setTimeout(() => { rejoining = false; }, 4000);
                        }, 500);
                    }
                }
                // remember whether I'm currently alone, for the next disconnect
                if (lastChannel) wasAlone = aloneIn(lastChannel);
            } catch { /* keep the dispatcher safe */ }
        });
    },
    stop() { unpatch?.(); unpatch = undefined; lastChannel = null; wasAlone = false; rejoining = false; },
});

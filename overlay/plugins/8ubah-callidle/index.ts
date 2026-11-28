// 8ubah No Call Idle — built-in plugin. Original code.
// Two layers so the alone/idle kick never actually disconnects you (and nothing re-rings):
//   1) Tell the IdleStore you're always active (isIdle/isAFK=false) so idle-based timers don't start.
//   2) The real kick begins with a VOICE_CHANNEL_SELECT to "no channel" and only THEN tears down RTC, so
//      while you are ALONE in a call we DROP that "leave to no channel" dispatch — the teardown never
//      happens and you stay. Switching channels (a real channel id) and leaving a call that has OTHER
//      people are untouched. To leave a call while you're alone, turn this switch off first.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { instead } from "@lib/api/patcher";

export const preenabled = false;

const unpatches: Array<() => void> = [];
const Flux = findByProps("dispatch", "subscribe");
const VoiceStateStore = findByStoreName("VoiceStateStore");
const UserStore = findByStoreName("UserStore");
const IdleStore = findByProps("getIdleSince", "isIdle") || findByProps("isIdle", "isAFK") || findByProps("getIdleSince");

let myChannel: string | null = null;
let iAmAlone = false;

function refreshAlone(): void {
    try {
        const ch = VoiceStateStore?.getCurrentClientVoiceChannelId?.();
        myChannel = ch ? String(ch) : null;
        if (myChannel) {
            const s: any = VoiceStateStore?.getVoiceStatesForChannel?.(myChannel);
            const n = s ? (Array.isArray(s) ? s.length : Object.keys(s).length) : 0;
            iAmAlone = n <= 1;
        } else { iAmAlone = false; }
    } catch { /* ignore */ }
}

export default defineCorePlugin({
    manifest: {
        id: "8ubah.callidle", version: "6.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Call Idle", description: "Never get kicked for being alone/idle in a call", authors: [{ name: "rayan" }] },
    },
    start() {
        // 1) always-active
        if (IdleStore) {
            for (const fn of ["isIdle", "isAFK"]) if (typeof IdleStore[fn] === "function") unpatches.push(instead(fn, IdleStore, () => false));
            if (typeof IdleStore.getIdleSince === "function") unpatches.push(instead("getIdleSince", IdleStore, () => null));
        }
        // 2) drop the "leave to no channel" kick while alone
        if (Flux && VoiceStateStore) {
            refreshAlone();
            unpatches.push(instead("dispatch", Flux, function (this: any, args: any[], orig: any) {
                let block = false;
                try {
                    const a = args[0];
                    if (a && a.type === "VOICE_CHANNEL_SELECT" && a.channelId == null && a.channel_id == null && myChannel && iAmAlone) {
                        block = true; // the alone-kick disconnect — stay in the call
                    }
                } catch { /* fall through */ }
                if (block) return undefined;
                const ret = orig.apply(this, args);
                try { const a = args[0]; if (a && (a.type === "VOICE_STATE_UPDATES" || a.type === "CALL_CREATE" || a.type === "CALL_DELETE")) refreshAlone(); } catch { /* ignore */ }
                return ret;
            }));
        }
    },
    stop() { while (unpatches.length) { try { unpatches.pop()!(); } catch { /* ignore */ } } myChannel = null; iAmAlone = false; },
});

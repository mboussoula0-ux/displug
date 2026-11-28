// 8ubah No Call Idle — built-in plugin. Original code.
// Discord's CallIdleManager disconnects you from a call once the IdleStore reports you've gone idle/AFK.
// Instead of reacting to the kick, we remove its CAUSE: while this is on, the IdleStore always reports you
// as active (isIdle/isAFK = false, getIdleSince = null). So the idle timer never counts down, you're never
// kicked, and nothing re-rings. Side effect: your status won't auto-switch to "idle" while it's on.
import { defineCorePlugin } from "..";
import { findByProps } from "@metro";
import { instead } from "@lib/api/patcher";

export const preenabled = false;

const unpatches: Array<() => void> = [];
// the module that tracks whether you're idle/AFK (verified on-device: isIdle, isAFK, getIdleSince)
const IdleStore = findByProps("getIdleSince", "isIdle") || findByProps("isIdle", "isAFK") || findByProps("getIdleSince");

export default defineCorePlugin({
    manifest: {
        id: "8ubah.callidle", version: "5.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Call Idle", description: "Never get kicked for being idle/alone in a call", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!IdleStore) return;
        // report "always active" so the call idle timer never fires
        for (const fn of ["isIdle", "isAFK"]) {
            if (typeof IdleStore[fn] === "function") unpatches.push(instead(fn, IdleStore, () => false));
        }
        if (typeof IdleStore.getIdleSince === "function") {
            unpatches.push(instead("getIdleSince", IdleStore, () => null));
        }
    },
    stop() { while (unpatches.length) { try { unpatches.pop()!(); } catch { /* ignore */ } } },
});

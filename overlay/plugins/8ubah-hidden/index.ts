// 8ubah Show Hidden Channels — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Lists channels you lack VIEW_CHANNEL for (opening is still blocked by the server). Scoped to that one bit.
import { defineCorePlugin } from "..";
import { findByStoreName } from "@metro";
import { instead } from "@lib/api/patcher";

export const preenabled = false;

const unpatches: Array<() => void> = [];
const PermissionStore = findByStoreName("PermissionStore");
// VIEW_CHANNEL = 1 << 10 = 1024. Compared as a STRING on purpose: Discord passes the permission as a
// BigInt, and using BigInt literals / BigInt() here risks breaking the whole bundle on engines that
// don't support them. String(1024n) === "1024" and String(1024) === "1024", so this matches either form.
const VIEW_CHANNEL = "1024";
const isView = (p: any) => { try { return String(p) === VIEW_CHANNEL; } catch { return false; } };

export default defineCorePlugin({
    manifest: {
        id: "8ubah.hidden", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Show Hidden Channels", description: "Reveal hidden channels in the list", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!PermissionStore) return;
        // Mobile checks VIEW_CHANNEL through both `can` and `canBasicChannel` (verified from the live
        // PermissionStore). Grant only that one bit; everything else keeps the real permission.
        for (const fn of ["can", "canBasicChannel"]) {
            if (typeof PermissionStore[fn] === "function") {
                unpatches.push(instead(fn, PermissionStore, (args: any[], orig: any) => {
                    try { if (isView(args[0])) return true; } catch { /* fall through */ }
                    return orig.apply(PermissionStore, args);
                }));
            }
        }
    },
    stop() { while (unpatches.length) { try { unpatches.pop()!(); } catch { /* ignore */ } } },
});

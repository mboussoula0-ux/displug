// 8ubah Relationship Notifier — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Alerts when someone removes you as a friend or blocks you.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { before } from "@lib/api/patcher";
import { logger } from "@lib/utils/logger";

export const preenabled = false;

let unpatch: (() => void) | undefined;
const Flux = findByProps("dispatch", "subscribe");
const UserStore = findByStoreName("UserStore");

function notify(msg: string) {
    try { const t = findByProps("showToast"); t?.showToast?.(msg); } catch { /* ignore */ }
    try { logger.log(msg); } catch { /* ignore */ }
}
function nameFor(id?: string): string {
    try { const u = UserStore?.getUser?.(id); return u?.username ? `@${u.username}` : (id ?? "someone"); } catch { return id ?? "someone"; }
}

export default defineCorePlugin({
    manifest: {
        id: "8ubah.relnotify", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Relationship Notifier", description: "Tells you when someone removes or blocks you", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!Flux) return;
        unpatch = before("dispatch", Flux, (args: any[]) => {
            const a = args[0]; if (!a || typeof a.type !== "string") return;
            try {
                if (a.type === "RELATIONSHIP_REMOVE" && a.relationship?.type === 1) notify(`${nameFor(a.relationship?.id)} removed you`);
                else if (a.type === "RELATIONSHIP_ADD" && a.relationship?.type === 2) notify(`${nameFor(a.relationship?.id)} blocked you`);
            } catch { /* keep the dispatcher safe */ }
        });
    },
    stop() { unpatch?.(); unpatch = undefined; },
});

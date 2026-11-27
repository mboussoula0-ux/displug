// 8ubah No Blocked — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Hides messages from users you blocked/ignored, via the Flux dispatcher.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";
import { before } from "@lib/api/patcher";

export const preenabled = false; // appears in the list; user turns it on

let unpatch: (() => void) | undefined;
const Rel = findByStoreName("RelationshipStore");
const Flux = findByProps("dispatch", "subscribe");
const hidden = (id?: string) => !!id && (Rel?.isBlocked?.(id) || Rel?.isIgnored?.(id));

export default defineCorePlugin({
    manifest: {
        id: "8ubah.noblocked", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Blocked", description: "Hide messages from blocked users", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!Flux) return;
        unpatch = before("dispatch", Flux, (args: any[]) => {
            const a = args[0]; if (!a || typeof a.type !== "string") return;
            try {
                if ((a.type === "MESSAGE_CREATE" || a.type === "MESSAGE_UPDATE") && hidden(a.message?.author?.id)) args[0] = { ...a, type: "8UBAH_DROPPED" };
                else if (a.type === "LOAD_MESSAGES_SUCCESS" && Array.isArray(a.messages)) a.messages = a.messages.filter((m: any) => !hidden(m?.author?.id));
            } catch { /* keep the dispatcher safe */ }
        });
    },
    stop() { unpatch?.(); unpatch = undefined; },
});

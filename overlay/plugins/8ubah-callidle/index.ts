// 8ubah No Call Idle — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Keeps the client reporting "active" so you are not auto-moved/disconnected for idling in voice.
import { defineCorePlugin } from "..";
import { findByProps } from "@metro";
import { before } from "@lib/api/patcher";

export const preenabled = false;

let unpatch: (() => void) | undefined;
const Flux = findByProps("dispatch", "subscribe");

export default defineCorePlugin({
    manifest: {
        id: "8ubah.callidle", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah No Call Idle", description: "Stops idle auto-disconnect in voice", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!Flux) return;
        unpatch = before("dispatch", Flux, (args: any[]) => {
            const a = args[0]; if (a && a.type === "IDLE") { try { a.idle = false; } catch { /* ignore */ } }
        });
    },
    stop() { unpatch?.(); unpatch = undefined; },
});

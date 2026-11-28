// 8ubah Status Rotator — built-in plugin for the 8ubah (Kettu) bundle. Original code.
// Rotates your custom status through a list of lines automatically, every N seconds.
// It dispatches a LOCAL custom-status activity (type 4, socketId "CustomStatus") to Flux —
// the same lightweight path as 8ubah Custom RPC — so it NEVER writes to Discord's settings API
// (no rate limits) and can run alongside a game RPC. Turning it off clears the status.
// (Alternative, heavier path would be UserSettingsProtoUtils.updateAsync("status", ...); we avoid
//  it on purpose so fast rotation can't trip settings rate limits.)
import { defineCorePlugin } from "..";
import { FluxDispatcher } from "@metro/common";
import { Stack, TableRowGroup, TableSwitchRow, TextInput, TextArea, Button, Text } from "@metro/common/components";
import { ScrollView } from "react-native";
import * as React from "react";
import { createStorageAsync } from "@lib/api/storage";
import { readConfig } from "@lib/8ubahFlags";

interface RotatorConfig {
    enabled: boolean;
    intervalSec: number;
    statuses: string;   // one status per line
    emoji: string;      // optional emoji shown with every status (unicode like 🔥, or a :name:)
    shuffle: boolean;
}

const DEFAULTS: RotatorConfig = { enabled: false, intervalSec: 30, statuses: "", emoji: "", shuffle: false };
const MIN_INTERVAL = 10;

// In-memory config (works even if disk persistence fails). Persistence is best-effort.
let cfg: RotatorConfig = { ...DEFAULTS };
let storage: any = null;
let timer: any = null;
let idx = 0;

async function loadConfig(): Promise<void> {
    try {
        storage = await createStorageAsync("8ubah/statusrotator.json", { dflt: { ...DEFAULTS } });
        cfg = { ...DEFAULTS, ...storage };
    } catch { /* keep in-memory defaults */ }
}
function saveConfig(): void {
    try { if (storage) Object.assign(storage, cfg); } catch { /* ignore */ }
}

function lines(): string[] {
    return (cfg.statuses || "").split("\n").map(s => s.trim()).filter(Boolean);
}

// Push one custom-status line (or clear it when text is empty).
function setStatus(text: string): void {
    try {
        const activity = text ? {
            id: "custom",
            name: "Custom Status",
            type: 4,
            state: text,
            ...(cfg.emoji ? { emoji: { name: cfg.emoji } } : {}),
        } : null;
        FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "CustomStatus", activity });
    } catch { /* never crash the client over presence */ }
}

function tick(): void {
    const l = lines();
    if (!l.length) { setStatus(""); return; }
    if (cfg.shuffle) {
        idx = Math.floor(Math.random() * l.length);
        setStatus(l[idx]);
    } else {
        setStatus(l[idx % l.length]);
        idx = (idx + 1) % l.length;
    }
}

function stopTimer(): void { if (timer) { clearInterval(timer); timer = null; } }

// (Re)start the rotation from the current config.
function restart(): void {
    stopTimer();
    if (!cfg.enabled || !lines().length) { setStatus(""); return; }
    idx = 0;
    tick(); // apply the first line immediately
    const ms = Math.max(MIN_INTERVAL, Number(cfg.intervalSec) || DEFAULTS.intervalSec) * 1000;
    timer = setInterval(tick, ms);
}

// read a string out of whatever the TextInput/TextArea hands onChange (string in the new design, event in legacy)
const asText = (v: any): string => (typeof v === "string" ? v : (v?.nativeEvent?.text ?? v?.target?.value ?? ""));

function RotatorSettings(): any {
    const [, force] = React.useState(0);
    const [ready, setReady] = React.useState(!!storage);
    React.useEffect(() => {
        if (!storage) loadConfig().then(() => { setReady(true); force(x => x + 1); });
        else setReady(true);
    }, []);

    const set = (patch: Partial<RotatorConfig>) => { cfg = { ...cfg, ...patch }; saveConfig(); force(x => x + 1); restart(); };
    if (!ready) return React.createElement(Text, null, "…");

    const Multiline = TextArea || TextInput;

    return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 48 } },
        React.createElement(Stack, { style: { paddingVertical: 20, paddingHorizontal: 12 }, spacing: 16 },
            React.createElement(TableRowGroup, { title: "Status Rotator" },
                React.createElement(TableSwitchRow, {
                    label: "Enabled", subLabel: "Rotate your custom status automatically",
                    value: cfg.enabled, onValueChange: (v: boolean) => set({ enabled: v }),
                }),
                React.createElement(TableSwitchRow, {
                    label: "Shuffle", subLabel: "Pick a random line each time instead of in order",
                    value: cfg.shuffle, onValueChange: (v: boolean) => set({ shuffle: v }),
                }),
            ),
            React.createElement(Multiline, {
                label: "Statuses (one per line)",
                placeholder: "Playing 8ubah\nسلام عليكم\nAFK…",
                value: cfg.statuses,
                onChange: (v: any) => set({ statuses: asText(v) }),
            }),
            React.createElement(TextInput, {
                label: "Emoji (optional)", placeholder: "🔥",
                value: cfg.emoji, onChange: (v: any) => set({ emoji: asText(v) }),
            }),
            React.createElement(TextInput, {
                label: "Interval (seconds, min 10)", placeholder: "30", keyboardType: "numeric",
                value: String(cfg.intervalSec ?? DEFAULTS.intervalSec),
                onChange: (v: any) => set({ intervalSec: Math.max(MIN_INTERVAL, parseInt(asText(v), 10) || DEFAULTS.intervalSec) }),
            }),
            React.createElement(Button, { text: "Apply now", variant: "primary", onPress: () => restart() }),
        ),
    );
}

// Pull config from the native panel's ⚙️ screen (lines "a | b | c", emoji, interval seconds).
let nativeTimer: any = null;
let lastNativeRaw = "";
async function syncFromNative(): Promise<void> {
    try {
        const nc: any = await readConfig("8ubah.statusrotator");
        const raw = JSON.stringify(nc || {});
        if (raw === lastNativeRaw) return;
        lastNativeRaw = raw;
        cfg.enabled = true; // the plugin running IS the on-state
        if (typeof nc.lines === "string") cfg.statuses = nc.lines.split("|").map((s: string) => s.trim()).filter(Boolean).join("\n");
        if (typeof nc.emoji === "string") cfg.emoji = nc.emoji;
        if (typeof nc.interval === "number") cfg.intervalSec = Math.max(MIN_INTERVAL, nc.interval);
        restart();
    } catch { /* ignore */ }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.statusrotator", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Status Rotator", description: "Rotate your custom status through a list automatically", authors: [{ name: "rayan" }] },
    },
    SettingsComponent: RotatorSettings,
    start() {
        loadConfig().then(() => { syncFromNative(); });
        nativeTimer = setInterval(syncFromNative, 3000);
    },
    stop() { if (nativeTimer) { clearInterval(nativeTimer); nativeTimer = null; } stopTimer(); setStatus(""); },
});

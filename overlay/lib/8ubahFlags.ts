// Shared feature-flag store for 8ubah. The NATIVE panel (dylib) writes
// <sandbox>/Documents/pyoncord/8ubah-features.json as { "<plugin id>": true/false }, and this JS side
// reads/writes the same file (readFile/writeFile default to the pyoncord/ prefix). It is the single
// source of truth for which 8ubah plugins are on, so the native panel and the in-app page agree.
import { fileExists, readFile, writeFile } from "@lib/api/native/fs";

const FILE = "8ubah-features.json";

// The plugins the panel/page control (also the set the controller reconciles).
export const FEATURE_IDS = [
    "8ubah.rpc",
    "8ubah.statusrotator",
    "8ubah.noblocked",
    "8ubah.callidle",
    "8ubah.relnotify",
    "8ubah.hidden",
    "8ubah.questify",
    "8ubah.dontcontrol",
    "8ubah.reviewdb",
];

export async function readFlags(): Promise<Record<string, boolean>> {
    try {
        if (!(await fileExists(FILE))) return {};
        const txt = await readFile(FILE);
        if (!txt) return {};
        const j = JSON.parse(txt);
        return (j && typeof j === "object") ? j as Record<string, boolean> : {};
    } catch {
        return {};
    }
}

export async function writeFlags(flags: Record<string, boolean>): Promise<void> {
    try { await writeFile(FILE, JSON.stringify(flags)); } catch { /* ignore */ }
}

export async function writeFlag(id: string, on: boolean): Promise<void> {
    const f = await readFlags();
    f[id] = on;
    await writeFlags(f);
}

// --- per-plugin config (8ubah-config.json) — the native panel's ⚙️ screens write this ---
const CONFIG_FILE = "8ubah-config.json";

export async function readConfig(id: string): Promise<Record<string, any>> {
    try {
        if (!(await fileExists(CONFIG_FILE))) return {};
        const txt = await readFile(CONFIG_FILE);
        if (!txt) return {};
        const j = JSON.parse(txt);
        const sub = j && j[id];
        return (sub && typeof sub === "object") ? sub : {};
    } catch {
        return {};
    }
}

export async function writeConfig(id: string, obj: Record<string, any>): Promise<void> {
    try {
        let all: any = {};
        try { if (await fileExists(CONFIG_FILE)) { const t = await readFile(CONFIG_FILE); all = t ? JSON.parse(t) : {}; } } catch { all = {}; }
        if (!all || typeof all !== "object") all = {};
        all[id] = { ...(all[id] || {}), ...obj };
        await writeFile(CONFIG_FILE, JSON.stringify(all));
    } catch { /* ignore */ }
}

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

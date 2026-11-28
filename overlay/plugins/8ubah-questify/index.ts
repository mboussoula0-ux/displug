// 8ubah Questify — built-in plugin. Original code.
// Auto-completes Discord Quests (the "orbs") WITHOUT watching the video / playing the game: it enrolls
// you in each active quest, then sends the progress heartbeats on a timer (so the required watch/play
// time elapses on its own), and claims the reward once it's complete. You just leave Discord open.
// NOTE: tasks that need a real desktop game running can't be faked from a phone — heartbeat/watch tasks
// are what this completes. Uses Discord's own quest actions (fetchCurrentQuests/enrollInQuest/
// sendHeartbeat/claimQuestReward), confirmed present on this device.
import { defineCorePlugin } from "..";
import { findByProps, findByStoreName } from "@metro";

const QuestActions: any = findByProps("fetchCurrentQuests", "claimQuestReward")
    || findByProps("sendHeartbeat", "claimQuestReward");
const QuestHolder: any = findByProps("quests", "getQuest") || findByStoreName("QuestsStore");

let timer: any = null;
const enrolled = new Set<string>();
const lastHeartbeat = new Map<string, number>();

function toast(msg: string): void {
    try { findByProps("showToast")?.showToast?.(msg); } catch { /* ignore */ }
}

function activeQuests(): any[] {
    try {
        const qmap = QuestHolder?.quests;
        if (!qmap) return [];
        const all: any[] = (typeof qmap.values === "function") ? [...qmap.values()] : Object.values(qmap);
        const now = Date.now();
        return all.filter(q => {
            try {
                const cfg = q?.config; if (!cfg) return false;
                const exp = cfg.expiresAt ? new Date(cfg.expiresAt).getTime() : 0;
                if (exp && exp < now) return false;              // expired
                const us = q.userStatus || {};
                if (us.completedAt || us.claimedAt) return false; // already done/claimed
                return true;
            } catch { return false; }
        });
    } catch { return []; }
}

async function tick(): Promise<void> {
    try { if (QuestActions?.fetchCurrentQuests) await QuestActions.fetchCurrentQuests(); } catch { /* ignore */ }
    const quests = activeQuests();
    const now = Date.now();
    for (const q of quests) {
        const id = q?.id; if (!id) continue;
        const us = q.userStatus || {};
        try {
            // 1) enroll if not yet enrolled
            if (!us.enrolledAt && !enrolled.has(id)) {
                enrolled.add(id);
                if (QuestActions?.enrollInQuest) { try { await QuestActions.enrollInQuest(id); } catch { /* ignore */ } }
                continue;
            }
            // 2) send a progress heartbeat (rate-limit ourselves to ~every 25s per quest)
            const last = lastHeartbeat.get(id) || 0;
            if (now - last > 25000 && QuestActions?.sendHeartbeat) {
                lastHeartbeat.set(id, now);
                try { await QuestActions.sendHeartbeat(id); } catch { /* ignore */ }
            }
            // 3) try to claim — succeeds only once the server marks it complete
            if (QuestActions?.claimQuestReward) {
                try { const r = await QuestActions.claimQuestReward(id); if (r) toast("8ubah: مهمة خلصت 🎉"); } catch { /* not complete yet */ }
            }
        } catch { /* keep going to the next quest */ }
    }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.questify", version: "2.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Questify", description: "Auto-completes Discord quests (orbs) without playing", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!QuestActions) { toast("8ubah: ما لقيت موديول المهام"); return; }
        tick();
        timer = setInterval(tick, 30000);
    },
    stop() { if (timer) { clearInterval(timer); timer = null; } enrolled.clear(); lastHeartbeat.clear(); },
});

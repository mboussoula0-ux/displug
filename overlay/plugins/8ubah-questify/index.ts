// 8ubah Questify — built-in plugin. Original code.
// Auto-completes Discord video quests (orbs) without watching: it enrolls you, reports the watch-progress
// up to the quest's target, and claims the reward — for EVERY active video quest at once, from anywhere
// (it fetches the quest list itself, so you don't need to open the Quests page). It tries Discord's own
// video-progress reporter first, then the REST endpoint /quests/{id}/video-progress with the common body
// shapes. Reward claims go through Discord's own action so a captcha (if any) shows on screen for you.
import { defineCorePlugin } from "..";
import { findByProps, findExports } from "@metro";
import { showToast } from "@lib/ui/toasts";

const QuestActions: any = findByProps("fetchCurrentQuests", "claimQuestReward")
    || findByProps("sendHeartbeat", "claimQuestReward");
const QuestHolder: any = findByProps("quests", "getQuest");
const RestAPI: any = findByProps("getAPIBaseURL", "post") || findByProps("post", "get", "patch", "put", "del");

let reportVideoProgress: any;
try { reportVideoProgress = findExports((m: any) => typeof m === "function" && String(m).includes("QUESTS_VIDEO_PROGRESS")); } catch { /* ignore */ }

const VIDEO_TASKS = ["WATCH_VIDEO_ON_MOBILE", "WATCH_VIDEO"];
const running = new Set<string>();
let timer: any = null;

function toast(msg: string): void { try { showToast(msg); } catch { /* ignore */ } }
function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

function allQuests(): any[] {
    try {
        const qmap = QuestHolder?.quests; if (!qmap) return [];
        return (typeof qmap.values === "function") ? [...qmap.values()] : Object.values(qmap);
    } catch { return []; }
}
function videoTask(q: any): any {
    const tasks = q?.config?.taskConfigV2?.tasks || q?.config?.taskConfig?.tasks || {};
    for (const k of VIDEO_TASKS) if (tasks[k]) return tasks[k];
    return null;
}
function isActive(q: any, now: number): boolean {
    try {
        const cfg = q?.config; if (!cfg) return false;
        if (cfg.expiresAt && new Date(cfg.expiresAt).getTime() < now) return false;
        if (q?.userStatus?.claimedAt) return false;
        return !!videoTask(q);
    } catch { return false; }
}

async function reportVideo(questId: string, progress: number): Promise<void> {
    // 1) Discord's own reporter, if we found it
    try { if (reportVideoProgress) { await reportVideoProgress(questId, progress); return; } } catch { /* try REST */ }
    // 2) REST endpoint, trying the common body shapes
    for (const body of [{ timestamp: progress }, { watched_time: progress }, { progress }]) {
        try { if (RestAPI?.post) { await RestAPI.post({ url: `/quests/${questId}/video-progress`, body }); return; } } catch { /* next shape */ }
    }
}

async function completeQuest(q: any, task: any): Promise<void> {
    const id = q.id;
    try {
        if (!q.userStatus?.enrolledAt && QuestActions?.enrollInQuest) {
            try { await QuestActions.enrollInQuest(id); } catch { /* ignore */ }
            await sleep(1200);
        }
        const target = Number(task.target) || 0; if (!target) return;
        let p = Number(q.userStatus?.progress?.[task.type]?.value) || 0;
        // push progress up to the target in a few quick steps
        while (p < target) {
            p = Math.min(target, p + Math.max(5, Math.ceil(target / 4)));
            await reportVideo(id, p);
            await sleep(1500);
        }
        await reportVideo(id, target);
        await sleep(2000);
        if (QuestActions?.claimQuestReward) {
            try { await QuestActions.claimQuestReward(id); toast("8ubah: خلصت مهمة ✅ " + (q?.config?.messages?.questName || "")); }
            catch (e: any) { if (/captcha|verif/i.test(String(e?.message || e || ""))) toast("8ubah: المهمة تحتاج تحقق — حله من الشاشة"); }
        }
    } finally { running.delete(id); }
}

async function tick(): Promise<void> {
    try { if (QuestActions?.fetchCurrentQuests) await QuestActions.fetchCurrentQuests(); } catch { /* ignore */ }
    await sleep(800);
    const now = Date.now();
    // start EVERY active video quest at the same time
    for (const q of allQuests()) {
        try {
            if (!isActive(q, now)) continue;
            const id = q?.id; if (!id || running.has(id)) continue;
            if (q.userStatus?.completedAt) { if (QuestActions?.claimQuestReward) { try { await QuestActions.claimQuestReward(id); } catch { /* ignore */ } } continue; }
            running.add(id);
            completeQuest(q, videoTask(q));
        } catch { /* next */ }
    }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.questify", version: "4.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Questify", description: "Auto-completes all video quests (orbs) at once", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!QuestActions) return;
        tick();
        timer = setInterval(tick, 15000);
    },
    stop() { if (timer) { clearInterval(timer); timer = null; } running.clear(); },
});

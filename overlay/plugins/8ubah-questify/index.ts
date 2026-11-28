// 8ubah Questify — built-in plugin. Original code, modelled on how the desktop quest auto-completer works.
// Completes WATCH_VIDEO / WATCH_VIDEO_ON_MOBILE quests (the "orbs") without you watching: it enrolls you,
// then reports the video watch-progress forward in small steps a little faster than real time until it
// hits the quest's target, and claims the reward. You just leave Discord open. It does NOT try to fake a
// running desktop game — those task types can't be done from a phone.
import { defineCorePlugin } from "..";
import { findByProps, findExports } from "@metro";
import { showToast } from "@lib/ui/toasts";

const QuestActions: any = findByProps("fetchCurrentQuests", "claimQuestReward")
    || findByProps("sendHeartbeat", "claimQuestReward");
const QuestHolder: any = findByProps("quests", "getQuest");
const RestAPI: any = findByProps("getAPIBaseURL", "post") || findByProps("post", "get", "patch", "put");

// the function the real client calls to report video progress (found by its source code)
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
async function reportVideo(questId: string, progress: number): Promise<void> {
    try { if (reportVideoProgress) { await reportVideoProgress(questId, progress); return; } } catch { /* try rest */ }
    try { if (RestAPI?.post) await RestAPI.post({ url: `/quests/${questId}/video-progress`, body: { timestamp: progress } }); } catch { /* ignore */ }
}

async function completeQuest(q: any, task: any): Promise<void> {
    const id = q.id;
    try {
        // enroll if needed
        if (!q.userStatus?.enrolledAt && QuestActions?.enrollInQuest) {
            try { await QuestActions.enrollInQuest(id); } catch { /* ignore */ }
            await sleep(1500);
        }
        const target = Number(task.target) || 0;
        if (!target) return;
        let progress = Number(q.userStatus?.progress?.[task.type]?.value) || 0;
        // report forward in ~6s steps every 5s (just above real time), until the target
        while (progress < target) {
            progress = Math.min(target, progress + 6);
            await reportVideo(id, progress);
            if (progress >= target) break;
            await sleep(5000);
        }
        await reportVideo(id, target);
        await sleep(2500);
        // Claim via Discord's own action so, if a human (captcha) check is required, Discord shows its
        // verification sheet in the middle of the screen for you to solve — then it completes.
        if (QuestActions?.claimQuestReward) {
            try {
                await QuestActions.claimQuestReward(id);
                toast("8ubah: خلصت مهمة ✅ (" + (q?.config?.messages?.questName || "quest") + ")");
            } catch (e: any) {
                const msg = String(e?.message || e || "");
                if (/captcha|verif/i.test(msg)) toast("8ubah: المهمة تحتاج تحقق — حله من الشاشة");
                /* otherwise not complete yet; the next tick retries */
            }
        }
    } finally {
        running.delete(id);
    }
}

function isActiveVideo(q: any, now: number): boolean {
    try {
        const cfg = q?.config; if (!cfg) return false;
        if (cfg.expiresAt && new Date(cfg.expiresAt).getTime() < now) return false; // expired
        if (q?.userStatus?.claimedAt) return false;                                 // already claimed
        return !!videoTask(q);
    } catch { return false; }
}

let lastCount = -1;
async function tick(): Promise<void> {
    // Pull the latest quests ourselves so it works anywhere — you don't need to open the Quests page.
    try { if (QuestActions?.fetchCurrentQuests) await QuestActions.fetchCurrentQuests(); } catch { /* ignore */ }
    await sleep(800); // let the store settle after the fetch
    const now = Date.now();
    const quests = allQuests();
    const active = quests.filter(q => isActiveVideo(q, now));
    if (active.length !== lastCount) { lastCount = active.length; toast(`8ubah Questify: ${active.length} مهمة فعّالة`); }
    // process EVERY active video quest (in parallel), not just the first
    for (const q of active) {
        const id = q?.id; if (!id || running.has(id)) continue;
        const us = q.userStatus || {};
        if (us.completedAt) { if (QuestActions?.claimQuestReward) { try { await QuestActions.claimQuestReward(id); } catch { /* ignore */ } } continue; }
        const task = videoTask(q); if (!task) continue;
        running.add(id);
        completeQuest(q, task);
    }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.questify", version: "3.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Questify", description: "Auto-completes video quests (orbs) without watching", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!QuestActions) { toast("8ubah: ما لقيت موديول المهام"); return; }
        toast("8ubah Questify: شغّال — يكمّل المهام المتاحة");
        tick();
        timer = setInterval(tick, 20000);
    },
    stop() { if (timer) { clearInterval(timer); timer = null; } running.clear(); },
});

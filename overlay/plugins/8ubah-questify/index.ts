// 8ubah Questify — built-in plugin. Original code.
// Accepts (enrolls) and auto-completes EVERY active quest at once, from anywhere (fetches the list itself
// — no need to open or leave the Quests page, and no need to watch the first second):
//  • video quests (WATCH_VIDEO / WATCH_VIDEO_ON_MOBILE) → report watch-progress up to the target, paced
//    so Discord doesn't rate-limit us, using the client's own updateVideoProgress(questId, seconds) with a
//    /quests/{id}/video-progress {timestamp} REST fallback (both confirmed on-device), then claim.
//  • other quests (play a game / activity) → enroll + heartbeat as a best effort; ones that truly need a
//    desktop game running can't be finished from a phone, but they still get accepted.
import { defineCorePlugin } from "..";
import { findByProps } from "@metro";
import { showToast } from "@lib/ui/toasts";

const QA: any = findByProps("fetchCurrentQuests", "claimQuestReward") || findByProps("sendHeartbeat", "claimQuestReward");
const QuestHolder: any = findByProps("quests", "getQuest");
const RestAPI: any = findByProps("getAPIBaseURL", "post") || findByProps("post", "get", "patch", "put", "del");

const VIDEO = ["WATCH_VIDEO_ON_MOBILE", "WATCH_VIDEO"];
const running = new Set<string>();
let timer: any = null;

function toast(m: string): void { try { showToast(m); } catch { /* ignore */ } }
function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

function allQuests(): any[] {
    try { const m = QuestHolder?.quests; if (!m) return []; return (typeof m.values === "function") ? [...m.values()] : Object.values(m); } catch { return []; }
}
function tasksOf(q: any): any { return q?.config?.taskConfigV2?.tasks || q?.config?.taskConfig?.tasks || {}; }
function videoKey(q: any): string | null { const t = tasksOf(q); for (const k of VIDEO) if (t[k]) return k; return null; }
function isActive(q: any, now: number): boolean {
    try {
        const cfg = q?.config; if (!cfg) return false;
        if (cfg.expiresAt && new Date(cfg.expiresAt).getTime() < now) return false;
        if (q?.userStatus?.claimedAt) return false;
        return Object.keys(tasksOf(q)).length > 0;
    } catch { return false; }
}

async function reportVideo(id: string, seconds: number): Promise<void> {
    try { if (QA?.updateVideoProgress) { await QA.updateVideoProgress(id, seconds); return; } } catch { /* fall back */ }
    try { if (RestAPI?.post) { await RestAPI.post({ url: `/quests/${id}/video-progress`, body: { timestamp: seconds } }); } } catch { /* ignore */ }
}

async function doQuest(q: any): Promise<void> {
    const id = q.id;
    try {
        // accept (enroll) first — covers every quest type
        if (!q.userStatus?.enrolledAt && QA?.enrollInQuest) { try { await QA.enrollInQuest(id); } catch { /* ignore */ } await sleep(1500); }

        const vkey = videoKey(q);
        if (vkey) {
            const target = Number(tasksOf(q)[vkey]?.target) || 0;
            if (target > 0) {
                let p = Number(q.userStatus?.progress?.[vkey]?.value) || 0;
                // climb to target in small paced steps (avoid the 429 rate limit seen in testing)
                while (p < target) {
                    p = Math.min(target, p + 7);
                    await reportVideo(id, p);
                    await sleep(2600 + Math.floor(Math.random() * 700));
                }
                await reportVideo(id, target);
                await sleep(1800);
            }
        } else {
            // non-video quest: best-effort progress so it at least advances where possible
            try { if (QA?.sendHeartbeat) await QA.sendHeartbeat(id); } catch { /* ignore */ }
        }

        if (QA?.claimQuestReward) {
            try { await QA.claimQuestReward(id); toast("8ubah: خلصت مهمة ✅ " + (q?.config?.messages?.questName || "")); }
            catch (e: any) { if (/captcha|verif/i.test(String(e?.message || e || ""))) toast("8ubah: مهمة تحتاج تحقق — حله من الشاشة"); }
        }
    } finally { running.delete(id); }
}

async function tick(): Promise<void> {
    try { if (QA?.fetchCurrentQuests) await QA.fetchCurrentQuests(); } catch { /* ignore */ }
    await sleep(900);
    const now = Date.now();
    // kick off EVERY active quest at the same time (each runs on its own, paced internally)
    for (const q of allQuests()) {
        try {
            if (!isActive(q, now)) continue;
            const id = q?.id; if (!id || running.has(id)) continue;
            if (q.userStatus?.completedAt) { if (QA?.claimQuestReward) { try { await QA.claimQuestReward(id); } catch { /* ignore */ } } continue; }
            running.add(id);
            doQuest(q);
            await sleep(300); // small stagger so we don't fire all enrolls in the same instant
        } catch { /* next */ }
    }
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.questify", version: "5.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Questify", description: "Accepts & auto-completes all quests at once", authors: [{ name: "rayan" }] },
    },
    start() {
        if (!QA) return;
        tick();
        timer = setInterval(tick, 15000);
    },
    stop() { if (timer) { clearInterval(timer); timer = null; } running.clear(); },
});

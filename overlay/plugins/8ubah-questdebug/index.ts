// 8ubah Quest Debug — TEMPORARY, focused. Copies ONE report to the clipboard a few seconds after launch
// (not on every event), then stops. It tells us which progress-report method actually works on this
// device and the exact error for the ones that don't, so Questify can be fixed. Removed once it works.
import { defineCorePlugin } from "..";
import { findByProps, findExports } from "@metro";
import { showToast } from "@lib/ui/toasts";

const QuestActions: any = findByProps("fetchCurrentQuests", "claimQuestReward");
const QuestHolder: any = findByProps("quests", "getQuest");
const RestAPI: any = findByProps("getAPIBaseURL", "post") || findByProps("post", "get", "patch", "put", "del");
let reportVideoProgress: any;
try { reportVideoProgress = findExports((m: any) => typeof m === "function" && String(m).includes("QUESTS_VIDEO_PROGRESS")); } catch { /* ignore */ }

let done = false;

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }
function copy(t: string) {
    try { (findByProps("setString", "getString") || findByProps("setString"))?.setString?.(t); } catch { /* ignore */ }
    try { showToast("Quest debug نُسخ — الصقه وأرسله"); } catch { /* ignore */ }
}
function fns(o: any): string { try { return o ? Object.keys(o).filter(k => { try { return typeof o[k] === "function"; } catch { return false; } }).join(",") : "null"; } catch { return "err"; } }

async function run(): Promise<void> {
    if (done) return; done = true;
    const L: string[] = ["=== 8ubah quest debug ==="];
    L.push("QuestActions: " + fns(QuestActions));
    L.push("RestAPI: " + (RestAPI ? ("found keys=" + fns(RestAPI).slice(0, 80)) : "NOT_FOUND"));
    L.push("reportVideoProgress: " + (reportVideoProgress ? "FOUND" : "NOT_FOUND"));
    try { if (QuestActions?.fetchCurrentQuests) { await QuestActions.fetchCurrentQuests(); L.push("fetchCurrentQuests: ok"); } } catch (e: any) { L.push("fetchCurrentQuests ERR: " + (e?.message || e)); }
    await sleep(1000);
    let quests: any[] = [];
    try { const m = QuestHolder?.quests; quests = m ? ((typeof m.values === "function") ? [...m.values()] : Object.values(m)) : []; } catch { /* ignore */ }
    const now = Date.now();
    const active = quests.filter((q: any) => { try { const e = q?.config?.expiresAt ? new Date(q.config.expiresAt).getTime() : 0; const t = q?.config?.taskConfigV2?.tasks || q?.config?.taskConfig?.tasks || {}; return e > now && !q?.userStatus?.claimedAt && (t.WATCH_VIDEO_ON_MOBILE || t.WATCH_VIDEO); } catch { return false; } });
    L.push("questCount: " + quests.length + "  activeVideo: " + active.length);
    L.push("activeIds: " + active.slice(0, 8).map((q: any) => `${q.id}(${q?.config?.messages?.questName || "?"}|comp:${q?.userStatus?.completedAt ? 1 : 0}|enr:${q?.userStatus?.enrolledAt ? 1 : 0})`).join(" "));
    const q0 = active[0];
    if (q0) {
        const task = (q0.config.taskConfigV2?.tasks || q0.config.taskConfig?.tasks || {});
        const tkey = task.WATCH_VIDEO_ON_MOBILE ? "WATCH_VIDEO_ON_MOBILE" : "WATCH_VIDEO";
        const target = task[tkey]?.target;
        const prog = q0.userStatus?.progress?.[tkey]?.value;
        L.push(`q0 target=${target} progress=${prog} type=${tkey}`);
        // try each report method with a small progress bump and record the outcome
        const test = Math.min(Number(target) || 10, (Number(prog) || 0) + 3);
        if (reportVideoProgress) { try { await reportVideoProgress(q0.id, test); L.push("reportVideoProgress(): OK"); } catch (e: any) { L.push("reportVideoProgress() ERR: " + (e?.message || e)); } }
        for (const body of [{ timestamp: test }, { watched_time: test }, { progress: test }]) {
            try { if (RestAPI?.post) { const r = await RestAPI.post({ url: `/quests/${q0.id}/video-progress`, body }); L.push(`REST ${JSON.stringify(body)}: OK ${r?.status ?? ""}`); } }
            catch (e: any) { L.push(`REST ${JSON.stringify(body)} ERR: ${e?.status ?? ""} ${(e?.body && JSON.stringify(e.body)) || e?.message || e}`); }
        }
    }
    copy(L.join("\n"));
}

export const preenabled = true;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.questdebug", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah Quest Debug", description: "One-shot quest diagnostic", authors: [{ name: "rayan" }] },
    },
    start() { setTimeout(() => { run().catch(() => {}); }, 6000); },
    stop() { /* nothing */ },
});

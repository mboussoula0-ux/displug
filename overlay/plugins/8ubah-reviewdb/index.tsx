// 8ubah ReviewDB — built-in plugin. Talks to the SAME ReviewDB backend the desktop Vencord plugin uses
// (manti.vendicated.dev/api/reviewdb), so reviews here are the exact same ones shown on PC.
// Reading reviews needs no login. Writing needs a one-time login (Discord OAuth → a token we store).
// A "الريفيو / Reviews" row is injected into a user's action sheet (open a user → the … menu) so you can see
// and write reviews about that person right from their profile, like Follow/Pull. A Settings page is also kept
// for looking up any user id by hand.
import { defineCorePlugin } from "..";
import { findByProps, findByName } from "@metro";
import { Stack, TableRow, TableRowGroup, TextInput, Button, Text } from "@metro/common/components";
import { ScrollView, View } from "react-native";
import * as React from "react";
import { fileExists, readFile, writeFile } from "@lib/api/native/fs";
import { showToast } from "@lib/ui/toasts";
import { before, after } from "@lib/api/patcher";

const API = "https://manti.vendicated.dev/api/reviewdb";
const CLIENT_ID = "915703782174752809";
const REDIRECT = "https://manti.vendicated.dev/api/reviewdb/auth";

interface RdbReview { id: number; comment: string; star: number; timestamp: number; sender?: { username?: string; discordID?: string; }; }

const TOKEN_FILE = "8ubah-reviewdb.json";
let token = "";
let loaded = false;
const openModalMod: any = findByProps("openModal", "closeModal") || findByProps("openModal");
const OAuth2AuthorizeModal: any = findByName("OAuth2AuthorizeModal", false) || findByProps("OAuth2AuthorizeModal")?.OAuth2AuthorizeModal;
const Linking: any = findByProps("openURL", "canOpenURL");
const LazyActionSheet: any = findByProps("openLazy", "hideActionSheet");
const ActionSheetRow: any = findByProps("ActionSheetRow")?.ActionSheetRow;

function openModal(render: (p: any) => any): void { try { openModalMod?.openModal?.(render); } catch { /* ignore */ } }
function hideSheet(): void { try { LazyActionSheet?.hideActionSheet?.(); } catch { /* ignore */ } }

async function loadToken(): Promise<void> {
    try { if (await fileExists(TOKEN_FILE)) { const t = await readFile(TOKEN_FILE); const j = t ? JSON.parse(t) : null; token = (j && j.token) || ""; } }
    catch { /* ignore */ } finally { loaded = true; }
}
function saveToken(t: string): void { token = t; try { writeFile(TOKEN_FILE, JSON.stringify({ token: t })); } catch { /* ignore */ } }

async function getReviews(userId: string): Promise<RdbReview[]> {
    try {
        const r = await fetch(`${API}/users/${userId}/reviews?limit=50`, { headers: { Accept: "application/json" } });
        if (!r.ok) return [];
        const j = await r.json();
        return Array.isArray(j?.reviews) ? j.reviews : [];
    } catch { return []; }
}
async function postReview(userId: string, comment: string): Promise<boolean> {
    try {
        const r = await fetch(`${API}/users/${userId}/reviews`, {
            method: "PUT",
            headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: token || "" },
            body: JSON.stringify({ userid: userId, comment }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) { showToast(j?.message || "ReviewDB: فشل النشر"); return false; }
        return true;
    } catch { showToast("ReviewDB: خطأ شبكة"); return false; }
}

function login(done?: () => void): void {
    try {
        if (openModalMod?.openModal && OAuth2AuthorizeModal) {
            openModal((props: any) => React.createElement(OAuth2AuthorizeModal, {
                ...props, scopes: ["identify"], responseType: "code", redirectUri: REDIRECT, permissions: 0, clientId: CLIENT_ID, cancelCompletesFlow: false,
                callback: async (response: { location: string; }) => {
                    try {
                        const url = response.location + (response.location.includes("?") ? "&" : "?") + "clientMod=vencord";
                        const res = await fetch(url, { headers: { Accept: "application/json" } });
                        const j = await res.json().catch(() => null);
                        if (res.ok && j?.token) { saveToken(j.token); showToast("ReviewDB: تم تسجيل الدخول ✅"); done?.(); }
                        else showToast(j?.message || "فشل تسجيل الدخول");
                    } catch { showToast("فشل تسجيل الدخول"); }
                },
            }));
            return;
        }
    } catch { /* fall through */ }
    try { Linking?.openURL?.(`https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT)}&response_type=code&scope=identify`); } catch { /* ignore */ }
    showToast("افتح الرابط، سجّل دخول، وانسخ التوكن من صفحة الإعدادات");
}

const asText = (v: any): string => (typeof v === "string" ? v : (v?.nativeEvent?.text ?? v?.target?.value ?? ""));

// Reviews for ONE specific user (used both in the profile modal and reusable elsewhere)
function ReviewView({ userId, username }: { userId: string; username?: string; }): any {
    const [, force] = React.useState(0);
    const [ready, setReady] = React.useState(false);
    const [reviews, setReviews] = React.useState<RdbReview[]>([]);
    const [draft, setDraft] = React.useState("");
    const refresh = React.useCallback(async () => { setReviews(await getReviews(userId)); }, [userId]);
    React.useEffect(() => { (async () => { if (!loaded) await loadToken(); await refresh(); setReady(true); })(); }, []);

    const rows: any[] = ready
        ? (reviews.length
            ? reviews.map(r => React.createElement(TableRow, { key: String(r.id), label: (r.sender?.username || "user") + ":", subLabel: r.comment }))
            : [React.createElement(TableRow, { key: "none", label: "— لا يوجد ريفيو بعد" })])
        : [React.createElement(TableRow, { key: "load", label: "جاري التحميل…" })];

    return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 48 } },
        React.createElement(Stack, { style: { paddingVertical: 18, paddingHorizontal: 12 }, spacing: 12 },
            React.createElement(Text, { variant: "heading-lg/semibold" }, "ريفيو: " + (username || userId)),
            React.createElement(TableRowGroup, { title: "الريفيوهات" }, ...rows),
            React.createElement(TableRow, { label: token ? "مسجّل دخول ✅" : "سجّل دخول (لكتابة ريفيو)", subLabel: "عبر ديسكورد", onPress: () => login(() => force(x => x + 1)) }),
            React.createElement(TextInput, { label: "اكتب ريفيو عن الشخص", placeholder: "رأيك…", value: draft, onChange: (v: any) => setDraft(asText(v)) }),
            React.createElement(Button, {
                text: "نشر الريفيو", variant: "primary",
                onPress: async () => {
                    if (!token) { showToast("سجّل دخول أول"); return; }
                    if (!draft.trim()) return;
                    const ok = await postReview(userId, draft.trim());
                    if (ok) { showToast("تم نشر الريفيو ✅"); setDraft(""); await refresh(); }
                },
            }),
        ),
    );
}

function openReviews(userId: string, username?: string): void {
    if (!openModalMod?.openModal) { showToast("ReviewDB: المودال غير متاح"); return; }
    openModal((props: any) => React.createElement(View, { style: { flex: 1, backgroundColor: "#0E1014" } },
        React.createElement(View, { style: { flexDirection: "row", justifyContent: "flex-end", padding: 10, paddingTop: 50 } },
            React.createElement(Button, { text: "إغلاق", variant: "secondary", onPress: () => { try { props?.onClose?.(); openModalMod?.closeModal?.(props?.key); } catch { /* ignore */ } } }),
        ),
        React.createElement(ReviewView, { userId, username }),
    ));
}

// --- Settings page: look up any user id by hand (kept as a fallback / manual tool) ---
function ReviewSettings(): any {
    const [, force] = React.useState(0);
    const [ready, setReady] = React.useState(loaded);
    const [uid, setUid] = React.useState("");
    const [tok, setTok] = React.useState("");
    React.useEffect(() => { if (!loaded) loadToken().then(() => { setReady(true); setTok(token); force(x => x + 1); }); else { setReady(true); setTok(token); } }, []);
    if (!ready) return React.createElement(Text, null, "…");
    return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 48 } },
        React.createElement(Stack, { style: { paddingVertical: 20, paddingHorizontal: 12 }, spacing: 14 },
            React.createElement(Text, { variant: "text-sm/medium", color: "text-muted" }, "افتح أي شخص → قائمة (…) → الريفيو. أو ابحث بالـID هنا:"),
            React.createElement(TableRow, { label: token ? "مسجّل دخول ✅" : "سجّل دخول عبر ديسكورد", onPress: () => login(() => { setTok(token); force(x => x + 1); }) }),
            React.createElement(TextInput, { label: "أو الصق التوكن يدوياً", value: tok, onChange: (v: any) => { const t = asText(v); setTok(t); saveToken(t); } }),
            React.createElement(TextInput, { label: "ID الشخص", placeholder: "123456789012345678", value: uid, onChange: (v: any) => setUid(asText(v)) }),
            React.createElement(Button, { text: "افتح ريفيوهات الشخص", variant: "primary", onPress: () => { if (uid.trim()) openReviews(uid.trim()); } }),
        ),
    );
}

// find the first array of children in a rendered tree (where action-sheet rows live) so we can append our row
function findRowArray(node: any, depth: number): any[] | null {
    if (!node || depth > 10) return null;
    if (Array.isArray(node)) { if (node.some((c: any) => c && typeof c === "object" && "type" in c)) return node; for (const c of node) { const r = findRowArray(c, depth + 1); if (r) return r; } return null; }
    const ch = node?.props?.children;
    return ch ? findRowArray(ch, depth + 1) : null;
}

const patches: Array<() => void> = [];
function installSheetPatch(): void {
    if (!LazyActionSheet) return;
    patches.push(before("openLazy", LazyActionSheet, (ctx: any[]) => {
        try {
            const comp = ctx?.[0], props = ctx?.[2];
            const user = props?.user || props?.userProfile?.user;
            const uid = user?.id || props?.userId;
            if (!uid || !comp?.then) return;
            comp.then((inst: any) => {
                try {
                    if (!inst?.default || inst.__rdbPatched) return; inst.__rdbPatched = true;
                    after("default", inst, (_a: any, res: any) => {
                        try {
                            const rows = findRowArray(res, 0);
                            if (rows && !rows.__rdb) {
                                rows.__rdb = true;
                                const row = ActionSheetRow
                                    ? React.createElement(ActionSheetRow, { key: "rdb", label: "الريفيو (ReviewDB)", onPress: () => { hideSheet(); openReviews(String(uid), user?.username); } })
                                    : React.createElement(TableRow, { key: "rdb", label: "الريفيو (ReviewDB)", onPress: () => { hideSheet(); openReviews(String(uid), user?.username); } });
                                rows.push(row);
                            }
                        } catch { /* ignore */ }
                        return res;
                    });
                } catch { /* ignore */ }
            });
        } catch { /* ignore */ }
    }));
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.reviewdb", version: "2.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah ReviewDB", description: "See & write reviews on a user's profile (same database as desktop)", authors: [{ name: "rayan" }] },
    },
    SettingsComponent: ReviewSettings,
    start() { loadToken(); installSheetPatch(); },
    stop() { while (patches.length) { try { patches.pop()!(); } catch { /* ignore */ } } },
});

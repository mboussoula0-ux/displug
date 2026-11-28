// 8ubah ReviewDB — built-in plugin. Talks to the SAME ReviewDB backend the desktop Vencord plugin uses
// (manti.vendicated.dev/api/reviewdb), so reviews you read/write here are the exact same ones shown on PC.
// Reading reviews needs no login. Writing needs a one-time login (Discord OAuth → a token we store).
// UI: a settings page — paste/enter a user id, read their reviews, and post one.
import { defineCorePlugin } from "..";
import { findByProps, findByName } from "@metro";
import { Stack, TableRow, TableRowGroup, TextInput, Button, Text } from "@metro/common/components";
import { ScrollView } from "react-native";
import * as React from "react";
import { fileExists, readFile, writeFile } from "@lib/api/native/fs";
import { showToast } from "@lib/ui/toasts";

const API = "https://manti.vendicated.dev/api/reviewdb";
const CLIENT_ID = "915703782174752809";
const REDIRECT = "https://manti.vendicated.dev/api/reviewdb/auth";

interface RdbReview { id: number; comment: string; star: number; timestamp: number; sender?: { username?: string; discordID?: string; }; }

const TOKEN_FILE = "8ubah-reviewdb.json";
let token = "";
let loaded = false;
const openModal: any = findByProps("openModal", "closeModal") || findByProps("openModal");
const OAuth2AuthorizeModal: any = findByName("OAuth2AuthorizeModal", false) || findByProps("OAuth2AuthorizeModal")?.OAuth2AuthorizeModal;
const Linking: any = findByProps("openURL", "canOpenURL");

async function loadToken(): Promise<void> {
    try {
        if (await fileExists(TOKEN_FILE)) { const t = await readFile(TOKEN_FILE); const j = t ? JSON.parse(t) : null; token = (j && j.token) || ""; }
    } catch { /* ignore */ } finally { loaded = true; }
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

// Discord OAuth → the backend hands back a token. Uses the same modal the desktop plugin uses when present,
// otherwise opens the login URL in the browser (then paste the token into the field).
function login(after?: () => void): void {
    try {
        if (openModal?.openModal && OAuth2AuthorizeModal) {
            openModal.openModal((props: any) => React.createElement(OAuth2AuthorizeModal, {
                ...props,
                scopes: ["identify"],
                responseType: "code",
                redirectUri: REDIRECT,
                permissions: 0,
                clientId: CLIENT_ID,
                cancelCompletesFlow: false,
                callback: async (response: { location: string; }) => {
                    try {
                        const url = response.location + (response.location.includes("?") ? "&" : "?") + "clientMod=vencord";
                        const res = await fetch(url, { headers: { Accept: "application/json" } });
                        const j = await res.json().catch(() => null);
                        if (res.ok && j?.token) { saveToken(j.token); showToast("ReviewDB: تم تسجيل الدخول ✅"); after?.(); }
                        else showToast(j?.message || "فشل تسجيل الدخول");
                    } catch { showToast("فشل تسجيل الدخول"); }
                },
            }));
            return;
        }
    } catch { /* fall through to browser */ }
    // fallback: open the login page in the browser; the user copies the token and pastes it
    try { Linking?.openURL?.(`https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT)}&response_type=code&scope=identify`); } catch { /* ignore */ }
    showToast("افتح الرابط، سجّل دخول، وانسخ التوكن للخانة");
}

function ReviewSettings(): any {
    const [, force] = React.useState(0);
    const [ready, setReady] = React.useState(loaded);
    const [uid, setUid] = React.useState("");
    const [reviews, setReviews] = React.useState<RdbReview[]>([]);
    const [draft, setDraft] = React.useState("");
    const [tok, setTok] = React.useState("");
    React.useEffect(() => { if (!loaded) loadToken().then(() => { setReady(true); setTok(token); force(x => x + 1); }); else { setReady(true); setTok(token); } }, []);

    const asText = (v: any): string => (typeof v === "string" ? v : (v?.nativeEvent?.text ?? v?.target?.value ?? ""));
    const load = async (id: string) => { if (!id) return; setReviews(await getReviews(id.trim())); };

    if (!ready) return React.createElement(Text, null, "…");

    const rows: any[] = reviews.length
        ? reviews.map(r => React.createElement(TableRow, { key: String(r.id), label: (r.sender?.username || "user") + ":", subLabel: r.comment }))
        : [React.createElement(TableRow, { key: "none", label: "— لا ريفيوهات / اكتب ID واضغط عرض" })];

    return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 48 } },
        React.createElement(Stack, { style: { paddingVertical: 20, paddingHorizontal: 12 }, spacing: 14 },
            React.createElement(TableRowGroup, { title: "تسجيل الدخول (لكتابة ريفيو)" },
                React.createElement(TableRow, {
                    label: token ? "مسجّل دخول ✅" : "غير مسجّل",
                    subLabel: "اضغط للدخول عبر ديسكورد",
                    onPress: () => login(() => { setTok(token); force(x => x + 1); }),
                }),
            ),
            React.createElement(TextInput, { label: "أو الصق التوكن يدوياً", value: tok, onChange: (v: any) => { const t = asText(v); setTok(t); saveToken(t); } }),
            React.createElement(TextInput, { label: "ID الشخص (Discord User ID)", placeholder: "123456789012345678", value: uid, onChange: (v: any) => setUid(asText(v)) }),
            React.createElement(Button, { text: "عرض الريفيوهات", variant: "primary", onPress: () => load(uid) }),
            React.createElement(TableRowGroup, { title: "الريفيوهات" }, ...rows),
            React.createElement(TextInput, { label: "اكتب ريفيو", placeholder: "رأيك عن الشخص…", value: draft, onChange: (v: any) => setDraft(asText(v)) }),
            React.createElement(Button, {
                text: "نشر الريفيو", variant: "primary",
                onPress: async () => {
                    if (!uid.trim()) { showToast("حط ID الشخص أول"); return; }
                    if (!token) { showToast("سجّل دخول أول"); return; }
                    if (!draft.trim()) return;
                    const ok = await postReview(uid.trim(), draft.trim());
                    if (ok) { showToast("تم نشر الريفيو ✅"); setDraft(""); load(uid); }
                },
            }),
        ),
    );
}

export const preenabled = false;

export default defineCorePlugin({
    manifest: {
        id: "8ubah.reviewdb", version: "1.0.0", type: "plugin", spec: 3, main: "",
        display: { name: "8ubah ReviewDB", description: "Read & write user reviews (same database as desktop)", authors: [{ name: "rayan" }] },
    },
    SettingsComponent: ReviewSettings,
    start() { loadToken(); },
    stop() { /* nothing */ },
});

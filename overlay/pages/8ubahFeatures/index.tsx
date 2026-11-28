// 8ubah Features — custom settings page that lists the 8ubah plugins with on/off switches.
// Original code. Each switch writes to the persisted plugin store (plugins/settings.json) and starts/
// stops the plugin, so a choice sticks across reloads. Core plugins are fully supported by the
// enablePlugin/disablePlugin/startPlugin/stopPlugin helpers. Plugins with their own settings (RPC,
// Status Rotator) get an extra row that opens their config page.
import { enablePlugin, disablePlugin, isPluginEnabled, pluginSettings, corePluginInstances } from "@lib/addons/plugins";
import { writeFlag } from "@lib/8ubahFlags";
import { useProxy } from "@core/vendetta/storage";
import { NavigationNative } from "@metro/common";
import { Stack, TableRow, TableRowGroup, TableSwitchRow, Text } from "@metro/common/components";
import { ScrollView } from "react-native";
import * as React from "react";

interface Feature { id: string; name: string; desc: string; config?: boolean; }

const FEATURES: Feature[] = [
    { id: "8ubah.rpc", name: "Custom RPC", desc: "حالة لعب/نشاط مخصّصة على حسابك", config: true },
    { id: "8ubah.statusrotator", name: "Status Rotator", desc: "تدوير حالتك المخصّصة تلقائياً", config: true },
    { id: "8ubah.noblocked", name: "No Blocked", desc: "إظهار رسائل المحظورين" },
    { id: "8ubah.callidle", name: "No Call Idle", desc: "ما يطردك من المكالمة بسبب الخمول" },
    { id: "8ubah.relnotify", name: "Relationship Notifier", desc: "تنبيه عند حذفك/طردك من سيرفر أو قروب" },
    { id: "8ubah.hidden", name: "Show Hidden Channels", desc: "إظهار القنوات المخفية" },
    { id: "8ubah.questify", name: "Complete Quests", desc: "إكمال مهام ديسكورد تلقائياً" },
    { id: "8ubah.dontcontrol", name: "Dont Control Me", desc: "يرجّعك لو أحد سحبك أو فصلك من المكالمة", config: true },
    { id: "8ubah.reviewdb", name: "ReviewDB", desc: "اقرأ واكتب ريفيو عن أي شخص — نفس قاعدة بيانات البيسي", config: true },
];

async function setEnabled(id: string, on: boolean): Promise<void> {
    try {
        if (on) { if (!isPluginEnabled(id)) await enablePlugin(id, true); }
        else { if (isPluginEnabled(id)) disablePlugin(id); }
    } catch { /* a plugin that fails to start just stays off; never crash the page */ }
    // Mirror the choice to the shared flag file so the native dylib panel shows the same state.
    try { await writeFlag(id, on); } catch { /* ignore */ }
}

export default function Features() {
    useProxy(pluginSettings);
    const navigation = NavigationNative.useNavigation();
    const [, force] = React.useState(0);
    const rerender = () => force(x => x + 1);

    const openConfig = (f: Feature) => {
        try {
            const inst: any = corePluginInstances.get(f.id);
            const Comp = inst && inst.SettingsComponent;
            if (!Comp) return;
            navigation.push("PUPU_CUSTOM_PAGE", { title: f.name, render: () => React.createElement(Comp) });
        } catch { /* ignore */ }
    };

    const rows: any[] = [];
    for (const f of FEATURES) {
        rows.push(React.createElement(TableSwitchRow, {
            key: f.id,
            label: f.name,
            subLabel: f.desc,
            value: isPluginEnabled(f.id),
            onValueChange: async (v: boolean) => { await setEnabled(f.id, v); rerender(); },
        }));
        if (f.config) {
            rows.push(React.createElement(TableRow, {
                key: f.id + ".cfg",
                label: "إعدادات " + f.name,
                arrow: true,
                onPress: () => openConfig(f),
            }));
        }
    }

    return React.createElement(ScrollView, { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 40 } },
        React.createElement(Stack, { style: { paddingVertical: 20, paddingHorizontal: 12 }, spacing: 12 },
            React.createElement(TableRowGroup, { title: "الإضافات" }, ...rows),
            React.createElement(Text, {
                variant: "text-sm/medium",
                color: "text-muted",
                style: { paddingHorizontal: 12 },
            }, "شغّل اللي تبي — اختيارك يثبت ويرجع مفعّل تلقائياً بعد إعادة التشغيل."),
        ),
    );
}

package com.xuzika.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

/**
 * 国产 ROM 后台限制的一键直达（2027-01-01）。
 *
 * 电池优化 / 精确闹钟 / 自启动三项之外，各家还有自己的「自启动管理、后台弹窗、
 * 省电策略 / 电池优化白名单」。这里按 Build.MANUFACTURER 猜组件名并挨个试，
 * 打不开就退到应用详情页，绝不崩。
 */
public final class XzOemGuide {

    private XzOemGuide() {}

    static String info(Context ctx) {
        try {
            JSONObject o = new JSONObject();
            String brand = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
            String model = Build.MODEL == null ? "" : Build.MODEL;
            o.put("brand", brand);
            o.put("model", model);
            return o.toString();
        } catch (Throwable e) { return "{}"; }
    }

    private static String mfr() {
        String m = "" + Build.MANUFACTURER + " " + Build.BRAND;
        return m.toLowerCase();
    }

    static boolean open(Context ctx, String key) {
        String k = key == null ? "" : key;
        String m = mfr();
        java.util.List<Intent> list = new java.util.ArrayList<>();
        if (m.contains("xiaomi") || m.contains("redmi") || m.contains("poco")) {
            if ("autostart".equals(k)) {
                addC(list, "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity");
            } else if ("background".equals(k)) {
                addC(list, "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity");
                addC(list, "com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity");
            } else {
                addC(list, "com.miui.securitycenter", "com.miui.permcenter.powerkeeper.PowerKeeperActivity");
                addC(list, "com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity");
            }
        } else if (m.contains("huawei") || m.contains("honor")) {
            if (m.contains("honor")) {
                if ("autostart".equals(k)) addC(list, "com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity");
                else if ("background".equals(k)) addC(list, "com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity");
                else addC(list, "com.hihonor.systemmanager", "com.hihonor.systemmanager.power.ui.HwPowerManagerActivity");
            }
            if ("autostart".equals(k)) {
                addC(list, "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity");
                addC(list, "com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity");
            } else if ("background".equals(k)) {
                addC(list, "com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity");
            } else {
                addC(list, "com.huawei.systemmanager", "com.huawei.systemmanager.power.ui.HwPowerManagerActivity");
            }
        } else if (m.contains("oppo") || m.contains("realme") || m.contains("oneplus")) {
            if ("autostart".equals(k)) {
                addC(list, "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity");
                addC(list, "com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity");
            } else if ("background".equals(k)) {
                addC(list, "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity");
                addC(list, "com.oplus.battery", "com.oplus.battery.opluspower.OplusPowerManagerActivity");
            } else {
                addC(list, "com.oplus.battery", "com.oplus.battery.opluspower.OplusPowerManagerActivity");
                addC(list, "com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity");
            }
        } else if (m.contains("vivo") || m.contains("iqoo")) {
            if ("autostart".equals(k)) {
                addC(list, "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity");
                addC(list, "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgUpgradeSettings");
            } else if ("background".equals(k)) {
                addC(list, "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgUpgradeSettings");
            } else {
                addC(list, "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager");
                addC(list, "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity");
            }
        } else if (m.contains("samsung")) {
            addC(list, "com.samsung.android.lool", "com.samsung.android.lool.activity.BatteryActivity");
            addC(list, "com.samsung.android.lool", "com.samsung.android.settings.battery.BatteryActivity");
        } else if (m.contains("meizu")) {
            addC(list, "com.meizu.safe", "com.meizu.safe.security.SuperUserActivity");
        }
        /* 没命中的机型统一退到应用详情页 */
        for (Intent i : list) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
                return true;
            } catch (Throwable ignored) {}
        }
        try {
            Intent it = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + ctx.getPackageName()));
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(it);
            return true;
        } catch (Throwable ignored) {}
        return false;
    }

    private static void addC(java.util.List<Intent> out, String pkg, String cls) {
        try { out.add(new Intent().setComponent(new ComponentName(pkg, cls))); } catch (Throwable ignored) {}
    }
}

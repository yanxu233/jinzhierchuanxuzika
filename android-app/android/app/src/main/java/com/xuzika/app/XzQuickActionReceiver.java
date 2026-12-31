package com.xuzika.app;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;
import android.widget.Toast;

import androidx.core.app.RemoteInput;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 通知栏那几枚按钮的落点。
 *
 * 用 BroadcastReceiver 而不是 Activity，是为了「回一句」真的不进 app：
 * 文本从 RemoteInput 取出来 → 交给 XzBridge 在后台跑网页那套发送逻辑。
 * WebView 活着时这一步是瞬时的；进程被杀时 XzBridge 会落一份很小的待办，
 * 下次打开序字卡第一拍补发（不丢话）。
 *
 * 四个动作：
 *   reply   回一句（RemoteInput 文本）
 *   poke    拍一拍（动作从字卡库抽，网页侧决定）
 *   snooze  晚点回（30 分钟后原样再弹一次）
 *   clear   全部已读（摘要卡；把这一位挂着的通知一起收走）
 *   alarm   闹钟到点，重发「晚点回」那一条
 */
public class XzQuickActionReceiver extends BroadcastReceiver {

    private static final String TAG = "XzQuickAction";
    private static final String ACTION_WAKE = "com.xuzika.app.WAKE";
    /* 2026-12-04：两条内部闹钟——心跳（不管有没有事件都每 15 分钟醒一次）与
       「进程被收走后补一枪」。只在 app 内部由 PendingIntent 触发，不接外部广播。 */
    private static final String ACTION_TICK = "com.xuzika.app.TICK";
    private static final String ACTION_REVIVE = "com.xuzika.app.REVIVE";
    /* 2026-12-20 健康提醒：网页预排未来 48 小时的提醒，原生到点弹系统通知（网页不在时）。 */
    private static final String ACTION_REMIND = "com.xuzika.app.REMIND";
    private static final String WAKE_PREFS = "xzk_wake";
    private static final String WAKE_PAYLOAD = "payload";
    /* 最近心跳账（2026-12-30）：把每次心跳的真实时刻串成逗号串（最多留 120 拍≈30 小时），
       设置页算「近 24 小时心跳 N 次 / 最长间隔 M 分钟」一眼看出 ROM 有没有压闹钟。 */
    private static final String KEY_TICKS = "tickHistory";
    private static final int TICK_KEEP = 120;
    private static final String REMIND_PREFS = "xzk_remind";
    private static final String REMIND_PLAN = "plan";
    private static final String EXTRA_KIND = "xzk_kind";
    private static final int WAKE_CODE = 730001;
    private static final int TICK_CODE = 730002;
    private static final int REVIVE_CODE = 730003;
    private static final int REMIND_CODE = 730004;
    /** 心跳间隔：Doze 下 setExactAndAllowWhileIdle 每 9 分钟才放行一次，15 分钟留余量。 */
    static final long HEARTBEAT_MS = 15 * 60 * 1000L;
    /** 被任务列表划掉 / 服务被收掉之后，隔多久补一枪（太快会和 ROM 的收尾撞车）。 */
    private static final long REVIVE_DELAY_MS = 3000L;

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) { reschedule(ctx); rescheduleReminds(ctx); keepAliveProbe(ctx); ensureHeartbeat(ctx); return; }
        /* 2026-12-04：装新包（MY_PACKAGE_REPLACED）与改时间/时区都会让原来排的
           RTC 闹钟失效；系统还会把刚更新的应用置成 stopped，直到用户手动打开。
           这三条不接，更新一次就「后台静默失联」——正是频繁出包时最容易踩的坑。 */
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            XzLog.trace("系统事件重建闹钟 " + action);
            reschedule(ctx);
            rescheduleReminds(ctx);
            keepAliveProbe(ctx);
            ensureHeartbeat(ctx);
            return;
        }
        if (ACTION_WAKE.equals(action)) { fireWake(ctx, intent); return; }
        if (ACTION_TICK.equals(action)) { fireTick(ctx); return; }
        if (ACTION_REVIVE.equals(action)) { fireRevive(ctx); return; }
        if (ACTION_REMIND.equals(action)) { fireRemind(ctx); return; }
        String op = intent.getStringExtra(XzNotifier.EXTRA_OP);
        String cid = intent.getStringExtra(XzNotifier.EXTRA_CID);
        int nid = intent.getIntExtra(XzNotifier.EXTRA_NID, 0);
        if (op == null) op = "";

        try {
            switch (op) {
                case XzNotifier.OP_REPLY: {
                    String text = readReply(intent);
                    if (text.isEmpty()) {
                        /* 一个字都没写：不发送、也不清掉通知，让人再按一次。 */
                        Toast.makeText(ctx, "还没写要回的话", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    boolean sent = XzBridge.sendOp(ctx, cid, XzBridge.OP_REPLY, text, nid);
                    /* 只有网页 quickAck(true) 后才撤组；没就绪就保留通知与文本待办。 */
                    if (!sent) Toast.makeText(ctx, "已记下，打开序字卡就发", Toast.LENGTH_SHORT).show();
                    return;
                }
                case XzNotifier.OP_POKE: {
                    boolean sent = XzBridge.sendOp(ctx, cid, XzBridge.OP_POKE, "", nid);
                    if (!sent) Toast.makeText(ctx, "已记下，打开序字卡就拍", Toast.LENGTH_SHORT).show();
                    return;
                }
                case XzNotifier.OP_FLOAT: {
                    boolean opened = false;
                    try { opened = XzChatFloat.showFromNotification(ctx, cid); } catch (Throwable ignored) {}
                    if (opened) {
                        try {
                            android.app.NotificationManager nm = (android.app.NotificationManager)
                                ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                            if (nm != null && nid > 0) nm.cancel(nid);
                        } catch (Throwable ignored) {}
                    } else {
                        /* 没悬浮窗权限 / 小窗没起来：退回落主界面聊天，不静默。 */
                        try {
                            Intent open = new Intent(ctx, MainActivity.class);
                            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                            if (cid != null && !cid.isEmpty()) open.putExtra(XzNotifier.EXTRA_CID, cid);
                            ctx.startActivity(open);
                        } catch (Throwable ignored) {}
                    }
                    if (!opened) {
                        try {
                            android.app.NotificationManager nm2 = (android.app.NotificationManager)
                                ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                            if (nm2 != null && nid > 0) nm2.cancel(nid);
                        } catch (Throwable ignored) {}
                    }
                    return;
                }
                case XzNotifier.OP_CALL_ANSWER:
                case XzNotifier.OP_CALL_REJECT: {
                    String callAct = XzNotifier.OP_CALL_ANSWER.equals(op) ? "answer" : "reject";
                    boolean sent = XzBridge.callAction(ctx, cid, callAct);
                    XzNotifier.cancelCall(ctx, cid);
                    if (!sent) {
                        Intent open = new Intent(ctx, MainActivity.class);
                        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                        open.putExtra(XzNotifier.EXTRA_CID, cid);
                        open.putExtra(XzFloatView.EXTRA_ACTION, callAct);
                        ctx.startActivity(open);
                    }
                    return;
                }
                case XzNotifier.OP_SNOOZE: {
                    XzNotifier.snooze(ctx, cid);
                    XzNotifier.cancelGroup(ctx, cid);
                    Toast.makeText(ctx, "半小时后再提醒你", Toast.LENGTH_SHORT).show();
                    return;
                }
                case XzNotifier.OP_CLEAR: {
                    XzNotifier.cancelGroup(ctx, cid);
                    return;
                }
                case XzNotifier.OP_ALARM: {
                    XzNotifier.reshow(ctx, cid);
                    return;
                }
                default:
                    Log.w(TAG, "unknown op: " + op);
            }
        } catch (Exception e) {
            Log.w(TAG, "onReceive: " + e.getMessage());
        }
    }

    private static String readReply(Intent intent) {
        try {
            android.os.Bundle results = RemoteInput.getResultsFromIntent(intent);
            if (results == null) return "";
            CharSequence cs = results.getCharSequence(XzNotifier.KEY_REPLY);
            return cs == null ? "" : cs.toString().trim();
        } catch (Exception e) {
            return "";
        }
    }

    /* ---------------- 系统闹钟：后台可靠性 ---------------- */

    static void scheduleWake(Context ctx, String json) {
        try {
            JSONObject o = new JSONObject(json);
            long at = o.optLong("at", 0L);
            if (at <= 0) { cancelWake(ctx); return; }
            wakePrefs(ctx).edit().putString(WAKE_PAYLOAD, o.toString()).apply();
            arm(ctx, Math.max(at, System.currentTimeMillis() + 1000));
        } catch (Exception e) { Log.w(TAG, "scheduleWake: " + e.getMessage()); }
    }

    static void cancelWake(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(wakePi(ctx));
        } catch (Exception ignored) {}
        wakePrefs(ctx).edit().remove(WAKE_PAYLOAD).apply();
    }

    private static void reschedule(Context ctx) {
        try {
            String s = wakePrefs(ctx).getString(WAKE_PAYLOAD, "");
            if (s == null || s.isEmpty()) return;
            JSONObject o = new JSONObject(s);
            long at = o.optLong("at", 0L);
            if (at > 0) arm(ctx, Math.max(at, System.currentTimeMillis() + 1000));
        } catch (Exception ignored) {}
    }

    private static void arm(Context ctx, long at) {
        try {
            String s = wakePrefs(ctx).getString(WAKE_PAYLOAD, "");
            JSONObject o = new JSONObject(s);
            Intent i = new Intent(ctx, XzQuickActionReceiver.class);
            i.setAction(ACTION_WAKE);
            i.putExtra(EXTRA_KIND, o.optString("kind", "reply"));
            i.putExtra(XzNotifier.EXTRA_CID, o.optString("cid", ""));
            /* ⚠ 必须用这枚带 kind/cid 的 Intent 去建 PendingIntent。
               以前这里调的是 wakePi(ctx)——它内部另建一枚**没有 extras** 的 Intent，
               于是闹钟到点时 fireWake 读到的 kind 是 null、cid 是空串：主动开口被当成
               「回话」、来电/来信也全走 reply 分支且不知道是哪一位。
               cancel 不受影响：PendingIntent 的身份只看 component+action+requestCode，不看 extras。 */
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = PendingIntent.getBroadcast(ctx, WAKE_CODE, i, wakeFlags());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException e) {
            try {
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                if (am == null) return;
                String s = wakePrefs(ctx).getString(WAKE_PAYLOAD, "");
                JSONObject o = new JSONObject(s);
                Intent i = new Intent(ctx, XzQuickActionReceiver.class);
                i.setAction(ACTION_WAKE);
                i.putExtra(EXTRA_KIND, o.optString("kind", "reply"));
                i.putExtra(XzNotifier.EXTRA_CID, o.optString("cid", ""));
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at,
                    PendingIntent.getBroadcast(ctx, WAKE_CODE, i, wakeFlags()));
            } catch (Exception ignored) {}
        } catch (Exception e) { Log.w(TAG, "arm: " + e.getMessage()); }
    }

    /** 闹钟 PendingIntent 的 flags：31+ 显式 IMMUTABLE（我们不收 fill-in）。 */
    private static int wakeFlags() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return flags;
    }

    private static void fireWake(Context ctx, Intent intent) {
        String kind = intent.getStringExtra(EXTRA_KIND);
        String cid = intent.getStringExtra(XzNotifier.EXTRA_CID);
        /* 后台保活的唯一物证（2026-12-01）：闹钟有没有响、进程里有没有 WebView，
           全靠这行落进「下载/序字卡-启动-*.txt」——用户报「后台收不到消息」时，
           没有这行＝闹钟根本没响（ROM 压的）或进程没被拉起；有这行且「交给网页」
           ＝保活链是好的，问题在网页侧。 */
        XzLog.trace("wake.fired kind=" + kind + " cid=" + cid + " webIn=" + XzBridge.hasWeb());
        String title = "TA 有话想说了", body = "点开接上这一轮";
        try {
            String s = wakePrefs(ctx).getString(WAKE_PAYLOAD, "");
            if (!s.isEmpty()) {
                JSONObject o = new JSONObject(s);
                title = o.optString("title", title);
                body = o.optString("body", body);
            }
        } catch (Exception ignored) {}
        boolean viaWeb = XzBridge.wake(ctx, kind == null ? "reply" : kind, cid);
        if (!viaWeb) {
            XzLog.trace("wake 落占位通知（进程里没有网页，消息生成不出来）");
            XzNotifier.showWake(ctx, cid == null ? "" : cid, title, body);
        }
        keepAliveProbe(ctx);
        ensureHeartbeat(ctx);
        wakePrefs(ctx).edit().remove(WAKE_PAYLOAD).apply();
    }

    /* ---------------- 心跳与自愈（2026-12-04） ----------------
       事件闹钟只看前后十分钟：下一件事在半小时后，等于这期间「没有钟」，进程一被
       回收就断联到用户自己点开。心跳不管有没有事件都每 15 分钟醒一次——拿一小段
       WakeLock 让网页跑一拍（生成到期的话、重排下一件事），再把下一拍排上。
       这是 QQ/微信那类「一直在」的底座；仍然不搞双进程互拉、不搞自启动黑科技。 */
    static void ensureHeartbeat(Context ctx) {
        try {
            if (!XzKeepAliveService.isWanted(ctx)) return;
            armAt(ctx, ACTION_TICK, TICK_CODE, System.currentTimeMillis() + HEARTBEAT_MS);
        } catch (Exception ignored) {}
    }

    /** 用户关掉保活时把两条内部闹钟一起撤掉，别留着空转。 */
    static void cancelHeartbeat(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            am.cancel(PendingIntent.getBroadcast(ctx, TICK_CODE,
                new Intent(ctx, XzQuickActionReceiver.class).setAction(ACTION_TICK), wakeFlags()));
            am.cancel(PendingIntent.getBroadcast(ctx, REVIVE_CODE,
                new Intent(ctx, XzQuickActionReceiver.class).setAction(ACTION_REVIVE), wakeFlags()));
        } catch (Exception ignored) {}
    }

    private static void fireTick(Context ctx) {
        XzLog.trace("tick.fired webIn=" + XzBridge.hasWeb() + " keep=" + XzKeepAliveService.running);
        /* 落一格「上次心跳」给设置页/诊断看（2026-12-04）：用户报「后台收不到」时，
           这一格停在几十分钟前就说明闹钟被 ROM 压了，不用再猜。 */
        final long tickAt = System.currentTimeMillis();
        try { wakePrefs(ctx).edit().putLong("lastTick", tickAt).apply(); } catch (Throwable ignored) {}
        addTick(ctx, tickAt);
        /* 屏幕灭着时 CPU 会睡：网页那一拍（读档、掷签、落通知）必须有一段短锁，
           否则 evaluateJavascript 还没回来 CPU 就歇了。15 秒后主动放，超时也自释放。 */
        android.os.PowerManager.WakeLock wl = null;
        try {
            android.os.PowerManager pm = (android.os.PowerManager)
                ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wl = pm.newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "xuzika:heartbeat");
                wl.acquire(20000);
            }
        } catch (Throwable ignored) {}
        try { XzBridge.wake(ctx, "tick", ""); } catch (Throwable ignored) {}
        keepAliveProbe(ctx);
        ensureHeartbeat(ctx);
        releaseSoon(wl);
    }

    /** 设置页「打一拍」：当场走一遍心跳的同一条路（不是另造一套），便于真机验证。 */
    static void tickNow(Context ctx) {
        XzLog.trace("tick.manual");
        fireTick(ctx);
    }

    /** 上次心跳的时刻（0＝从没跳过）。设置页与信息诊断读。 */
    static long lastTick(Context ctx) {
        try { return wakePrefs(ctx).getLong("lastTick", 0L); } catch (Throwable e) { return 0L; }
    }

    /** 上次自愈的时刻（0＝从没补过）。 */
    static long lastRevive(Context ctx) {
        try { return wakePrefs(ctx).getLong("lastRevive", 0L); } catch (Throwable e) { return 0L; }
    }

    /** 追加一拍心跳时刻（保留最近 TICK_KEEP 个，逗号分隔）。 */
    private static void addTick(Context ctx, long now) {
        try {
            String old = wakePrefs(ctx).getString(KEY_TICKS, "");
            StringBuilder sb = new StringBuilder();
            int kept = 0;
            if (old != null && !old.isEmpty()) {
                String[] parts = old.split(",");
                for (String p : parts) {
                    if (p == null || p.trim().isEmpty()) continue;
                    if (kept >= TICK_KEEP - 1) continue;
                    sb.append(p.trim()).append(',');
                    kept++;
                }
            }
            sb.append(now);
            wakePrefs(ctx).edit().putString(KEY_TICKS, sb.toString()).apply();
        } catch (Throwable ignored) {}
    }

    /** 最近心跳时刻串（逗号分隔 ms；空串＝还没记录）。设置页与信息诊断读。 */
    static String tickHistory(Context ctx) {
        try {
            String s = wakePrefs(ctx).getString(KEY_TICKS, "");
            return s == null ? "" : s;
        } catch (Throwable e) { return ""; }
    }

    private static void releaseSoon(final android.os.PowerManager.WakeLock wl) {
        if (wl == null) return;
        try {
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                try { if (wl.isHeld()) wl.release(); } catch (Throwable ignored) {}
            }, 15000);
        } catch (Throwable ignored) {}
    }

    /** 任务列表划掉 / 服务被收掉：3 秒后补一枪探活。能起前台服务的条件与心跳一致
        （Android 12+ 要悬浮窗这条豁免）；起不来也不强拉，wanted 留着，回前台再接手。 */
    static void armRevive(Context ctx, String why) {
        try {
            if (!XzKeepAliveService.isWanted(ctx)) return;
            XzLog.trace("revive.armed (" + why + ")");
            armAt(ctx, ACTION_REVIVE, REVIVE_CODE, System.currentTimeMillis() + REVIVE_DELAY_MS);
        } catch (Exception ignored) {}
    }

    private static void fireRevive(Context ctx) {
        XzLog.trace("revive.fired webIn=" + XzBridge.hasWeb() + " keep=" + XzKeepAliveService.running);
        try { wakePrefs(ctx).edit().putLong("lastRevive", System.currentTimeMillis()).apply(); } catch (Throwable ignored) {}
        keepAliveProbe(ctx);
        ensureHeartbeat(ctx);
    }

    /** 两种内部闹钟共用的排法：能精确就精确，没授权就退 allowWhileIdle。 */
    private static void armAt(Context ctx, String action, int code, long at) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(ctx, XzQuickActionReceiver.class);
            i.setAction(action);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, code, i, wakeFlags());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Exception e) { Log.w(TAG, "armAt: " + e.getMessage()); }
    }

    /* 闹钟/开机都发生在后台，正常不能起前台服务；只有用户已授予悬浮窗权限
       （Android 12+ 后台起 FGS 的豁免之一）才在这里补一次探活重拉。没授权就不强拉，
       wanted 留着，下次 MainActivity 回前台由 startIfWanted 接手。 */
    private static void keepAliveProbe(Context ctx) {
        try {
            if (!XzKeepAliveService.isWanted(ctx) || XzKeepAliveService.running) return;
            if (XzFloatView.canDraw(ctx)) XzKeepAliveService.start(ctx);
        } catch (Exception ignored) {}
    }

    /** 只给 cancel 用：PendingIntent 身份只看 component+action+requestCode，extras 不影响取消。 */
    private static PendingIntent wakePi(Context ctx) {
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction(ACTION_WAKE);
        return PendingIntent.getBroadcast(ctx, WAKE_CODE, i, wakeFlags());
    }

    /* ---------------- 健康提醒：预排清单与系统闹钟（2026-12-20） ----------------
       网页把未来 48 小时的提醒排成 [{at,cid,title,body}] 交过来；这里存一份并只排
       最近那一条闹钟，到点弹完（网页不在时）再排下一条。开机/改时间/更新包都会重建。 */
    static void scheduleReminds(Context ctx, String json) {
        try {
            JSONArray arr = new JSONArray(json == null || json.isEmpty() ? "[]" : json);
            remindPrefs(ctx).edit().putString(REMIND_PLAN, arr.toString()).apply();
            armNextRemind(ctx);
        } catch (Exception e) { Log.w(TAG, "scheduleReminds: " + e.getMessage()); }
    }

    private static void rescheduleReminds(Context ctx) {
        try { armNextRemind(ctx); } catch (Exception ignored) {}
    }

    private static void armNextRemind(Context ctx) {
        try {
            SharedPreferences sp = remindPrefs(ctx);
            JSONArray arr = new JSONArray(sp.getString(REMIND_PLAN, "[]"));
            long now = System.currentTimeMillis();
            JSONArray keep = new JSONArray();
            long first = 0;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                long at = o.optLong("at", 0);
                if (at <= now - 30000) continue;
                keep.put(o);
                if (first == 0 || at < first) first = at;
            }
            if (keep.length() != arr.length()) sp.edit().putString(REMIND_PLAN, keep.toString()).apply();
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            if (first <= 0) {
                try { am.cancel(remindPi(ctx)); } catch (Exception ignored) {}
                return;
            }
            armRemindAt(ctx, am, Math.max(first, now + 1000));
        } catch (Exception e) { Log.w(TAG, "armNextRemind: " + e.getMessage()); }
    }

    private static void armRemindAt(Context ctx, AlarmManager am, long at) {
        try {
            Intent i = new Intent(ctx, XzQuickActionReceiver.class);
            i.setAction(ACTION_REMIND);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, REMIND_CODE, i, wakeFlags());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Exception e) { Log.w(TAG, "armRemindAt: " + e.getMessage()); }
    }

    private static void fireRemind(Context ctx) {
        try {
            SharedPreferences sp = remindPrefs(ctx);
            JSONArray arr = new JSONArray(sp.getString(REMIND_PLAN, "[]"));
            long now = System.currentTimeMillis();
            JSONObject hit = null;
            JSONArray keep = new JSONArray();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                long at = o.optLong("at", 0);
                if (hit == null && at <= now + 5 * 60000) hit = o;
                else if (at > now - 30000) keep.put(o);
            }
            sp.edit().putString(REMIND_PLAN, keep.toString()).apply();
            if (hit != null) {
                /* 夜里三态（2026-12-20）：夜里降档的条目带 night=1（或当前正是夜间时段），
                   到点先看屏幕——息屏/锁屏就是人已经睡了，这条直接吞掉、排下一条，
                   不弹通知也不叫醒网页；亮着屏才照常叫网页或弹通知。 */
                boolean nightHit = hit.optInt("night", 0) == 1 || isNightHour();
                if (nightHit && !isScreenActive(ctx)) {
                    Log.i(TAG, "fireRemind: night entry skipped (screen off/locked)");
                } else if (XzBridge.hasWeb()) {
                    /* 网页还活着：叫网页跑一拍 careTick（它自己判、自己提醒/弹通知），原生不重复弹。 */
                    try { XzBridge.wake(ctx, "remind", ""); } catch (Throwable ignored) {}
                } else {
                    String cid = hit.optString("cid", "");
                    String title = hit.optString("title", "提醒你一下");
                    String body = hit.optString("body", "");
                    if (!body.isEmpty()) XzNotifier.showWake(ctx, cid, title, body);
                }
            }
            armNextRemind(ctx);
        } catch (Exception e) { Log.w(TAG, "fireRemind: " + e.getMessage()); }
    }

    /** 夜间时段（23:00~06:00，默认口径）：只作界面外兜底，主判定由网页计划打 night 标记。 */
    private static boolean isNightHour() {
        int h = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY);
        return h >= 23 || h < 6;
    }

    /** 屏幕亮着且未锁屏＝人在用手机；息屏/锁屏按已上床处理。 */
    private static boolean isScreenActive(Context ctx) {
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isInteractive()) return false;
            KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked()) return false;
            return true;
        } catch (Throwable e) {
            return true;
        }
    }

    private static PendingIntent remindPi(Context ctx) {
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction(ACTION_REMIND);
        return PendingIntent.getBroadcast(ctx, REMIND_CODE, i, wakeFlags());
    }

    private static SharedPreferences remindPrefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(REMIND_PREFS, Context.MODE_PRIVATE);
    }

    private static SharedPreferences wakePrefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(WAKE_PREFS, Context.MODE_PRIVATE);
    }
}

package com.xuzika.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import android.widget.Toast;

import androidx.core.app.RemoteInput;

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
    private static final String WAKE_PREFS = "xzk_wake";
    private static final String WAKE_PAYLOAD = "payload";
    private static final String EXTRA_KIND = "xzk_kind";
    private static final int WAKE_CODE = 730001;

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) { reschedule(ctx); keepAliveProbe(ctx); return; }
        if (ACTION_WAKE.equals(action)) { fireWake(ctx, intent); return; }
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
        wakePrefs(ctx).edit().remove(WAKE_PAYLOAD).apply();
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

    private static SharedPreferences wakePrefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(WAKE_PREFS, Context.MODE_PRIVATE);
    }
}

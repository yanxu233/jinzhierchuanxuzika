package com.xuzika.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;

import org.json.JSONObject;

import java.util.List;

/**
 * 带联系人头像／消息大图的系统通知。
 *
 * Capacitor LocalNotifications 在安卓端只认 res/drawable 里的资源名当图标，
 * 收到 URL/dataURL 也画不出来，attachments 那一路更是没接进 NotificationCompat.Builder。
 * 所以这一族通知自己用 NotificationCompat 搭：
 *   - setLargeIcon(联系人头像)      → 收起态那枚圆头像
 *   - BigPictureStyle.bigPicture()  → 摊开后的消息图片缩略图
 *   - 每条通知各自独立带时间           → 不再 setGroup / setGroupSummary（同应用多条由系统按应用分组显示）
 *   - ContentIntent 带 cid          → 点头条直达那一位（MainActivity 转给网页）
 *
 * 2026-11-28 起通知栏能就地做事（照回音那张卡片）：
 *   - RemoteInput「回一句」→ XzQuickActionReceiver → XzBridge → 网页 quickSay
 *   - 「拍一拍」/「晚点回」同一条 receiver；每条通知另有「全部已读」
 * 2026-12-21：撤掉显式 setGroup / setGroupSummary 与摘要条——部分 ROM 会把整叠只画一条时间，
 *   改成每条独立通知（独立 when/showWhen），由系统自己按应用分组，每条卡片都带时间。
 *   - 三个 Action 的 PendingIntent requestCode 都按 nid 派生，互不覆盖
 *     （2026-11-28 那条串人事故的修法，别再共用固定值）
 *
 * 图片字节从网页那头以 dataURL 交过来，这里直接解成 Bitmap 交给系统；
 * 不落文件、不需要 FileProvider，也就不留孤儿缓存。
 */
public final class XzNotifier {

    static final String CHANNEL_ID = "xuzika_messages";
    static final String CHANNEL_VIB = "xuzika_messages_vibrate";
    static final String CHANNEL_SILENT = "xuzika_messages_silent";
    static final String EXTRA_CID = "xzk_notif_cid";
    /* 信件通知的直达键（2026-12-14）：信件正文住在信箱，聊天里不一定有那一行，
       点通知不能只带 cid 进聊天，要带上这一封的 id 让网页摊开它。 */
    static final String EXTRA_LETTER = "xzk_notif_letter";
    static final String EXTRA_OP = "xzk_op";
    static final String EXTRA_TEXT = "xzk_text";
    static final String EXTRA_NID = "xzk_nid";
    static final String KEY_REPLY = "xzk_reply";
    static final String OP_REPLY = "reply";
    static final String OP_POKE = "poke";
    static final String OP_SNOOZE = "snooze";
    static final String OP_CLEAR = "clear";
    static final String OP_ALARM = "alarm";
    /* 2026-12-31：通知动作「小窗」——不拉主界面，直接把这一位落到悬浮聊天窗。 */
    static final String OP_FLOAT = "float";
    static final String OP_CALL_ANSWER = "call_answer";
    static final String OP_CALL_REJECT = "call_reject";

    private static final String TAG = "XzNotifier";
    private static final String PREFS = "xzk_notif";
    private static final long SNOOZE_MS = 30L * 60 * 1000;
    private static int nextId = -1;

    private XzNotifier() {}

    /** 消息通知的发号器：id 既做 notify 的 id，也做 PendingIntent 的 requestCode。
     *  ⚠ 必须落盘：只从 1 重新数的话，进程重启后第一条新通知会顶掉通知栏里
     *  同 id 的旧通知（很可能是另一位联系人的），旧消息就那样从通知栏消失。
     *  上限压在 5e7 以内，避开 callId（3e8+）与 summaryId（负数）两个号段。 */
    private static synchronized int nextNotifId(Context ctx) {
        if (nextId <= 0) {
            try { nextId = prefs(ctx).getInt("next_id", 0) + 1; } catch (Exception e) { nextId = 1; }
            if (nextId <= 0 || nextId >= 50000000) nextId = 1;
        }
        int id = nextId++;
        try { prefs(ctx).edit().putInt("next_id", nextId).apply(); } catch (Exception ignored) {}
        return id;
    }

    /** 三档只是「建渠道时」的开关；渠道一旦建成就 immutable，用户仍可在系统设置里改。 */
    static void createChannel(Context ctx, String id, String name, boolean sound, boolean vibrate, String ringtone) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(id) != null) return;
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("TA 的回话与来信");
        if (!sound) ch.setSound(null, null);
        else if (ringtone != null && !ringtone.isEmpty()) {
            try {
                ch.setSound(Uri.parse(ringtone), new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
            } catch (Exception ignored) {}
        }
        ch.enableVibration(vibrate);
        if (vibrate) ch.setVibrationPattern(new long[]{0, 220, 120, 220});
        nm.createNotificationChannel(ch);
    }

    /** 渠道按「人 + 档」分开：同一位切档就删旧渠道建新渠道（安卓渠道建成后不可改声音）。
        ⚠ 只在 cid 非空时按人建——测试通知仍走全局三档，别为它攒渠道。 */
    private static String channelFor(Context ctx, String mode, String cid, String name, String ringtone) {
        boolean silent = "silent".equals(mode), vib = "vibrate".equals(mode);
        if (cid == null || cid.isEmpty()) {
            String id = silent ? CHANNEL_SILENT : vib ? CHANNEL_VIB : CHANNEL_ID;
            createChannel(ctx, id, "序字卡消息" + (silent ? " · 静音" : vib ? " · 只震动" : ""),
                !silent && !vib, !silent, "");
            return id;
        }
        String ring = ringtone == null ? "" : ringtone;
        String rh = ring.isEmpty() ? "0" : Integer.toHexString(Math.abs(ring.hashCode()));
        String id = "xzk_" + Math.abs(cid.hashCode()) + "_" + (silent ? "s" : vib ? "v" : "a") + "_" + rh;
        createChannel(ctx, id, String.valueOf(name) + "的消息" +
            (silent ? " · 静音" : vib ? " · 只震动" : "") + (ring.isEmpty() ? "" : " · 自选铃声"),
            !silent && !vib, !silent, ring);
        /* 这一位上次用的渠道：档或铃声变了就把旧渠道删掉，免得在系统设置里留一条改不动的尸。 */
        SharedPreferences p = prefs(ctx);
        String old = p.getString("ch_" + cid, "");
        if (!old.isEmpty() && !old.equals(id)) {
            NotificationManager nm0 = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm0 != null) { try { nm0.deleteNotificationChannel(old); } catch (Exception ignored) {} }
        }
        p.edit().putString("ch_" + cid, id).apply();
        p.edit().putString("r_" + cid, ring).apply();
        return id;
    }

    private static void legacySound(NotificationCompat.Builder b, String mode, String ringtone) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O || "silent".equals(mode) || "vibrate".equals(mode)) return;
        if (ringtone == null || ringtone.isEmpty()) return;
        try {
            b.setSound(Uri.parse(ringtone), AudioManager.STREAM_NOTIFICATION);
        } catch (Exception ignored) {}
    }

    /** 锁屏隐私三档：full＝摊开看；name＝锁屏只给抬头（配 publicVersion）；hidden＝锁屏全隐。 */
    private static int visibility(String lock) {
        if ("hidden".equals(lock)) return NotificationCompat.VISIBILITY_SECRET;
        if ("name".equals(lock)) return NotificationCompat.VISIBILITY_PRIVATE;
        return NotificationCompat.VISIBILITY_PUBLIC;
    }

    private static String channelFor(String mode) {
        if ("silent".equals(mode)) return CHANNEL_SILENT;
        if ("vibrate".equals(mode)) return CHANNEL_VIB;
        return CHANNEL_ID;
    }

    /** 设置页「横幅自检」用（2026-12-01）：只报系统侧的真值，不改任何东西。
     *  enabled＝应用通知是否被允许；global＝全局响铃渠道的 importance；
     *  min＝我们自己「响铃」档渠道里最低的 importance（-1＝还没建）。
     *  ⚠ 只统计 `_a_`（响铃）那档：`_s_`/`_v_` 按设计就低，算进去会永远报「不会横幅」。
     *  IMPORTANCE_HIGH＝4；低于 4 就是「普通/静音」，通知只进栏、不悬浮。 */
    static String info(Context ctx) {
        try {
            JSONObject o = new JSONObject();
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return "{}";
            o.put("enabled", nm.areNotificationsEnabled());
            int global = -1, min = -1;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel g = nm.getNotificationChannel(CHANNEL_ID);
                if (g != null) { global = g.getImportance(); min = global; }
                List<NotificationChannel> chs = nm.getNotificationChannels();
                for (int i = 0; chs != null && i < chs.size(); i++) {
                    NotificationChannel ch = chs.get(i);
                    String id = ch == null ? "" : ch.getId();
                    if (id == null || !id.startsWith("xzk_") || id.indexOf("_a_") < 0) continue;
                    int im = ch.getImportance();
                    if (min < 0 || im < min) min = im;
                }
            }
            o.put("global", global);
            o.put("min", min);
            return o.toString();
        } catch (Throwable e) {
            return "{}";
        }
    }

    /** 旧摘要通知用过的固定负数 id（2026-12-21 起不再发摘要，留着给 cancelGroup 清理旧通知）。 */
    private static int summaryId(String cid) {
        long h = cid.hashCode() & 0x7fffffffL;
        return -(int) (100000000L + h % 100000000L);
    }

    /** 「全部已读」的 requestCode：正数区，和消息 id 的 nid*10+i 分开算。 */
    private static int summaryCode(String cid, int slot) {
        long h = cid.hashCode() & 0x7fffffffL;
        return 400000 + (int) (h % 90000L) * 10 + slot;
    }

    /** 显式写上通知时间并打开时间显示（个别 ROM 对默认值处理不一致；每条独立通知都走这一口）。 */
    private static void stamp(NotificationCompat.Builder b) {
        b.setWhen(System.currentTimeMillis()).setShowWhen(true);
    }

    /** 气泡通知（2027-01-01）：渠道要允许气泡；系统设置里用户没开气泡时不会显示，只是多一个入口。 */
    private static void allowBubbles(Context ctx, String channelId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = nm.getNotificationChannel(channelId);
            if (ch != null && !ch.canBubble()) {
                ch.setAllowBubbles(true);
                nm.createNotificationChannel(ch);
            }
        } catch (Throwable ignored) {}
    }

    /** payload: { title, body, cid, src, avatar?, image?, mode? }。任何一步炸了都返回 false，让网页回落。 */
    static boolean show(Context ctx, String json) {
        try {
            JSONObject o = new JSONObject(json);
            String body = o.optString("body", "");
            if (body.isEmpty()) return false;
            String cid = o.optString("cid", "");
            String mode = o.optString("mode", "all");
            String ringtone = o.optString("ringtone", "");
            String title = o.optString("title", "序字卡");
            /* 信件通知带这一封的 id（2026-12-14）：点通知直达那封信，不进空聊天。 */
            String letter = o.optString("letter", "");
            /* 点开方式（2027-01-01）：float＝聊天通知点正文直接开悬浮小窗；气泡通知按开关。 */
            String openMode = o.optString("open", "app");
            boolean wantBubble = o.optBoolean("bubble", false);
            boolean chatNotice = cid != null && !cid.isEmpty() && (letter == null || letter.isEmpty());
            /* 按人分档（2026-11-28）：有 cid 就用这一位自己的渠道（cid+档），
               没 cid 的测试通知才走全局三档。 */
            String channel = channelFor(ctx, mode, cid, title, ringtone);

            /* 每条通知一个 id：既做 notify 的 id，也做 PendingIntent 的 requestCode。
               所有通知共用 100 + FLAG_UPDATE_CURRENT 时，后发那条会把前一条的
               extra.cid 覆盖掉——通知栏同时有 A、B 两条时，点 A 会进 B。 */
            final int nid = nextNotifId(ctx);

            NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, channel)
                    .setSmallIcon(R.drawable.ic_stat_notify)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setContentIntent(chatNotice && "float".equals(openMode)
                        ? actionPi(ctx, cid, nid, OP_FLOAT, 5)
                        : openChat(ctx, cid, letter, nid))
                    .setVisibility(visibility(o.optString("lock", "full")));
            if (chatNotice && "float".equals(openMode)) {
                /* 广播动作没有 autoCancel：点开成小窗后由 receiver 撤这一条；失败回落主界面也撤。 */
                b.setAutoCancel(false);
            }
            if (wantBubble && chatNotice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    allowBubbles(ctx, channel);
                    PendingIntent bubblePi = openChat(ctx, cid, letter, nid);
                    NotificationCompat.BubbleMetadata bm = new NotificationCompat.BubbleMetadata.Builder(
                        bubblePi, androidx.core.graphics.drawable.IconCompat.createWithResource(ctx, R.drawable.ic_stat_notify))
                        .setAutoExpandBubble(false)
                        .setSuppressNotification(false)
                        .build();
                    b.setBubbleMetadata(bm);
                    b.setShortcutId("reply_" + cid);
                } catch (Throwable ignored) {}
            }
            stamp(b);
            legacySound(b, mode, ringtone);

            /* 锁屏隐私（2026-11-28）：只显示名字那档给系统一份 publicVersion，
               锁屏上只有抬头，正文不露；完全隐藏那档连抬头都不给。 */
            if ("name".equals(o.optString("lock", "full"))) {
                NotificationCompat.Builder pub = new NotificationCompat.Builder(ctx, channel)
                    .setSmallIcon(R.drawable.ic_stat_notify)
                    .setContentTitle(title)
                    .setContentText("TA 来消息了")
                    .setPriority(NotificationCompat.PRIORITY_LOW);
                b.setPublicVersion(pub.build());
            }

            Bitmap avatar = decode(o.optString("avatar", ""), 256);
            if (avatar != null) b.setLargeIcon(avatar);

            Bitmap picture = decode(o.optString("image", ""), 1024);
            if (picture != null) {
                b.setStyle(new NotificationCompat.BigPictureStyle()
                        .bigPicture(picture)
                        .bigLargeIcon((Bitmap) null)  /* 摊开时让大图铺满，别再压一枚头像 */
                        .setSummaryText(body));
            } else {
                /* 2026-12-03：文字消息不再走 MessagingStyle / Person（对话样式）。
                   部分 ROM 认这套样式为「对话」，会把头像做成系统对话气泡浮在屏幕上，
                   人已经回到聊天页还压着正文（用户圈图那枚猫头像＋名字牌）。
                   头像照旧走 setLargeIcon、「回一句 / 拍一拍 / 晚点回」三枚动作照旧；
                   长文本用 BigTextStyle 展开（2026-12-21 起不再 setGroup，每条独立带时间）。
                   ⚠ 别把 MessagingStyle 加回来——气泡是它带来的，不是我们自己的浮窗。 */
                b.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
            }

            /* 通知栏就地回话（2026-11-28）：回一句 / 拍一拍 / 晚点回。
               带 cid 的才给（测试通知没有落点）。 */
            if (cid != null && !cid.isEmpty()) {
                b.addAction(replyAction(ctx, cid, nid));
                /* 信件通知要走读信页，不挂小窗；聊天消息才给「小窗」这枚。 */
                if (letter == null || letter.isEmpty()) {
                    b.addAction(simpleAction(ctx, cid, nid, OP_FLOAT, "小窗", 6));
                }
                b.addAction(simpleAction(ctx, cid, nid, OP_POKE, "拍一拍", 2));
                b.addAction(simpleAction(ctx, cid, nid, OP_SNOOZE, "晚点回", 3));
                rememberPayload(ctx, cid, o);
            }

            /* 2026-12-21：不再 setGroup / setGroupSummary / 另发摘要条。
               之前同一位的通知挂同一个 group 并配一条摘要，部分 ROM（小米澎湃）只给组里一条画时间，
               其余卡片时间格空着；改成每条独立通知（独立 when/showWhen），由系统自己按应用分组。
               「全部已读」挂到每条通知上，仍然能把这一位挂着的通知一起收走。 */
            if (cid != null && !cid.isEmpty()) {
                NotificationCompat.Action clear = simpleActionSummary(ctx, cid);
                if (clear != null) b.addAction(clear);
                rememberGroupId(ctx, cid, nid);
            }

            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            nm.notify(nid, b.build());
            return true;
        } catch (Exception e) {
            Log.w(TAG, "show failed: " + e.getMessage());
            return false;
        }
    }

    /* ---------------- 系统来电通知 ---------------- */

    private static int callId(String cid) {
        long h = (cid == null ? 0 : cid.hashCode()) & 0x7fffffffL;
        return 300000000 + (int) (h % 100000000L);
    }

    private static int callCode(String cid, int slot) {
        long h = (cid == null ? 0 : cid.hashCode()) & 0x7fffffffL;
        return 500000 + (int) (h % 90000L) * 10 + slot;
    }

    /** 后台 TA 来电：高优先级 + 接听/拒绝；Android 14+ 允许时再走锁屏全屏意图。 */
    static boolean showCall(Context ctx, String json) {
        try {
            JSONObject o = new JSONObject(json);
            String cid = o.optString("cid", "");
            String title = o.optString("title", "TA 来电了");
            String mode = o.optString("mode", "all");
            String ringtone = o.optString("ringtone", "");
            String lock = o.optString("lock", "full");
            boolean video = o.optBoolean("video", false);
            String channel = channelFor(ctx, mode, cid, title, ringtone);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;

            NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, channel)
                    .setSmallIcon(R.drawable.ic_stat_notify)
                    .setContentTitle(title)
                    .setContentText(video ? "视频通话" : "语音来电")
                    .setPriority(NotificationCompat.PRIORITY_MAX)
                    .setCategory(NotificationCompat.CATEGORY_CALL)
                    .setOngoing(true)
                    .setAutoCancel(false)
                    .setVisibility(visibility(lock))
                    .setContentIntent(openChat(ctx, cid, callId(cid)))
                    .addAction(callAction(ctx, cid, OP_CALL_ANSWER, "接听", 1))
                    .addAction(callAction(ctx, cid, OP_CALL_REJECT, "拒绝", 2));
            stamp(b);
            legacySound(b, mode, ringtone);

            Bitmap avatar = decode(o.optString("avatar", ""), 256);
            if (avatar != null) b.setLargeIcon(avatar);
            if ("name".equals(lock)) {
                NotificationCompat.Builder pub = new NotificationCompat.Builder(ctx, channel)
                        .setSmallIcon(R.drawable.ic_stat_notify)
                        .setContentTitle(title)
                        .setContentText("收到一通来电")
                        .setPriority(NotificationCompat.PRIORITY_LOW);
                b.setPublicVersion(pub.build());
            }
            boolean full = true;
            if (Build.VERSION.SDK_INT >= 34) {
                try { full = nm.canUseFullScreenIntent(); } catch (Exception ignored) {}
            }
            if (full) b.setFullScreenIntent(openChat(ctx, cid, callId(cid) + 1), true);
            nm.notify(callId(cid), b.build());
            return true;
        } catch (Exception e) {
            Log.w(TAG, "showCall failed: " + e.getMessage());
            return false;
        }
    }

    private static NotificationCompat.Action callAction(Context ctx, String cid, String op, String title, int slot) {
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ACTION");
        i.putExtra(EXTRA_CID, cid);
        i.putExtra(EXTRA_NID, callId(cid));
        i.putExtra(EXTRA_OP, op);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, callCode(cid, slot), i, piFlags());
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_notify, title, pi).build();
    }

    static void cancelCall(Context ctx, String cid) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(callId(cid == null ? "" : cid));
    }

    /** 清除全部数据：通知栏里旧存档留下的消息/来信/来电/补发通知一起撤掉
        （保活那条前台服务通知留着；渠道不删，新数据还会复用）。 */
    static void cancelAllData(Context ctx) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                android.service.notification.StatusBarNotification[] list = nm.getActiveNotifications();
                if (list != null) {
                    for (android.service.notification.StatusBarNotification s : list) {
                        if (s == null) continue;
                        int id = s.getId();
                        if (id == XzKeepAliveService.NOTIF_ID) continue;
                        try { nm.cancel(id); } catch (Throwable ignored) {}
                    }
                }
            }
        } catch (Throwable ignored) {}
    }

    /** 收掉通知栏里所有来电通知（2026-12-24 红米 K70：清除全部数据/残留收尾）：
        来电通知的 id 号段固定 3e8~4e8（见 callId），只摘这一段，
        不碰消息通知与保活那条前台服务通知。 */
    static void cancelAllCalls(Context ctx) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                android.service.notification.StatusBarNotification[] list = nm.getActiveNotifications();
                if (list != null) {
                    for (android.service.notification.StatusBarNotification s : list) {
                        if (s == null) continue;
                        int id = s.getId();
                        if (id >= 300000000 && id < 400000000) {
                            try { nm.cancel(id); } catch (Throwable ignored) {}
                        }
                    }
                }
            }
        } catch (Throwable ignored) {}
    }

    /** 进程被杀、系统闹钟到点：留一条可点的兜底提醒，打开 app 后由网页补跑那一笔。 */
    static void showWake(Context ctx, String cid, String title, String body) {
        try {
            String ringtone = prefs(ctx).getString("r_" + (cid == null ? "" : cid), "");
            String channel = channelFor(ctx, "all", cid, title, ringtone);
            long h = (cid == null ? 0 : cid.hashCode()) & 0x7fffffffL;
            int id = 600000000 + (int) (h % 100000000L);
            NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, channel)
                    .setSmallIcon(R.drawable.ic_stat_notify)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setContentIntent(openChat(ctx, cid, id));
            stamp(b);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(id, b.build());
        } catch (Exception e) { Log.w(TAG, "showWake failed: " + e.getMessage()); }
    }

    /* ---------------- 通知上的 Action ---------------- */

    private static int piFlags() {
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f |= PendingIntent.FLAG_IMMUTABLE;
        return f;
    }

    private static PendingIntent actionPi(Context ctx, String cid, int nid, String op, int slot) {
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ACTION");
        i.putExtra(EXTRA_CID, cid);
        i.putExtra(EXTRA_NID, nid);
        i.putExtra(EXTRA_OP, op);
        return PendingIntent.getBroadcast(ctx, nid * 10 + slot, i, piFlags());
    }

    private static NotificationCompat.Action replyAction(Context ctx, String cid, int nid) {
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ACTION");
        i.putExtra(EXTRA_CID, cid);
        i.putExtra(EXTRA_NID, nid);
        i.putExtra(EXTRA_OP, OP_REPLY);
        /* ⚠ RemoteInput 必须用**可变** PendingIntent：系统把用户敲的字以 fill-in
           的形式塞进这个 Intent，IMMUTABLE 会把 fill-in 丢掉——收件端读到的永远是空串，
           用户看到的是「还没写要回的话」。所以这一支单独走 mutable flags，
           别跟 actionPi/simpleAction 共用 piFlags()。 */
        PendingIntent pi = PendingIntent.getBroadcast(ctx, nid * 10 + 1, i, replyPiFlags());
        RemoteInput ri = new RemoteInput.Builder(KEY_REPLY)
                .setLabel("回一句")
                .build();
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_notify, "回一句", pi)
                .addRemoteInput(ri)
                .setAllowGeneratedReplies(true)
                .build();
    }

    /** 只有接 RemoteInput 的那一枚用：31+ 必须显式 MUTABLE；31 以下不给 IMMUTABLE。 */
    private static int replyPiFlags() {
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) f |= PendingIntent.FLAG_MUTABLE;
        return f;
    }

    private static NotificationCompat.Action simpleAction(Context ctx, String cid, int nid, String op, String title, int slot) {
        return new NotificationCompat.Action.Builder(
                R.drawable.ic_stat_notify, title, actionPi(ctx, cid, nid, op, slot)).build();
    }

    private static NotificationCompat.Action simpleActionSummary(Context ctx, String cid) {
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ACTION");
        i.putExtra(EXTRA_CID, cid);
        i.putExtra(EXTRA_NID, summaryId(cid));
        i.putExtra(EXTRA_OP, OP_CLEAR);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, summaryCode(cid, 4), i, piFlags());
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_notify, "全部已读", pi).build();
    }

    /* ---------------- 收尾：取消 / 重发 / 记成员 ---------------- */

    /** 取消这一位挂着的全部通知（单条 + 摘要）。「全部已读」走这里。
        ⚠ 只清成员表，**保留 p_ 快照**：「晚点回」的闹钟到点还要读它重发。 */
    static void cancelGroup(Context ctx, String cid) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (cid == null || cid.isEmpty()) { nm.cancelAll(); return; }
        for (int id : groupIds(ctx, cid)) nm.cancel(id);
        nm.cancel(summaryId(cid));
        prefs(ctx).edit().remove("g_" + cid).apply();
    }

    /* 2026-12-01：删掉一枚一直没人调的 cancelOne(ctx, nid)。
       「回完撤掉那一条」现在走 cancelGroup（整位撤干净，口径是「回复即已读」），
       留着这枚只会让人以为还有第二条撤单路径。真要按 id 撤，NotificationManager.cancel
       一行就够，不必再包一层。 */

    /** 「晚点回」：30 分钟后再把这一条原样弹一次（只带文字与 cid，不带头像/大图）。 */
    static void snooze(Context ctx, String cid) {
        JSONObject payload = loadPayload(ctx, cid);
        if (payload == null) return;
        Intent i = new Intent(ctx, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ALARM");
        i.putExtra(EXTRA_CID, cid);
        i.putExtra(EXTRA_OP, OP_ALARM);
        int code = summaryCode(cid, 5);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, code, i, piFlags());
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long at = System.currentTimeMillis() + SNOOZE_MS;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException e) {
            /* 少数 ROM 连续两次拒绝精确/不精确闹钟；第二次再抛就不再往上冒
               （这里跑在 BroadcastReceiver 里，冒出去就是整个进程崩）。 */
            try { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); }
            catch (Throwable ignored) {}
        }
    }

    /** 闹钟到点：重发那一条。 */
    static void reshow(Context ctx, String cid) {
        JSONObject p = loadPayload(ctx, cid);
        if (p != null) show(ctx, p.toString());
    }

    private static void rememberPayload(Context ctx, String cid, JSONObject o) {
        try {
            JSONObject p = new JSONObject();
            p.put("title", o.optString("title", "序字卡"));
            p.put("body", o.optString("body", ""));
            p.put("cid", cid);
            p.put("src", o.optString("src", ""));
            /* 信件的直达键随「晚点回」一起留（2026-12-14）：重发那一条点开仍要进那封信。 */
            p.put("letter", o.optString("letter", ""));
            p.put("mode", o.optString("mode", "all"));
            /* 小窗动作要用：头像与夜间档（2026-12-31）。头像太长就不塞进 prefs，
               小窗顶栏会退回首字头像，不拿几百 KB 的 dataURL 赌 SharedPreferences。 */
            String av = o.optString("avatar", "");
            if (av.length() <= 200000) p.put("avatar", av);
            p.put("night", o.optBoolean("night", false));
            p.put("lock", o.optString("lock", "full"));
            prefs(ctx).edit().putString("p_" + cid, p.toString()).apply();
        } catch (Exception ignored) {}
    }

    static JSONObject loadPayload(Context ctx, String cid) {
        try {
            String s = prefs(ctx).getString("p_" + cid, "");
            return s == null || s.isEmpty() ? null : new JSONObject(s);
        } catch (Exception e) { return null; }
    }

    private static void rememberGroupId(Context ctx, String cid, int nid) {
        try {
            String s = prefs(ctx).getString("g_" + cid, "");
            StringBuilder sb = new StringBuilder(s == null ? "" : s);
            if (sb.length() > 0) sb.append(',');
            sb.append(nid);
            /* 只留最近 30 条，防止 prefs 无限长。 */
            String[] parts = sb.toString().split(",");
            if (parts.length > 30) {
                sb.setLength(0);
                for (int i = parts.length - 30; i < parts.length; i++) {
                    if (sb.length() > 0) sb.append(',');
                    sb.append(parts[i]);
                }
            }
            prefs(ctx).edit().putString("g_" + cid, sb.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static int[] groupIds(Context ctx, String cid) {
        String s = prefs(ctx).getString("g_" + cid, "");
        if (s == null || s.isEmpty()) return new int[0];
        String[] parts = s.split(",");
        int[] out = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try { out[i] = Integer.parseInt(parts[i].trim()); } catch (Exception e) { out[i] = 0; }
        }
        return out;
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static PendingIntent openChat(Context ctx, String cid, int requestCode) {
        return openChat(ctx, cid, "", requestCode);
    }

    /** letter 非空＝点这一条直达那封信（见 EXTRA_LETTER）；否则照旧进这一位的聊天。 */
    private static PendingIntent openChat(Context ctx, String cid, String letter, int requestCode) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (cid != null && !cid.isEmpty()) i.putExtra(EXTRA_CID, cid);
        if (letter != null && !letter.isEmpty()) i.putExtra(EXTRA_LETTER, letter);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(ctx, requestCode, i, flags);
    }

    /** dataURL → Bitmap。先量原始尺寸，再按上限抽采样，免得大图把通知 Binder 撑爆。 */
    private static Bitmap decode(String dataUrl, int maxDim) {
        if (dataUrl == null || dataUrl.length() < 32 || dataUrl.length() > 4000000) return null;
        if (!dataUrl.regionMatches(true, 0, "data:image/", 0, 11)) return null;
        int comma = dataUrl.indexOf(',');
        if (comma < 0) return null;
        byte[] bytes;
        try {
            bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            return null;
        }
        BitmapFactory.Options probe = new BitmapFactory.Options();
        probe.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, probe);
        if (probe.outWidth <= 0 || probe.outHeight <= 0) return null;
        int sample = 1;
        while (Math.max(probe.outWidth, probe.outHeight) / sample > maxDim) sample *= 2;
        BitmapFactory.Options opt = new BitmapFactory.Options();
        opt.inSampleSize = sample;
        try {
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opt);
        } catch (OutOfMemoryError e) {
            return null;
        }
    }
}

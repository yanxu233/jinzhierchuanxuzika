package com.xuzika.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/**
 * 前台 Service：一条不能划掉的常驻通知，让系统把 WebView 进程当成「用户正在用」。
 *
 * 这是国产 ROM 上唯一合规且稳定的保活姿势——不搞自启动、不搞互相拉起、
 * 不藏进程；代价就是通知栏永远有一条「序字卡正在后台守着」。
 * Web 侧 js/keepalive.js 的静音音频照旧（它保的是 JS timer），两条路互补。
 *
 * 2026-11-30：Android 12+ 不允许从后台起 FGS，网页调 start 只落「用户想守」这个意图，
 * 真正拉起只走 Activity 前台的 onCreate/onNewIntent/onResume（startIfWanted）。
 */
public class XzKeepAliveService extends Service {

    /** 2026-11-28 起 IMPORTANCE_MIN（沉到通知栏最底、不响不震不占显眼位）。
        渠道建成即 immutable，改档只能换新 id——旧渠道当场删掉，不让 LOW 那条留尸。 */
    public static final String CHANNEL_ID = "xuzika_keepalive_ctrl";
    private static final String CHANNEL_ID_OLD = "xuzika_keepalive";
    private static final String CHANNEL_ID_OLD2 = "xuzika_keepalive_min";
    static final int NOTIF_ID = 20261122;   /* 清除全部数据撤旧通知时留着保活那条 */

    /** 进程内判据，够用：进程被杀这个 boolean 也跟着没，重启后 Service 自己会再置 true。 */
    static volatile boolean running = false;

    private static final String PREFS = "xzk_keepalive";
    private static final String KEY_WANTED = "wanted";
    /* 这一次前台服务真正开始的时刻（2026-12-30）：设置页「今天保活时段」按真实
       起止钟点统计，不拿「页面自己算了多久」充数；服务重建（被杀后自愈 / 用户重开）
       会刷新它，所以网页读 since 就能分辨「同一段连续保活」还是「断过又接上」。 */
    private static final String KEY_SINCE = "since";

    static long since(Context ctx) {
        try { return prefs(ctx).getLong(KEY_SINCE, 0L); } catch (Throwable e) { return 0L; }
    }
    private static void setSince(Context ctx, long at) {
        try { prefs(ctx).edit().putLong(KEY_SINCE, Math.max(0L, at)).apply(); } catch (Throwable ignored) {}
    }

    /* 原生端自己的保活账（2027-01-01）：WebView 被杀 / APP 没开时也照记，
       网页的 keepLog 会和这份按区间并集合并（去重）。days JSON: { 'yyyy-MM-dd': [[a,b],...] } */
    private static final String KEY_NLOG = "nk_days";
    private static final String KEY_NOPEN = "nk_open";
    private static final String KEY_NALIVE = "nk_alive";

    private static String nlogDayKey(long ts) {
        try { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new java.util.Date(ts)); }
        catch (Throwable e) { return "1970-01-01"; }
    }
    private static JSONObject nlogLoad(Context ctx) {
        try {
            String s = prefs(ctx).getString(KEY_NLOG, "");
            if (s != null && !s.isEmpty()) return new JSONObject(s);
        } catch (Throwable ignored) {}
        return new JSONObject();
    }
    private static void nlogPrune(JSONObject days) {
        try {
            String cutoff = nlogDayKey(System.currentTimeMillis() - 6L * 24L * 3600L * 1000L);
            Iterator<String> it = days.keys();
            List<String> del = new ArrayList<>();
            while (it.hasNext()) {
                String k = it.next();
                if (k == null || k.compareTo(cutoff) < 0) del.add(k);
            }
            for (String k : del) days.remove(k);
        } catch (Throwable ignored) {}
    }
    private static void nlogAdd(JSONObject days, long a, long b) {
        if (b <= a) return;
        long cur = a;
        int guard = 0;
        while (cur < b && guard++ < 16) {
            try {
                Calendar cal = Calendar.getInstance();
                cal.setTimeInMillis(cur);
                String key = nlogDayKey(cur);
                cal.set(Calendar.HOUR_OF_DAY, 0);
                cal.set(Calendar.MINUTE, 0);
                cal.set(Calendar.SECOND, 0);
                cal.set(Calendar.MILLISECOND, 0);
                cal.add(Calendar.DAY_OF_MONTH, 1);
                long next = cal.getTimeInMillis();
                long end = Math.min(b, next);
                JSONArray arr = days.optJSONArray(key);
                if (arr == null) { arr = new JSONArray(); days.put(key, arr); }
                JSONArray pair = new JSONArray();
                pair.put(cur);
                pair.put(end);
                arr.put(pair);
                cur = end;
            } catch (Throwable e) { break; }
        }
    }
    static void nativeLogStart(Context ctx) {
        synchronized (XzKeepAliveService.class) {
            try {
                long now = System.currentTimeMillis();
                long prevOpen = prefs(ctx).getLong(KEY_NOPEN, 0L);
                long prevAlive = prefs(ctx).getLong(KEY_NALIVE, 0L);
                JSONObject days = nlogLoad(ctx);
                if (prevOpen > 0) {
                    long closeAt = prevAlive > 0 ? Math.min(prevAlive, now) : Math.min(now, prevOpen);
                    nlogAdd(days, prevOpen, closeAt);
                }
                nlogPrune(days);
                prefs(ctx).edit()
                    .putString(KEY_NLOG, days.toString())
                    .putLong(KEY_NOPEN, now)
                    .putLong(KEY_NALIVE, now)
                    .apply();
            } catch (Throwable ignored) {}
        }
    }
    static void nativeLogTouch(Context ctx) {
        synchronized (XzKeepAliveService.class) {
            try {
                long open = prefs(ctx).getLong(KEY_NOPEN, 0L);
                if (open > 0) prefs(ctx).edit().putLong(KEY_NALIVE, System.currentTimeMillis()).apply();
            } catch (Throwable ignored) {}
        }
    }
    static void nativeLogStop(Context ctx) {
        synchronized (XzKeepAliveService.class) {
            try {
                long open = prefs(ctx).getLong(KEY_NOPEN, 0L);
                if (open > 0) {
                    long now = System.currentTimeMillis();
                    JSONObject days = nlogLoad(ctx);
                    nlogAdd(days, open, now);
                    nlogPrune(days);
                    prefs(ctx).edit()
                        .putString(KEY_NLOG, days.toString())
                        .putLong(KEY_NOPEN, 0L)
                        .putLong(KEY_NALIVE, 0L)
                        .apply();
                }
            } catch (Throwable ignored) {}
        }
    }
    /** 近 7 天原生保活区间（JSON 字符串）；进行中的那段按 [open, 现在] 临时并入。 */
    static String nativeLogJson(Context ctx) {
        synchronized (XzKeepAliveService.class) {
            try {
                long now = System.currentTimeMillis();
                JSONObject days = nlogLoad(ctx);
                long open = prefs(ctx).getLong(KEY_NOPEN, 0L);
                long alive = prefs(ctx).getLong(KEY_NALIVE, 0L);
                if (open > 0) {
                    long end = running ? now : Math.max(open, alive);
                    nlogAdd(days, open, end);
                }
                nlogPrune(days);
                return days.toString();
            } catch (Throwable e) { return "{}"; }
        }
    }

    /* 用户意图的原生影子（网页 settings.keepAlive）。默认开＝跟出厂一致；
       只有网页明确关过才落 false，避免网页还没起来时 App 一进来就不守。 */
    static void setWanted(Context ctx, boolean on) {
        try {
            prefs(ctx).edit().putBoolean(KEY_WANTED, on).apply();
        } catch (Exception ignored) {}
    }

    static boolean isWanted(Context ctx) {
        try {
            return prefs(ctx).getBoolean(KEY_WANTED, true);
        } catch (Exception e) {
            return true;
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_ID_OLD) != null) {
            try { nm.deleteNotificationChannel(CHANNEL_ID_OLD); } catch (Exception ignored) {}
        }
        if (nm.getNotificationChannel(CHANNEL_ID_OLD2) != null) {
            try { nm.deleteNotificationChannel(CHANNEL_ID_OLD2); } catch (Exception ignored) {}
        }
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "序字卡后台守候",
                NotificationManager.IMPORTANCE_LOW   // 静默不响，但能在通知栏展开看到状态与快捷动作（2026-12-31）
        );
        ch.setDescription("显示本次守候时长与最近消息 · 可直接回一句 / 打开小窗");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    /* 进程刚起来的前 2.5 秒不真的起服务（2026-12-01，红米 K80 闪退）。
       Capacitor 在 `super.onCreate` 内部会回调一次 Activity.onNewIntent，网页的
       keepalive 也会在页面一加载就调过来——两路都会在最敏感的时刻起前台服务。
       这一刻 Activity 还没上屏，个别 ROM 会直接把进程带走；延后到首帧之后再起，
       功能一个不少。BOOT_AT 取类加载时刻，足够覆盖启动那一小段。 */
    private static final long BOOT_AT = android.os.SystemClock.elapsedRealtime();
    private static final long BOOT_DELAY = 2500;

    /* 起服务。Android 12+ 从后台调 startForegroundService 会抛
       ForegroundServiceStartNotAllowedException——这里吞掉并返回 false，
       真正的起法是把时机挪到 Activity 前台（MainActivity 的 onCreate/onNewIntent/onResume），
       见下面的 startIfWanted。 */
    static boolean start(Context ctx) {
        long age = android.os.SystemClock.elapsedRealtime() - BOOT_AT;
        if (age >= 0 && age < BOOT_DELAY) {
            final Context app = ctx.getApplicationContext();
            try {
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                    try { start(app); } catch (Throwable ignored) {}
                }, BOOT_DELAY - age);
            } catch (Throwable ignored) {}
            return true;
        }
        try {
            createChannel(ctx);
            Intent i = new Intent(ctx, XzKeepAliveService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(i);   // Android 8+ 必须走这个，且 Service 要在 5s 内 startForeground
            } else {
                ctx.startService(i);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** 前台入口专用：用户没关保活才拉，进程被杀后用户一回来就靠它重起。 */
    static boolean startIfWanted(Context ctx) {
        if (!isWanted(ctx)) return false;
        return start(ctx);
    }

    static void stop(Context ctx) {
        XzLog.trace("keepAliveService.stop（网页侧收的）");
        running = false;
        try { nativeLogStop(ctx); } catch (Throwable ignored) {}
        setSince(ctx, 0L);
        /* 用户主动关掉：两条内部闹钟一起撤，别留着空转（心跳醒来见 wanted=false 也会自己停，
           但先撤干净更省电）。 */
        XzQuickActionReceiver.cancelHeartbeat(ctx);
        ctx.stopService(new Intent(ctx, XzKeepAliveService.class));
    }

    /* 清单声明了 foregroundServiceType="specialUse"，targetSdk 35 上必须显式传类型：
       API 34+ 用 SPECIAL_USE，API 29~33 传 0（那几档还不认这个常量），29 以下只能两参。
       ⚠ 失败不能只把 running 归位：startForegroundService 已经欠着系统一次
       startForeground，5 秒内不补上，系统会往主线程抛
       ForegroundServiceDidNotStartInTimeException —— 那是一条无法 catch 的进程级崩溃，
       在国产 ROM 上表现就是「过几秒自己闪退」。所以失败时立刻 stopSelf() 把这次
       前台请求作废；网页侧读到 running=false 会按「没起来」处理，功能降级但不崩。 */
    private boolean startForegroundCompat(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, n, 0);
            } else {
                startForeground(NOTIF_ID, n);
            }
            XzLog.mark("keepAlive.startForeground 成功");
            return true;
        } catch (Throwable e) {
            running = false;
            XzLog.mark("keepAlive.startForeground 失败: " + e);
            try { stopSelf(); } catch (Throwable ignored) {}
            return false;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        /* trace 不止 mark：进程被杀、服务被 ROM 停掉都不走 Java 异常，
           文件里没有这行＝服务当时就不在——后台保活失效时先看这里。 */
        XzLog.trace("keepAliveService.onCreate");
        inst = this;
        running = true;
        /* 服务真正起这一刻落真实钟点：这是「今天保活时段」每一段的起点，
           也用来认出「同一场连续保活」——网页不会凭页面计时猜。 */
        setSince(this, System.currentTimeMillis());
        try { nativeLogStart(this); } catch (Throwable ignored) {}
        createChannel(this);
        startForegroundCompat(buildNotification());
        lastNotifSig = notifSig(this);
        try { ui.removeCallbacks(tick); ui.postDelayed(tick, 300000); } catch (Throwable ignored) {}
        /* 心跳从这里武装（2026-12-04）：服务只要起来过，15 分钟一拍就自己续上；
           进程之后被收走也不影响——闹钟在系统里，下一拍会把探活重新跑一遍。 */
        try { XzQuickActionReceiver.ensureHeartbeat(this); } catch (Throwable ignored) {}
        /* 亮屏/解锁补一拍（2026-12-04）：被 ROM 压住的心跳，用户拿起手机那一刻
           先把过点的话补上，不用再等下一拍 15 分钟。WebView 不在就什么都不做。 */
        try {
            screenRx = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) {
                    try {
                        XzLog.trace("screen.on " + (i == null ? "" : i.getAction()));
                        if (XzBridge.hasWeb()) XzBridge.wake(XzKeepAliveService.this, "tick", "");
                    } catch (Throwable ignored) {}
                }
            };
            IntentFilter f = new IntentFilter();
            f.addAction(Intent.ACTION_SCREEN_ON);
            f.addAction(Intent.ACTION_USER_PRESENT);
            registerReceiver(screenRx, f);
        } catch (Throwable e) { XzLog.trace("screenRx 挂载失败: " + e); }
    }

    private BroadcastReceiver screenRx = null;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        running = true;
        try { nativeLogTouch(this); } catch (Throwable ignored) {}
        createChannel(this);
        startForegroundCompat(buildNotification());
        lastNotifSig = notifSig(this);
        try { XzQuickActionReceiver.ensureHeartbeat(this); } catch (Throwable ignored) {}
        return START_STICKY;   // 系统资源紧张杀掉后，有条件时自己起来
    }

    private static final String KEY_BAR_CID = "bar_cid";
    private static final String KEY_BAR_NAME = "bar_name";
    private static final String KEY_BAR_LAST = "bar_last";
    private static final String KEY_BAR_UNREAD = "bar_unread";
    private static final String KEY_BAR_NIGHT = "bar_night";
    private static final String KEY_BAR_AT = "bar_at";

    /* 常驻通知快捷条的内容由网页经 MainActivity.keepBar 推上来（2026-12-31）：
       cid/name/last/unread/night 存在 prefs 里，服务与磁贴都读这一份。 */
    static void setBar(Context ctx, String cid, String name, String last, int unread, boolean night) {
        try {
            prefs(ctx).edit()
                .putString(KEY_BAR_CID, cid == null ? "" : cid)
                .putString(KEY_BAR_NAME, name == null ? "" : name)
                .putString(KEY_BAR_LAST, last == null ? "" : last)
                .putInt(KEY_BAR_UNREAD, Math.max(0, unread))
                .putBoolean(KEY_BAR_NIGHT, night)
                .putLong(KEY_BAR_AT, System.currentTimeMillis())
                .apply();
        } catch (Throwable ignored) {}
        refresh(ctx);
    }
    static String barCid(Context ctx) { try { return prefs(ctx).getString(KEY_BAR_CID, ""); } catch (Throwable e) { return ""; } }
    static String barName(Context ctx) { try { return prefs(ctx).getString(KEY_BAR_NAME, ""); } catch (Throwable e) { return ""; } }
    static String barLast(Context ctx) { try { return prefs(ctx).getString(KEY_BAR_LAST, ""); } catch (Throwable e) { return ""; } }
    static int barUnread(Context ctx) { try { return prefs(ctx).getInt(KEY_BAR_UNREAD, 0); } catch (Throwable e) { return 0; } }
    static boolean barNight(Context ctx) { try { return prefs(ctx).getBoolean(KEY_BAR_NIGHT, false); } catch (Throwable e) { return false; } }

    private static volatile XzKeepAliveService inst;
    /* 上一次真正 notify 出去的正文签名：内容没变就跳过重建（2027-01-01）。 */
    private static volatile String lastNotifSig = "";
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            try { nativeLogTouch(XzKeepAliveService.this); } catch (Throwable ignored) {}
            /* 每秒级的「已守时长」交给系统 chronometer 自己走；这里只在正文真变时 notify，
               心跳从 60 秒降到 5 分钟（原生日志区间按 [open, alive] 合并，粒度够用且少 4/5 次唤醒）。 */
            updateNotification();
            try { ui.postDelayed(this, 300000); } catch (Throwable ignored) {}
        }
    };

    static void refresh(Context ctx) {
        final XzKeepAliveService s = inst;
        if (s == null) return;
        try { s.ui.post(s::updateNotification); } catch (Throwable ignored) {}
    }

    /* 通知正文签名：cid/name/last + 最近一句是否已过 24 小时 + 本次守候起点。
       时长不进来（走 chronometer），所以没新消息时签名不变、不触发 nm.notify。 */
    private static String notifSig(Context ctx) {
        String cid = barCid(ctx), name = barName(ctx), last = barLast(ctx);
        long at = System.currentTimeMillis();
        try { at = prefs(ctx).getLong(KEY_BAR_AT, at); } catch (Throwable ignored) {}
        boolean live = !last.isEmpty() && System.currentTimeMillis() - at < 24L * 60 * 60 * 1000;
        return cid + "|" + name + "|" + last + "|" + (live ? "1" : "0") + "|" + since(ctx);
    }

    private void updateNotification() {
        if (!running) return;
        try {
            String sig = notifSig(this);
            if (sig.equals(lastNotifSig)) return;
            lastNotifSig = sig;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, buildNotification());
        } catch (Throwable ignored) {}
    }

    private static String fmtSince(long ms) {
        long mins = Math.max(0, ms / 60000L);
        if (mins < 1) return "不到 1 分钟";
        long h = mins / 60, m = mins % 60;
        if (h > 0) return h + " 小时" + (m > 0 ? " " + m + " 分" : "");
        return m + " 分钟";
    }

    private NotificationCompat.Action keepReplyAction(String cid) {
        Intent i = new Intent(this, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ACTION");
        i.putExtra(XzNotifier.EXTRA_CID, cid);
        i.putExtra(XzNotifier.EXTRA_NID, 0);
        i.putExtra(XzNotifier.EXTRA_OP, XzNotifier.OP_REPLY);
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) f |= PendingIntent.FLAG_MUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(this, 920011, i, f);
        RemoteInput ri = new RemoteInput.Builder(XzNotifier.KEY_REPLY).setLabel("回一句").build();
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_notify, "回一句", pi)
            .addRemoteInput(ri).setAllowGeneratedReplies(true).build();
    }

    private NotificationCompat.Action keepSimpleAction(String cid, String op, String title, int code) {
        Intent i = new Intent(this, XzQuickActionReceiver.class);
        i.setAction("com.xuzika.app.QUICK_ACTION");
        i.putExtra(XzNotifier.EXTRA_CID, cid);
        i.putExtra(XzNotifier.EXTRA_NID, 0);
        i.putExtra(XzNotifier.EXTRA_OP, op);
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(this, code, i, f);
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_notify, title, pi).build();
    }

    private Notification buildNotification() {
        String cid = barCid(this);
        String name = barName(this);
        String last = barLast(this);
        long at = System.currentTimeMillis();
        try { at = prefs(this).getLong(KEY_BAR_AT, at); } catch (Throwable ignored) {}
        long sinceMs = since(this);
        /* 2027-01-01：时长不再塞进标题每分钟重写（那样通知栏每秒/每分都要 nm.notify 一次），
           改用系统 chronometer（setUsesChronometer + setWhen(since)），系统自己走秒；
           标题只留固定「本次已守」。fmtSince 留给不支持 chronometer 的兜底/旧文案参考。 */
        String title = sinceMs > 0 ? "序字卡正在后台守着 · 本次已守" : "序字卡正在后台守着";
        String text;
        if (!last.isEmpty() && System.currentTimeMillis() - at < 24L * 60 * 60 * 1000) {
            if (name.isEmpty()) name = "TA";
            text = name + "：" + (last.length() > 40 ? last.substring(0, 40) + "…" : last);
        } else {
            text = "TA 回话时会通知你 · 点这里回聊天";
        }
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (!cid.isEmpty()) open.putExtra(XzNotifier.EXTRA_CID, cid);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(pi)
                .setShowWhen(sinceMs > 0)
                .setWhen(sinceMs > 0 ? sinceMs : System.currentTimeMillis())
                .setUsesChronometer(sinceMs > 0)
                .setOnlyAlertOnce(true)
                .setOngoing(true)          // 不能右滑划掉
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (!cid.isEmpty()) {
            b.addAction(keepReplyAction(cid));
            b.addAction(keepSimpleAction(cid, XzNotifier.OP_FLOAT, "小窗", 920012));
            b.addAction(keepSimpleAction(cid, XzNotifier.OP_POKE, "拍一拍", 920013));
        }
        return b.build();
    }

    @Override
    public void onDestroy() {
        /* 被系统/ROM 收掉也会走到这里：文件里 stop 行在前＝网页主动收，
           只有这一行没有 stop 行＝被系统拿走的（诊断后台保活用）。 */
        XzLog.trace("keepAliveService.onDestroy");
        running = false;
        inst = null;
        try { nativeLogStop(this); } catch (Throwable ignored) {}
        try { ui.removeCallbacks(tick); } catch (Throwable ignored) {}
        setSince(this, 0L);
        try { if (screenRx != null) unregisterReceiver(screenRx); } catch (Throwable ignored) {}
        screenRx = null;
        /* 用户没关（wanted 还是 true）＝这次是被系统收掉的：3 秒后补一枪，
           能重新拉起就继续守，拉不起来也有心跳那条链兜着。 */
        try { if (isWanted(this)) XzQuickActionReceiver.armRevive(this, "service.onDestroy"); }
        catch (Throwable ignored) {}
        super.onDestroy();
    }

    /* 用户从最近任务里划掉：国产 ROM 上 START_STICKY 不一定兑现，
       这里主动排一枪自愈闹钟（不搞互相拉起，只补自己这一下）。 */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        XzLog.trace("keepAliveService.onTaskRemoved");
        try { XzQuickActionReceiver.armRevive(this, "taskRemoved"); } catch (Throwable ignored) {}
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

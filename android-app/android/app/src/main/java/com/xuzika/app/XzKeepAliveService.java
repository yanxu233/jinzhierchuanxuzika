package com.xuzika.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

/**
 * 前台 Service：一条不能划掉的常驻通知，让系统把 WebView 进程当成「用户正在用」。
 *
 * 这是国产 ROM 上唯一合规且稳定的保活姿势——不搞自启动、不搞互相拉起、
 * 不藏进程；代价就是通知栏永远有一条「序字卡正在后台守着」。
 * Web 侧 js/keepalive.js 的静音音频照旧（它保的是 JS timer），两条路互补。
 */
public class XzKeepAliveService extends Service {

    public static final String CHANNEL_ID = "xuzika_keepalive";
    private static final int NOTIF_ID = 20261122;

    /** 进程内判据，够用：进程被杀这个 boolean 也跟着没，重启后 Service 自己会再置 true。 */
    static volatile boolean running = false;

    static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "序字卡后台守候",
                NotificationManager.IMPORTANCE_LOW   // 静默、不响、不震动，但常驻
        );
        ch.setDescription("让 TA 的回话在后台照常到达");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    static void start(Context ctx) {
        createChannel(ctx);
        Intent i = new Intent(ctx, XzKeepAliveService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(i);   // Android 8+ 必须走这个，且 Service 要在 5s 内 startForeground
        } else {
            ctx.startService(i);
        }
    }

    static void stop(Context ctx) {
        running = false;
        ctx.stopService(new Intent(ctx, XzKeepAliveService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        createChannel(this);
        startForeground(NOTIF_ID, buildNotification());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        running = true;
        createChannel(this);
        startForeground(NOTIF_ID, buildNotification());
        return START_STICKY;   // 系统资源紧张杀掉后，有条件时自己起来
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, flags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setContentTitle("序字卡正在后台守着")
                .setContentText("TA 回话时会通知你 · 点这里回聊天")
                .setContentIntent(pi)
                .setOngoing(true)          // 不能右滑划掉
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

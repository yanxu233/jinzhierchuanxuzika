package com.xuzika.app;

import android.app.Application;

/**
 * 进程入口：装一枚默认异常处理器，并把「这次启动走到哪一步」逐行落盘。
 *
 * 用户报「打开就闪退」时，手机上的 logcat 拿不到；这一层保证：
 *   · Java 异常 → 立即写「下载/序字卡-崩溃-*.txt」（含堆栈＋最近的面包屑）；
 *   · 进程被系统杀掉 / WebView 渲染进程崩掉（不走 Java 异常）→ 下一次启动时
 *     把上一次的 `files/boot/trace.txt` 导成「下载/序字卡-上次启动-*.txt」，
 *     最后一行就是它死之前做的最后一件事。
 *
 * ⚠ 这里只做登记，不做任何业务初始化：Application.onCreate 比 Activity 更早，
 * 在这里抛异常等于每个版本都起不来。全部 try/catch 包住，链回系统原处理器。
 */
public class XzApp extends Application {

    /** 连续「没走到 onResume」的启动次数；MainActivity 用它决定要不要跳过保活服务。 */
    static volatile int badBoots = 0;

    /** 网页校准后的 textZoom（百分比）；-1＝还没校过，浮窗 WebView 不要动（2026-12-03）。
        手机「字体大小」会被 WebView 乘进网页，主页面用探针量出倍率后经
        XZAndroid.setWebTextZoom 写回这里，浮窗页（另一个 WebView）跟着用同一个值。 */
    static volatile int textZoomPct = -1;

    @Override
    public void onCreate() {
        super.onCreate();
        try { badBoots = XzLog.startBoot(this); } catch (Throwable ignored) {}
        try {
            final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
                try { XzLog.crash(XzApp.this, t, e); } catch (Throwable ignored) {}
                if (prev != null) prev.uncaughtException(t, e);
            });
        } catch (Throwable ignored) {}
    }

    /* 内存压力（2027-01-01）：原来没有任何 onTrimMemory 处理，回到前台 park 着的浮窗
       WebView 会一直占几十 MB。系统报内存紧/RUNNING_LOW 或更深时，把停驻的浮窗树丢掉，
       下次切出去按需重建（只牺牲一次浮窗首开速度，不丢数据）。UI_HIDDEN 不碰——
       那是每次切后台都会来的，不能把「秒开」优化白白抵消。 */
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        try {
            /* ⚠ 别写成 level >= TRIM_MEMORY_RUNNING_LOW（10）就完了：TRIM_MEMORY_UI_HIDDEN＝20、
               BACKGROUND＝40、MODERATE＝60、COMPLETE＝80 都大于 10，每次切后台的
               TRIM_MEMORY_UI_HIDDEN 会把刚停驻（parked）的浮窗 WebView 一起拆掉——
               收球态的回话钟随浮窗页销毁、后台消息/系统通知全停（用户：「有圆形小框时
               收不到后台通知弹窗」，2027-01-02 回归）。只认真内存压力三档 + 真正被缓存的
               后台三档，UI_HIDDEN 一律不碰。 */
            final int TRIM_UI_HIDDEN = android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN;
            final int TRIM_BG = android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND;
            boolean runningLow = level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
                && level < TRIM_UI_HIDDEN;
            boolean cached = level >= TRIM_BG;
            if (runningLow || cached) {
                XzChatFloat.onTrimMemory(level);
            }
        } catch (Throwable ignored) {}
    }
}

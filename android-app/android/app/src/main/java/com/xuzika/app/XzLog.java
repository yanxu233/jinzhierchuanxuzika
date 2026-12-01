package com.xuzika.app;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.Locale;

/**
 * 壳里的「黑匣子」：记一串最近发生了什么，崩溃时把上下文一起落成文件。
 *
 * 为什么要有它：红米 K80 上「打开就闪退」这类报障，只靠猜代码猜不出来——原生日志
 * 在手机上拿不到 logcat。这里做三件事：
 *   1. mark()：关键节点记一条带毫秒的面包屑，进程内环形缓冲，最多 120 条；
 *   2. trace()：跟 mark 一样记，但**同时逐行追加到私有目录的 boot/trace.txt**。
 *      进程被系统杀掉、WebView 渲染进程崩掉这类情况不会走 Java 异常处理器，
 *      只有这条轨迹能说明「死在哪一步」；
 *   3. 每次启动把上一次的 trace 判一次成败：没走到 onResume 就算异常启动，
 *      下次启动时把上一份轨迹导进「下载/序字卡-上次启动-时间.txt」并累计 bad 次数。
 *      bad 次数 ≥ 2 时 MainActivity 会临时跳过保活服务（最可疑的一步），
 *      让 App 至少能起来；起来了用户就能把日志发出来。
 *
 * 崩溃（Java 异常）仍走 crash()：写「下载/序字卡-崩溃-时间.txt」＋私有目录副本。
 */
final class XzLog {

    private static final String TAG = "XzLog";
    private static final int MAX = 120;
    private static final ArrayDeque<String> RING = new ArrayDeque<>(MAX);
    private static final SimpleDateFormat TS =
        new SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US);
    private static final Charset UTF8 = Charset.forName("UTF-8");

    private static final String PREFS = "xzk_boot";
    private static final String KEY_OK = "ok";
    private static final String KEY_BAD = "bad";
    private static final String TRACE_DIR = "boot";
    private static final String TRACE_NAME = "trace.txt";

    private static File traceFile;
    private static final Object W_LOCK = new Object();

    private XzLog() {}

    static synchronized void mark(String what) {
        try {
            RING.addLast(TS.format(new Date()) + "  " + what);
            while (RING.size() > MAX) RING.removeFirst();
        } catch (Throwable ignored) {}
    }

    /** 记一条，并同步落进轨迹文件（进程横死时这是唯一的物证）。 */
    static void trace(String what) {
        mark(what);
        appendFile(TS.format(new Date()) + "  " + what + "\n");
    }

    /**
     * Application.onCreate 里调：判断上一次启动是否走完，决定要不要导出上一份轨迹。
     * @return 连续异常启动次数（本次之前）
     */
    static int startBoot(Context ctx) {
        int bad = 0;
        try {
            SharedPreferences p = bootPrefs(ctx);
            boolean prevOk = p.getBoolean(KEY_OK, true);
            File dir = new File(ctx.getFilesDir(), TRACE_DIR);
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, TRACE_NAME);
            /* ⚠ 后台进程（闹钟广播、通知按钮、BOOT_COMPLETED）也会启动 Application，
               但永远不会走到 onResume——不能把它们算成「异常启动」。
               判据：上一次轨迹里**根本没有 MainActivity** 就当它是后台进程。
               ⚠ 但后台进程**也不能把计数清零**：真机上「启动即被杀」往往夹着几发后台唤醒，
               一清零自愈永远等不到第二次异常（本次修的就是这个）。
               所以后台进程只保留原有 bad，不动它。 */
            boolean hadActivity = false;
            if (!prevOk && f.exists() && f.length() > 0) {
                hadActivity = traceContains(f, "MainActivity.onCreate");
            }
            bad = p.getInt(KEY_BAD, 0);
            if (!prevOk && hadActivity) bad = Math.min(bad + 1, 99);
            else if (prevOk) bad = 0;
            /* 其余情况（!prevOk && !hadActivity）＝后台进程：bad 原样保留。 */
            p.edit().putBoolean(KEY_OK, false).putInt(KEY_BAD, bad).apply();
            if (!prevOk && hadActivity) dumpToDownloads(ctx, f, "上次启动");
            if (f.exists()) f.delete();
            traceFile = f;
            /* 公开轨迹：先建「下载」里那一份，再写第一行（App 一闪就关也留得下）。 */
            try { pubBegin(ctx); } catch (Throwable ignored) {}
            appendFile("===== 启动 " + TS.format(new Date()) + " · bad=" + bad + " =====\n");
            trace("Application.onCreate");
        } catch (Throwable e) {
            traceFile = null;
        }
        return bad;
    }

    private static boolean traceContains(File f, String needle) {
        try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
            byte[] buf = new byte[8192];
            StringBuilder sb = new StringBuilder();
            int n;
            while ((n = in.read(buf)) > 0) {
                sb.append(new String(buf, 0, n, UTF8));
                if (sb.indexOf(needle) >= 0) return true;
                if (sb.length() > 65536) break;   /* 只看开头，轨迹文件不会太大 */
            }
            return sb.indexOf(needle) >= 0;
        } catch (Throwable e) {
            return false;
        }
    }

    /** Activity 真正回到前台（onResume 走完）＝这一次启动算成功。 */
    static void markOk(Context ctx) {
        try {
            bootPrefs(ctx).edit().putBoolean(KEY_OK, true).putInt(KEY_BAD, 0).apply();
            /* ⚠ 进程内那份也要归零（2026-12-01）：启动梯子读的是 XzApp.badBoots（进程内快照），
               原来只清 prefs，于是「这次启动已经成功」之后，整个进程里 startKeepNow()
               仍按坏启动数 ≥2 拒绝拉起保活——人一切到后台进程就被回收，系统小窗跟着没掉。
               清零之后，下一次 onResume 的 scheduleKeepAlive 才拉得起来。 */
            XzApp.badBoots = 0;
            trace("启动成功（onResume 完成）");
        } catch (Throwable ignored) {}
    }

    /** 崩溃/渲染进程死亡时把这次的轨迹也导一份到「下载」，用户随手就能发。 */
    static void dumpBoot(Context ctx, String tag) {
        File f = traceFile;
        if (f == null || !f.exists()) return;
        dumpToDownloads(ctx, f, tag);
    }

    private static SharedPreferences bootPrefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /* ---------------- 公开启动轨迹（2026-11-30） ----------------
       K80 上「根本进不去」，私有目录里的 trace 用户拿不到。这里把每一行同步镜像到
       「下载/序字卡-启动-时间.txt」：App 一闪就关也没关系，文件已经落盘，用户直接发。
       Q+ 走 MediaStore（免权限）；Q 以下退回应用外部目录（同样不需要权限）。
       ⚠ 每一行都要真的落盘（open/close），不能只在内存里攒——进程被杀时内存跟着没。 */
    private static final String PUB_PREFIX = "启动";
    private static Context appCtx;
    private static Uri pubUri;
    private static File pubFile;

    private static void pubBegin(Context ctx) {
        appCtx = ctx.getApplicationContext();
        pubUri = null;
        pubFile = null;
        String name = fileName(PUB_PREFIX);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                cv.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
                pubUri = appCtx.getContentResolver().insert(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            } catch (Throwable ignored) { pubUri = null; }
        }
        if (pubUri == null) {
            try {
                File dir = appCtx.getExternalFilesDir(null);
                if (dir != null) {
                    if (!dir.exists()) dir.mkdirs();
                    pubFile = new File(dir, name);
                }
            } catch (Throwable ignored) {}
        }
    }

    private static void pubAppend(String line) {
        if (appCtx == null) return;
        byte[] bytes = line.getBytes(UTF8);
        if (pubUri != null) {
            try (OutputStream os = appCtx.getContentResolver().openOutputStream(pubUri, "wa")) {
                if (os != null) { os.write(bytes); os.flush(); }
                return;
            } catch (Throwable ignored) {}
        }
        if (pubFile != null) {
            try (FileOutputStream o = new FileOutputStream(pubFile, true)) {
                o.write(bytes);
                o.flush();
            } catch (Throwable ignored) {}
        }
    }

    private static void appendFile(String line) {
        File f = traceFile;
        if (f != null) {
            synchronized (W_LOCK) {
                try (FileOutputStream o = new FileOutputStream(f, true)) {
                    o.write(line.getBytes(UTF8));
                    o.flush();
                } catch (Throwable ignored) {}
            }
        }
        try { pubAppend(line); } catch (Throwable ignored) {}
    }

    private static String breadcrumbs() {
        StringBuilder sb = new StringBuilder();
        synchronized (XzLog.class) {
            for (String s : RING) sb.append(s).append('\n');
        }
        return sb.toString();
    }

    /** 崩溃入口：尽量同步写完，再交回系统原来的处理器（让它照常杀进程/弹报错）。 */
    static void crash(Context ctx, Thread t, Throwable e) {
        String body = report(ctx, t, e);
        try { Log.e(TAG, body); } catch (Throwable ignored) {}
        try {
            File dir = new File(ctx.getFilesDir(), "crash");
            if (dir.exists() || dir.mkdirs()) {
                File f = new File(dir, fileName("崩溃"));
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(body.getBytes(UTF8)); }
            }
        } catch (Throwable ignored) {}
        try { writeDownloads(ctx, fileName("崩溃"), body); } catch (Throwable ignored) {}
        try { dumpBoot(ctx, "崩溃"); } catch (Throwable ignored) {}
    }

    private static String report(Context ctx, Thread t, Throwable e) {
        StringBuilder sb = new StringBuilder();
        sb.append("序字卡 · 崩溃日志\n");
        sb.append("时间: ").append(TS.format(new Date())).append('\n');
        try {
            sb.append("版本: ").append(ctx.getPackageManager()
                .getPackageInfo(ctx.getPackageName(), 0).versionName).append('\n');
        } catch (Throwable ignored) {}
        sb.append("设备: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL)
          .append(" · Android ").append(Build.VERSION.RELEASE)
          .append(" (SDK ").append(Build.VERSION.SDK_INT).append(")\n");
        try { sb.append("WebView: ").append(android.webkit.WebView.getCurrentWebViewPackage()).append('\n'); }
        catch (Throwable ignored) {}
        sb.append("线程: ").append(t == null ? "?" : t.getName()).append('\n');
        sb.append("\n--- 堆栈 ---\n");
        sb.append(Log.getStackTraceString(e)).append('\n');
        sb.append("\n--- 最近发生了什么 ---\n");
        sb.append(breadcrumbs());
        return sb.toString();
    }

    private static String fileName(String kind) {
        return "序字卡-" + kind + "-" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US)
            .format(new Date()) + ".txt";
    }

    /** 先把轨迹读进内存，再丢给后台线程写「下载」——调用方随后可能就删掉源文件。 */
    private static void dumpToDownloads(Context ctx, File src, String tag) {
        final String body;
        try {
            StringBuilder sb = new StringBuilder();
            sb.append("序字卡 · 启动轨迹（").append(tag).append("）\n");
            try (java.io.FileInputStream in = new java.io.FileInputStream(src)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) sb.append(new String(buf, 0, n, UTF8));
            }
            body = sb.toString();
        } catch (Throwable e) {
            return;
        }
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try { writeDownloads(app, fileName("上次启动"), body); } catch (Throwable ignored) {}
        }, "xz-dump").start();
    }

    private static void writeDownloads(Context ctx, String name, String body) {
        byte[] bytes = body.getBytes(UTF8);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            cv.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = ctx.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) return;
            try (OutputStream os = ctx.getContentResolver().openOutputStream(uri)) {
                if (os == null) { ctx.getContentResolver().delete(uri, null, null); return; }
                os.write(bytes);
                os.flush();
            } catch (Throwable ex) {
                try { ctx.getContentResolver().delete(uri, null, null); } catch (Throwable ignored) {}
                return;
            }
            cv.clear();
            cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
            try { ctx.getContentResolver().update(uri, cv, null, null); } catch (Throwable ignored) {}
            return;
        }
        try {
            File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (!dir.exists() && !dir.mkdirs()) return;
            try (FileOutputStream o = new FileOutputStream(new File(dir, name))) { o.write(bytes); }
        } catch (Throwable ignored) {}
    }
}

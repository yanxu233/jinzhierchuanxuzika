package com.xuzika.app;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.drawable.Icon;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

import androidx.core.graphics.Insets;
import androidx.core.view.DisplayCutoutCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.capacitorjs.plugins.localnotifications.LocalNotificationsPlugin;
import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

/**
 * 序字卡安卓壳。
 *
 * 插件注册必须放在 super.onCreate() 之前：BridgeActivity.onCreate() 里会
 * bridgeBuilder...create() 真正建桥，晚注册的插件进不了这一次的桥。
 *
 * - LocalNotifications：系统通知渠道 / 权限 / 发通知（@capacitor/local-notifications）
 * - XzKeepAlive：前台 Service 常驻通知，给 WebView 进程保活
 */
public class MainActivity extends BridgeActivity {

    private static final String APK_PREFS = "xzk_apk";
    private static final String KEY_STATUS_BAR_SHOWN = "status_bar_shown";
    private static final int REQ_RINGTONE = 4101;
    private String pendingRingtoneCid = "";

    /* 通知栏「回一句」/ 长按图标快捷方式 / 系统分享带进来的入口。
       MainActivity 只做搬运：等 XZ 就绪后交给网页既有判定。 */
    static final String EXTRA_REPLY_TEXT = "xzk_reply_text";
    static final String EXTRA_ROUTE = "xzk_route";
    static final String EXTRA_COMPOSE = "xzk_compose";

    private WebView webView;
    /* 悬浮小窗里的语音播放/其它原生按钮要回网页执行；这里留一个静态出口。 */
    private static MainActivity inst;
    private volatile boolean statusBarShown = false;
    private volatile int safeTopPx = 0;
    private volatile int barColor = 0xFFF1F2F2;
    /* 两次渲染进程崩溃的间隔判据：20 秒内再崩就只收日志、不自动重开，防止重启循环。 */
    private static long lastRendererDeathAt = 0;
    /* 这次启动进了自愈梯子的哪一档（见 onCreate 的安全模式注释）；只给信息诊断读。 */
    private static volatile boolean safeModeRender = false;
    private static volatile boolean safeModeNoBridge = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        XzLog.trace("MainActivity.onCreate 进入");
        registerPlugin(LocalNotificationsPlugin.class);
        registerPlugin(XzKeepAlivePlugin.class);
        super.onCreate(savedInstanceState);
        XzLog.trace("MainActivity.onCreate super 完成");
        statusBarShown = getSharedPreferences(APK_PREFS, MODE_PRIVATE)
            .getBoolean(KEY_STATUS_BAR_SHOWN, false);

        /* 系统栏与安全区（2026-12-01）：整段兜住。这一块是 super.onCreate 之后
           唯一还没包 try/catch 的启动代码（其余每块都有自己的兜底），
           个别 ROM 上换边到边/透明状态栏时抛一下就整页崩，不值得。失败只是少让位。 */
        try {
            Window window = getWindow();
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            window.getDecorView().setBackgroundColor(barColor);

            View content = findViewById(android.R.id.content);
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
                /* inset 回调跑在 UI 线程的布局分发里：这里抛出去就是整页崩。
                   量状态栏高度属于「取系统内部资源」，个别 ROM 上名目不同就会返回 0；
                   所以整段兜住，失败只记一条，不能让一个装饰问题带走整个 App。 */
                try {
                    Insets boxes = insets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    v.setPadding(boxes.left, statusBarShown ? boxes.top : 0, boxes.right, boxes.bottom);
                    updateSafeTop(insets);
                    /* 状态栏显隐时 safeTopPx 可能不变，但 WebView 的顶部 padding 已变；
                       必须等这次 inset 真正落到 content 后再通知网页，避免先归零/先让位一帧。 */
                    postWebPaint();
                } catch (Throwable e) {
                    XzLog.mark("insets 回调异常: " + e);
                }
                return insets;
            });
        } catch (Throwable e) {
            XzLog.trace("系统栏初始化异常: " + e);
        }

        applySystemBars();
        XzLog.trace("applySystemBars 完成");
        inst = this;
        webView = getBridge() != null ? getBridge().getWebView() : null;
        XzLog.trace("webView " + (webView == null ? "为 null" : "已取得"));
        /* 自愈梯子（2026-11-30，红米 K80 反复「打开就闪退」）：
           连续两次没走到 onResume 就算环境有问题，逐级降级，先让 App 能起来，
           起来之后用户能在 设置 → 信息诊断 里把现场导出来。
             bad≥2：WebView 改软件渲染（绕开 GPU 合成）+ 不启前台服务（见下面 keepAlive 分支）
             bad≥3：再跳过原生桥（XZAndroid / 返回键 / 待发补投），网页照常跑，只是没有原生能力
           ⚠ 只要启动成功一次（markOk）计数就归零，下一拍恢复完整功能。 */
        final boolean safeRender = XzApp.badBoots >= 2;
        final boolean safeNoBridge = XzApp.badBoots >= 3;
        /* 这一次启动到底进了哪一档（markOk 会把 badBoots 清零，事后问不出来）：
           信息诊断那一节要如实说「小窗/通知为什么都不动了」。 */
        safeModeRender = safeRender;
        safeModeNoBridge = safeNoBridge;
        if (webView != null && safeRender) {
            try {
                webView.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
                XzLog.trace("安全模式：WebView 改软件渲染（bad=" + XzApp.badBoots + "）");
            } catch (Throwable e) { XzLog.trace("安全模式：软件渲染失败 " + e); }
        }
        if (webView != null && !safeNoBridge) {
            /* 这一整段都包住：addJavascriptInterface/attach/BackNav 任一抛异常
               都会在 onCreate 里把整个 App 带走，而它们都不是「没有就不能用页面」的东西。 */
            try {
                webView.addJavascriptInterface(new XzAndroidBridge(), "XZAndroid");
                XzLog.trace("addJavascriptInterface 完成");
            } catch (Throwable e) { XzLog.trace("addJavascriptInterface 异常: " + e); }
            /* 点按不再冒系统自绘的焦点高亮（2026-11-28 用户报「点击全站按钮外框有黑色墨环」）。
               Android WebView 会把拿到焦点的元素圈一圈高亮（黑/深色圆角环），如果是
               WebView 自己画的那一层，CSS 写 outline 不一定压得住。这一格是官方给的
               总闸，但它不在公开 SDK 里（android.jar 的 WebSettings 没有这个符号，
               直接调用编译不过），只能反射；被 hidden-API 策略挡掉时抛异常，静默跳过，
               兜底仍是 muse-views.css v157 那条 `outline:none!important`。 */
            try {
                android.webkit.WebSettings ws = webView.getSettings();
                java.lang.reflect.Method m = android.webkit.WebSettings.class
                    .getMethod("setDefaultFocusHighlightEnabled", boolean.class);
                m.invoke(ws, false);
            } catch (Exception ignored) {}
            /* 开屏寄语自动念（2026-12-01，用户「我是要自动播放语音」）：
               WebView 默认「媒体播放要用户手势」，冷启动开屏没有手势，
               每日寄语的自动朗读会被拦。这里明说免手势——网页侧自己有
               静音总闸（guardAudio）与「被拦留喇叭」的兜底，不会乱出声。 */
            try {
                webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
                XzLog.trace("webview autoplay 免手势");
            } catch (Throwable e) { XzLog.trace("autoplay 设置异常: " + e); }
            try { XzBridge.attach(webView); XzLog.trace("bridge.attach 完成"); }
            catch (Throwable e) { XzLog.trace("bridge.attach 异常: " + e); }
            /* 通知栏回话落在进程死掉的那段时间里：等 XZ 挂上再补（三拍足够覆盖冷启动，
               onResume 还会再补一次；送去成功的条目当场从队列删）。 */
            for (long d : new long[]{800, 2200, 5000}) {
                webView.postDelayed(() -> {
                    try { XzBridge.flush(MainActivity.this); } catch (Throwable ignored) {}
                }, d);
            }
            /* 返回键／侧滑返回：网页报「还有没有可撤的层」，原生按层撤；
               撤到聊天桌面才双击收后台，不再一滑就 finish 整个应用。 */
            try { XzBackNav.register(webView); XzLog.trace("backNav.register 完成"); }
            catch (Throwable e) { XzLog.trace("backNav.register 异常: " + e); }
            installRendererGuard();
            webView.setOnLongClickListener(v -> {
                WebView.HitTestResult hit = webView.getHitTestResult();
                int type = hit == null ? WebView.HitTestResult.UNKNOWN_TYPE : hit.getType();
                return type == WebView.HitTestResult.IMAGE_TYPE
                    || type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE;
            });
        }
        if (webView != null && safeNoBridge) XzLog.trace("安全模式：跳过原生桥（bad=" + XzApp.badBoots + "）");
        /* 冷启动点通知进来的那一位：网页这会儿还没起，下面那支会等到 XZ.notify 挂上再送。 */
        XzLog.trace("处理启动 Intent");
        try { handleNotifIntent(getIntent()); } catch (Throwable e) { XzLog.trace("notifIntent 异常: " + e); }
        /* 点通话悬浮小窗的按钮（接听/拒绝/挂断/展开）：same idea，等网页通话闭包就绪再转。 */
        try { handleFloatIntent(getIntent()); } catch (Throwable e) { XzLog.trace("floatIntent 异常: " + e); }
        /* 长按图标快捷方式 / 系统分享进来的文字或图片。 */
        try { handleShortcutIntent(getIntent()); } catch (Throwable e) { XzLog.trace("shortcutIntent 异常: " + e); }
        try { handleShareIntent(getIntent()); } catch (Throwable e) { XzLog.trace("shareIntent 异常: " + e); }
        /* 保活服务只在 Activity 前台起（Android 12+ 后台起 FGS 会被系统拒）。
           wanted 记着网页那枚开关；进程被杀后用户一进来就在这里重拉。
           ⚠ 连续两次启动都没走到 onResume 时，这一次先不拉保活：
           它是启动路径上唯一「起系统服务」的动作，也是唯一可能在个别 ROM 上
           把进程带走的动作；先让 App 起来，日志导出来再定位。
           ⚠ 2026-12-01：改成**首帧之后 2.5 秒再拉**（scheduleKeepAlive）——
           启动那一瞬是整条路径上系统最敏感的时刻，把「起前台服务」挪到界面已出来之后，
           功能一个不少，但少撞一次 ROM 的前台服务策略。 */
        scheduleKeepAlive();
        XzLog.trace("MainActivity.onCreate 完成");
    }

    /* 保活服务：整个进程只排一次，首帧后 2.5s 再起（见 onCreate 处注释）。
       ⚠ 这里 webView 可能还是 null——Capacitor 在 super.onCreate 内部会回调一次
       onNewIntent，那时页面/WebView 都还没落定。所以 null 时也必须**延后**，
       不能当场起服务（当场起＝在 super.onCreate 里起，最容易被 ROM 拦）。 */
    private boolean keepScheduled = false;
    private void scheduleKeepAlive() {
        if (keepScheduled) return;
        keepScheduled = true;
        final WebView wv = webView;
        Runnable go = this::startKeepNow;
        if (wv != null) {
            try { wv.postDelayed(go, 2500); return; } catch (Throwable ignored) {}
        }
        try {
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(go, 2500);
        } catch (Throwable e) { startKeepNow(); }
    }
    private void startKeepNow() {
        if (XzApp.badBoots >= 2) {
            XzLog.trace("连续异常启动 " + XzApp.badBoots + " 次，本次跳过保活服务");
            /* ⚠ 放开那枚闸（2026-12-01）：跳过这一回不等于这一辈子都不拉。
               启动成功后 markOk 会把 badBoots 清零，下一次 onResume 的
               scheduleKeepAlive 要能再试一次——否则人一切到后台进程被回收，
               聊天小窗/通话小窗跟着整片消失（用户看到的正是「小窗没了」）。 */
            keepScheduled = false;
            return;
        }
        try { XzKeepAliveService.startIfWanted(this); XzLog.trace("keepAlive.start 已请求"); }
        catch (Throwable e) { XzLog.trace("keepAlive.start 异常: " + e); }
    }

    /**
     * WebView 渲染进程崩溃的兜底。
     *
     * Capacitor 的 BridgeWebViewClient 默认把 onRenderProcessGone 交给监听器，
     * 没有任何监听器时返回 false —— 系统随后会**直接杀掉整个 App 进程**。
     * 这不是 Java 异常，默认异常处理器抓不到，日志里也不会留下堆栈；
     * 在手机上看到的就是「打开就闪退」，而且每次都一样。
     *
     * 这里认领这次崩溃（return true 防止进程被杀），把启动轨迹导进「下载」，
     * 然后重开一次界面；20 秒内再崩就只收下不重开，避免无限重启。
     */
    private void installRendererGuard() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
            final com.getcapacitor.Bridge b = getBridge();
            if (b == null) return;
            b.addWebViewListener(new com.getcapacitor.WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                    boolean crashed = detail != null && detail.didCrash();
                    XzLog.trace("WebView 渲染进程退出 didCrash=" + crashed);
                    XzLog.dumpBoot(MainActivity.this, "渲染进程退出");
                    long now = android.os.SystemClock.elapsedRealtime();
                    boolean again = now - lastRendererDeathAt < 20000;
                    lastRendererDeathAt = now;
                    if (again) {
                        XzLog.trace("20 秒内第二次渲染进程退出，不再自动重开");
                        try {
                            android.widget.Toast.makeText(MainActivity.this,
                                "页面进程反复异常，日志已存到「下载」", android.widget.Toast.LENGTH_LONG).show();
                        } catch (Throwable ignored) {}
                        return true;
                    }
                    try {
                        android.widget.Toast.makeText(MainActivity.this,
                            "页面进程异常，正在重开…", android.widget.Toast.LENGTH_SHORT).show();
                    } catch (Throwable ignored) {}
                    final android.content.Context app = getApplicationContext();
                    finish();
                    new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                        try {
                            Intent i = new Intent(app, MainActivity.class);
                            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            app.startActivity(i);
                        } catch (Throwable e) { XzLog.trace("重开失败: " + e); }
                    }, 500);
                    return true;
                }
            });
            XzLog.trace("渲染进程守卫 已挂");
        } catch (Throwable e) {
            XzLog.trace("installRendererGuard 异常: " + e);
        }
    }

    /* 应用在前台／后台被通知唤回：singleTask 走这里，不是 onCreate。 */
    @Override
    protected void onNewIntent(Intent intent) {
        XzLog.mark("MainActivity.onNewIntent");
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotifIntent(intent);
        handleFloatIntent(intent);
        handleShortcutIntent(intent);
        handleShareIntent(intent);
        /* 从通知/快捷方式唤回也是前台，顺手补一次保活（见 onCreate 同处注释）。 */
        scheduleKeepAlive();
    }

    /* 通知栏「回一句」带回来的文本（少数 ROM 上 RemoteInput 会走 Activity 而不是
       BroadcastReceiver；两条路都接，免得那种机器上回完没反应）。 */
    private void handleNotifIntent(Intent intent) {
        if (intent == null) return;
        String text = intent.getStringExtra(EXTRA_REPLY_TEXT);
        if (text != null && !text.isEmpty()) {
            String cid = intent.getStringExtra(XzNotifier.EXTRA_CID);
            intent.removeExtra(EXTRA_REPLY_TEXT);
            setIntent(intent);
            dispatchQuickSay(cid == null ? "" : cid, text, System.currentTimeMillis() + 5000);
        }
        String cid = intent.getStringExtra(XzNotifier.EXTRA_CID);
        if (cid == null || cid.isEmpty()) return;
        /* 摘掉再回前台／转屏就不会把同一次点击又送一遍。 */
        intent.removeExtra(XzNotifier.EXTRA_CID);
        setIntent(intent);
        dispatchNotifCid(cid, System.currentTimeMillis() + 5000);
    }

    private void dispatchNotifCid(final String cid, final long until) {
        final WebView wv = webView;
        if (wv == null || System.currentTimeMillis() > until) return;
        final String quoted;
        try { quoted = JSONObject.quote(cid); }
        catch (Exception e) { return; }
        /* XZ.go / XZ.data 由后面的 app.js 与 boot 挂上，光等 XZ.notify 会在冷启动
           那一瞬把点击吃掉（switchContact 还没档可切、go 还没定义）。 */
        String js = "(function(){try{if(window.XZ&&XZ.data&&XZ.go&&XZ.notify&&XZ.notify.openChat){" +
                "XZ.notify.openChat(" + quoted + ");return true;}}catch(e){}return false;})()";
        wv.post(() -> {
            /* WebView 已销毁/正在销毁时 evaluateJavascript 在个别 ROM 上会抛
               IllegalStateException——这里不兜住就是 UI 线程崩。 */
            try {
                wv.evaluateJavascript(js, value -> {
                    if (!"true".equals(value)) wv.postDelayed(() -> dispatchNotifCid(cid, until), 300);
                });
            } catch (Throwable e) { XzLog.mark("dispatchNotifCid 异常: " + e); }
        });
    }

    /* 通用派发：JS 返回 true 才算送到，没就绪就每 300ms 再来一次，到点作罢。
       通知栏回话 / 快捷方式 / 分享都走这一口，免得各写一套重试。 */
    private void dispatchJs(final String js, final long until) {
        final WebView wv = webView;
        if (wv == null || System.currentTimeMillis() > until) return;
        wv.post(() -> {
            try {
                wv.evaluateJavascript(js, value -> {
                    if (!"true".equals(value)) wv.postDelayed(() -> dispatchJs(js, until), 300);
                });
            } catch (Throwable e) { XzLog.mark("dispatchJs 异常: " + e); }
        });
    }

    private void dispatchQuickSay(String cid, String text, long until) {
        XzBridge.sendOp(this, cid == null ? "" : cid, XzBridge.OP_REPLY, text == null ? "" : text, 0);
    }

    /* 长按桌面图标的快捷方式（res/xml/shortcuts.xml）：静态四枚兜底；
       「回给 <名字>」由网页把最近会话经 setShortcuts 推上来（动态排最前）。 */
    private void handleShortcutIntent(Intent intent) {
        if (intent == null) return;
        boolean compose = intent.getBooleanExtra(EXTRA_COMPOSE, false);
        String route = intent.getStringExtra(EXTRA_ROUTE);
        /* shortcuts.xml 的 <intent> 不能写 extra：静态四枚与动态那枚都把参数挂在
           xuzika://shortcut?route=… / ?compose=1[&cid=…] 的 data 上，这里解析一次。 */
        Uri data = intent.getData();
        String composeCid = null;
        if (data != null && "xuzika".equals(data.getScheme())) {
            if (data.getQueryParameter("compose") != null) compose = true;
            String r = data.getQueryParameter("route");
            if (r != null && !r.isEmpty()) route = r;
            String c = data.getQueryParameter("cid");
            if (c != null && !c.isEmpty()) composeCid = c;
            intent.setData(null);
        }
        if (!compose && (route == null || route.isEmpty())) return;
        intent.removeExtra(EXTRA_ROUTE);
        intent.removeExtra(EXTRA_COMPOSE);
        setIntent(intent);
        long until = System.currentTimeMillis() + 5000;
        if (compose) {
            /* 进聊天页（动态那枚先切到最近聊的那位），等视图真正挂上再聚焦；
               不在 native 里排 400ms 的固定等待。 */
            String cjs;
            try { cjs = JSONObject.quote(composeCid == null ? "" : composeCid); } catch (Exception e) { cjs = "''"; }
            dispatchJs("(function(){try{if(window.XZ&&XZ.data&&XZ.go){" +
                "var c=" + cjs + ";if(c&&XZ.switchContact)XZ.switchContact(c);" +
                "XZ.go('chuanxun');" +
                "var t=0,iv=setInterval(function(){if(XZ.cxFocusInput){clearInterval(iv);XZ.cxFocusInput();}" +
                "else if(++t>25)clearInterval(iv);},100);return true;}}catch(e){}return false;})()", until);
            return;
        }
        try {
            String r = JSONObject.quote(route);
            dispatchJs("(function(){try{if(window.XZ&&XZ.go){XZ.go(" + r + ");return true;}}catch(e){}return false;})()", until);
        } catch (Exception ignored) {}
    }

    /* 系统分享「分享到序字卡」：文字或图片进来，交给网页存成字卡。
       图片要读 Uri 的字节并转成 dataURL（网页存 IDB 吃这一形），放后台线程读。 */
    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        String text = null;
        Uri image = null;
        if (Intent.ACTION_SEND.equals(action)) {
            String type = intent.getType();
            if (type != null && type.startsWith("image/")) {
                Object st = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (st instanceof Uri) image = (Uri) st;
            }
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (cs != null) text = cs.toString();
        } else if (Intent.ACTION_PROCESS_TEXT.equals(action)) {
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            if (cs != null) text = cs.toString();
        }
        if ((text == null || text.trim().isEmpty()) && image == null) return;
        intent.setAction(null);   /* 回前台/转屏不重复收一次 */
        setIntent(intent);
        if (image != null) {
            final Uri u = image;
            final String t = text;
            new Thread(() -> dispatchShare(t, readImageDataUrl(u))).start();
        } else {
            dispatchShare(text, null);
        }
    }

    private void dispatchShare(String text, String image) {
        try {
            JSONObject o = new JSONObject();
            o.put("text", text == null ? "" : text);
            if (image != null) o.put("image", image);
            String payload = JSONObject.quote(o.toString());
            dispatchJs("(function(){try{if(window.XZ&&XZ.shareIn){XZ.shareIn(" + payload + ");return true;}}catch(e){}return false;})()",
                System.currentTimeMillis() + 8000);
        } catch (Exception ignored) {}
    }

    private String readImageDataUrl(Uri uri) {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n, total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > 6 * 1024 * 1024) return null;   /* 太大的不接，别把主线程/IDB 撑爆 */
                bo.write(buf, 0, n);
            }
            String mime = getContentResolver().getType(uri);
            if (mime == null || !mime.startsWith("image/")) mime = "image/png";
            return "data:" + mime + ";base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    /* 点通话悬浮小窗的按钮：动作转给网页既有判定（answer/reject/hangup/restore）。
       悬浮窗点一下会把本 Activity 拉到前台（singleTask → onNewIntent），但网页那通
       通话的闭包这会儿未必挂好，跟通知点击同一套「等到 XZ 就绪再送、没就绪重试」。 */
    private void handleFloatIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(XzFloatView.EXTRA_ACTION);
        if (action == null || action.isEmpty()) return;
        intent.removeExtra(XzFloatView.EXTRA_ACTION);   /* 摘掉，回前台/转屏不重复送 */
        setIntent(intent);
        dispatchFloatAction(action, System.currentTimeMillis() + 5000);
    }

    private void dispatchFloatAction(final String action, final long until) {
        final WebView wv = webView;
        if (wv == null || System.currentTimeMillis() > until) return;
        final String quoted;
        try { quoted = JSONObject.quote(action); }
        catch (Exception e) { return; }
        String js = "(function(){try{if(window.XZ&&XZ.callFloatAction){" +
                "XZ.callFloatAction(" + quoted + ");return true;}}catch(e){}return false;})()";
        wv.post(() -> {
            try {
                wv.evaluateJavascript(js, value -> {
                    if (!"true".equals(value)) wv.postDelayed(() -> dispatchFloatAction(action, until), 300);
                });
            } catch (Throwable e) { XzLog.mark("dispatchFloatAction 异常: " + e); }
        });
    }

    /* 返回键与边缘侧滑都走这里：有层让网页撤一层，已经到聊天桌面就收后台。 */
    @Override
    public void onBackPressed() {
        if (XzBackNav.handle(this)) return;
        super.onBackPressed();
    }

    @Override
    public void onResume() {
        XzLog.trace("MainActivity.onResume");
        super.onResume();
        applySystemBars();
        postWebPaint();
        /* 人已经回到 App 里：聊天/通话两套系统悬浮窗都让位给网页界面。
           网页 visibilitychange 也会收，这里再兜一次，避免个别 ROM 时序把浮窗留在前台。 */
        try { XzChatFloat.hide(this); } catch (Throwable e) { XzLog.mark("chatFloat.hide 异常: " + e); }
        try { XzFloatView.hide(this); } catch (Throwable e) { XzLog.mark("floatView.hide 异常: " + e); }
        /* 从别的 app 回来时补一次待办（冷启动那三拍可能都没赶上）。 */
        try { XzBridge.flush(this); } catch (Throwable e) { XzLog.mark("bridge.flush 异常: " + e); }
        try { XzBridge.flushAttachments(this); } catch (Throwable e) { XzLog.mark("bridge.flushAttach 异常: " + e); }
        /* 进程被杀后头一次回前台：这是唯一合法的重拉窗口，别等网页再调后台 start。 */
        scheduleKeepAlive();
        /* 悬浮窗／通知权限常从系统设置页改完再回来；网页面板不能继续显示旧状态。 */
        if (webView != null) webView.post(() -> {
            try { webView.evaluateJavascript(
                "document.dispatchEvent&&document.dispatchEvent(new CustomEvent('xz:apk-perm'))", null);
            } catch (Throwable ignored) {}
        });
        /* 走到这里说明这一次启动是完整的：清掉「异常启动」计数。 */
        XzLog.markOk(this);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_RINGTONE) return;
        String uri = "";
        if (resultCode == RESULT_OK && data != null) {
            android.net.Uri picked = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
            if (picked != null) uri = picked.toString();
        }
        final String cid = pendingRingtoneCid;
        final String value = uri;
        pendingRingtoneCid = "";
        if (webView == null || cid.isEmpty()) return;
        try {
            String c = JSONObject.quote(cid), u = JSONObject.quote(value);
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(
                        "window.XZ&&XZ.apkRingtonePicked&&XZ.apkRingtonePicked(" + c + "," + u + ")", null);
                } catch (Throwable ignored) {}
            });
        } catch (Exception ignored) {}
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySystemBars();
            postWebPaint();
        }
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBars();
        postWebPaint();
    }

    @Override
    public void onDestroy() {
        XzLog.mark("MainActivity.onDestroy");
        /* WebView 已经不在时不能再靠 JS 收窗；任务被划掉/系统回收时不能留一张假通话。 */
        try { XzFloatView.hide(this); } catch (Throwable ignored) {}
        try { XzChatFloat.hide(this); } catch (Throwable ignored) {}
        XzBridge.detach();
        if (inst == this) inst = null;
        if (webView != null) {
            try { XzBackNav.release(webView); } catch (Throwable ignored) {}
            try { webView.removeJavascriptInterface("XZAndroid"); } catch (Throwable ignored) {}
            try { webView.removeJavascriptInterface("XZBack"); } catch (Throwable ignored) {}
        }
        webView = null;
        super.onDestroy();
    }

    /** 浮窗按钮（语音播放等）回网页执行一小段 JS；页面没就绪就静默跳过。 */
    static void evalFloatJs(final String js) {
        final MainActivity a = inst;
        if (a == null || a.webView == null || js == null) return;
        a.runOnUiThread(() -> {
            try { a.webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
        });
    }

    /**
     * 网页调上来的原生动作统一从这里上 UI 线程：任何一步炸了只记面包屑、不带走进程。
     * 通知/浮窗/小组件/快捷方式都是「锦上添花」，它们失败不该让聊天页跟着闪退；
     * 真出问题时崩溃日志里会有这条 mark，方便定位（而不是被静默吞掉）。
     */
    private void ui(String tag, Runnable r) {
        runOnUiThread(() -> {
            try { r.run(); } catch (Throwable e) { XzLog.mark(tag + " 异常: " + e); }
        });
    }

    private void applySystemBars() {
        try {
            Window window = getWindow();
            WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(window, window.getDecorView());
            if (statusBarShown) {
                controller.show(WindowInsetsCompat.Type.statusBars());
            } else {
                controller.hide(WindowInsetsCompat.Type.statusBars());
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams params = window.getAttributes();
                params.layoutInDisplayCutoutMode = statusBarShown
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(params);
            }
            applyBarAppearance();

            View content = findViewById(android.R.id.content);
            if (content != null) ViewCompat.requestApplyInsets(content);
        } catch (Throwable e) {
            XzLog.mark("applySystemBars 异常: " + e);
        }
    }

    private void applyBarAppearance() {
        int y = (Color.red(barColor) * 299 + Color.green(barColor) * 587 + Color.blue(barColor) * 114) / 1000;
        boolean light = y >= 160;
        WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(
            getWindow(), getWindow().getDecorView()
        );
        controller.setAppearanceLightStatusBars(light);
        controller.setAppearanceLightNavigationBars(light);
    }

    private void updateSafeTop(WindowInsetsCompat insets) {
        int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
        /* 取不到就按 24dp 兜底：getDimensionPixelSize(0) 会抛 NotFoundException，
           那是红米等 ROM 上最典型的「一进 App 就闪退」来源之一。 */
        int statusHeight = id != 0
            ? getResources().getDimensionPixelSize(id)
            : Math.round(24 * getResources().getDisplayMetrics().density);
        DisplayCutoutCompat cutout = insets.getDisplayCutout();
        int next = safeTop(statusHeight, cutout == null ? 0 : cutout.getSafeInsetTop());
        if (next != safeTopPx) {
            safeTopPx = next;
            postWebPaint();
        }
    }

    private void postWebPaint() {
        WebView target = webView;
        if (target == null) return;
        try {
            target.post(() -> {
                try { target.evaluateJavascript(
                    "window.XZ&&XZ.apk&&XZ.apk.paint&&XZ.apk.paint()", null); } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    private void applyStatusBarColor(String value) {
        try {
            int color = Color.parseColor(value);
            barColor = color;
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
            /* Android 15 边到边忽略 setStatusBarColor；状态栏／导航栏露出的
               decor 区域显式铺同一底色，回前台与转屏后才不会翻回旧图标档。 */
            getWindow().getDecorView().setBackgroundColor(color);
            applyBarAppearance();
        } catch (IllegalArgumentException ignored) {
        }
    }

    static int safeTop(int statusHeight, int cutoutTop) {
        return Math.max(0, Math.max(statusHeight, cutoutTop));
    }

    private android.graphics.drawable.Icon shortcutIcon(String data) {
        /* 快捷方式图标最大也就 108dp：按 256px 采样，别把相册原图整张解进内存。 */
        Bitmap bmp = XzBitmap.decodeDataUrl(data, 256);
        if (bmp == null) return Icon.createWithResource(this, R.mipmap.ic_launcher);
        int size = Math.max(1, Math.min(bmp.getWidth(), bmp.getHeight()));
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint);
        paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
        Bitmap scaled = Bitmap.createScaledBitmap(bmp, size, size, true);
        canvas.drawBitmap(scaled, null, new Rect(0, 0, size, size), paint);
        if (scaled != bmp) scaled.recycle();
        return Icon.createWithBitmap(out);
    }

    private final class XzAndroidBridge {
        @JavascriptInterface
        public int getSafeTop() {
            try {
                if (statusBarShown) return 0;
                int physical = Math.max(safeTopPx, safeTop(statusBarHeight(), 0));
                /* 原生量到的是物理像素（getDimensionPixelSize／cutout 都是 px），
                   网页那头写的是 CSS px≈dp。高密度机（如 2.75x）若原样交出去，
                   24dp 状态栏会变成 66 CSS px，整个顶栏凭空下移一倍多——
                   用户报「屏幕莫名其妙下移了很多」就是这一处。只在桥这一层换一次。 */
                return pxToDp(physical);
            } catch (Throwable e) {
                XzLog.mark("getSafeTop 异常: " + e);
                return 0;
            }
        }

        @JavascriptInterface
        public boolean isStatusBarShown() {
            return statusBarShown;
        }

        @JavascriptInterface
        public void setStatusBarShown(final boolean shown) {
            statusBarShown = shown;
            getSharedPreferences(APK_PREFS, MODE_PRIVATE).edit()
                .putBoolean(KEY_STATUS_BAR_SHOWN, shown).apply();
            runOnUiThread(MainActivity.this::applySystemBars);
        }

        @JavascriptInterface
        public void setStatusBarColor(final String color) {
            runOnUiThread(() -> applyStatusBarColor(color));
        }

        /* 信息诊断（2026-11-30）：网页那份报告里「APK 原生」那一节读这里。
           只读：版本、WebView、通知权限、悬浮窗、保活、启动计数、崩溃文件数、启动轨迹尾巴。
           ⚠ 不读聊天/字卡内容，也不列文件路径（用户发出去的东西里不该带沙盒路径）。 */
        @JavascriptInterface
        public String diagNative() {
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                o.put("versionName", pi.versionName == null ? "" : pi.versionName);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) o.put("versionCode", pi.getLongVersionCode());
                else o.put("versionCode", pi.versionCode);
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        android.content.pm.PackageInfo wv = android.webkit.WebView.getCurrentWebViewPackage();
                        o.put("webView", wv == null ? "" : (wv.packageName + " " + wv.versionName));
                    }
                } catch (Throwable ignored) {}
                String notif;
                if (Build.VERSION.SDK_INT >= 33) {
                    notif = checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                        == android.content.pm.PackageManager.PERMISSION_GRANTED ? "granted" : "denied";
                } else {
                    notif = "granted";
                }
                o.put("notif", notif);
                /* ⚠ 这里在内部类 XzAndroidBridge 里，`this` 是桥不是 Activity——
                   canDrawOverlays 要的是 Context，必须显式写 MainActivity.this。 */
                o.put("overlay", Build.VERSION.SDK_INT < 23
                    || android.provider.Settings.canDrawOverlays(MainActivity.this));
                o.put("keepAlive", XzKeepAliveService.running);
                o.put("badBoots", XzApp.badBoots);
                o.put("safeMode", safeModeRender || safeModeNoBridge);
                o.put("safeModeNoBridge", safeModeNoBridge);
                int crash = 0;
                try {
                    java.io.File dir = new java.io.File(getFilesDir(), "crash");
                    java.io.File[] fs = dir.listFiles();
                    crash = fs == null ? 0 : fs.length;
                } catch (Throwable ignored) {}
                o.put("crashFiles", crash);
                o.put("bootTail", tailOf(new java.io.File(getFilesDir(), "boot/trace.txt"), 10, 1600));
                return o.toString();
            } catch (Throwable e) {
                return "{}";
            }
        }

        /* 带头像／大图的系统通知。JS 接口跑在桥线程，通知与渠道都挪到 UI 线程。 */
        @JavascriptInterface
        public void pickRingtone(final String cid, final String current) {
            pendingRingtoneCid = cid == null ? "" : cid;
            runOnUiThread(() -> {
                Intent pick = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
                pick.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION);
                pick.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "选择这位联系人的通知铃声");
                pick.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
                if (current != null && !current.isEmpty()) pick.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(current));
                try { startActivityForResult(pick, REQ_RINGTONE); } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void quickAck(final String id, final boolean ok) {
            XzBridge.ack(getApplicationContext(), id, ok);
        }

        @JavascriptInterface
        public void notify(final String payload) {
            ui("notify", () -> XzNotifier.show(MainActivity.this, payload));
        }

        /** 通知自检（2026-12-01）：应用通知是否被允许、渠道 importance 的实值。
         *  同步返回 JSON 字符串——设置页要一眼画出「会不会弹横幅」。 */
        @JavascriptInterface
        public String notifyInfo() {
            try { return XzNotifier.info(MainActivity.this); } catch (Throwable e) { return "{}"; }
        }

        /** 直达「序字卡」的系统通知设置：悬浮通知/横幅、通知类别都在这页里。 */
        @JavascriptInterface
        public void openNotifySettings() {
            ui("notifySettings", () -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse("package:" + getPackageName())));
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void callNotify(final String payload) {
            ui("callNotify", () -> XzNotifier.showCall(MainActivity.this, payload));
        }

        @JavascriptInterface
        public void callCancel(final String cid) {
            ui("callCancel", () -> XzNotifier.cancelCall(MainActivity.this, cid));
        }

        @JavascriptInterface
        public void scheduleWake(final String payload) {
            ui("scheduleWake", () -> XzQuickActionReceiver.scheduleWake(MainActivity.this, payload));
        }

        @JavascriptInterface
        public void cancelWake() {
            ui("cancelWake", () -> XzQuickActionReceiver.cancelWake(MainActivity.this));
        }

        /* 聊天页停着时让屏幕别自己熄（设置里可关）。只在 App 内生效，退出即恢复系统行为。 */
        @JavascriptInterface
        public void setKeepScreenOn(final boolean on) {
            ui("setKeepScreenOn", () -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /* 悬浮小窗点「回一句」：开一张透明小输入卡，不把 main 界面顶到前台。 */
        @JavascriptInterface
        public void openQuickReply(final String cid) {
            ui("openQuickReply", () -> QuickReplyActivity.open(MainActivity.this, cid, "", ""));
        }

        /* 悬浮聊天小窗：网页把「这一位 + 最后一句」交过来就显示，交空就收起。 */
        @JavascriptInterface
        public void chatFloat(final String json) {
            ui("chatFloat", () -> XzChatFloat.show(MainActivity.this, json));
        }

        @JavascriptInterface
        public void chatFloatHide() {
            ui("chatFloatHide", () -> XzChatFloat.hide(MainActivity.this));
        }

        @JavascriptInterface
        public void chatFloatResetSize(final String mode) {
            ui("chatFloatResetSize", () -> XzChatFloat.resetSize(MainActivity.this, mode));
        }

        /* 只清当前模式各档的拖动位置；下次浮出回默认位。 */
        @JavascriptInterface
        public void chatFloatResetPos(final String mode) {
            ui("chatFloatResetPos", () -> XzChatFloat.resetPos(MainActivity.this, mode));
        }

        /* 悬浮小窗点图：网页把完整 dataURL 交上来，原生全屏看（不靠 WebView）。 */
        @JavascriptInterface
        public void showFloatImage(final String data) {
            ui("showFloatImage", () -> XzImageView.show(MainActivity.this, data));
        }


        /* 悬浮窗授权状态与跳转：特殊权限 requestPermissions 弹不出来，
           只能跳 ACTION_MANAGE_OVERLAY_PERMISSION 让用户手动放行（通话浮窗同款）。 */
        @JavascriptInterface
        public boolean canDrawOverlays() {
            return XzChatFloat.canDraw(MainActivity.this);
        }

        @JavascriptInterface
        public void openOverlaySettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:" + getPackageName())));
                    }
                } catch (Exception ignored) {}
            });
        }

        /* 动态快捷方式（2026-11-28）：网页把最近会话 [{label, cid}] 推上来，
           长按桌面图标最前面那枚就是「回给 <名字>」。静态 shortcuts.xml 那四枚
           是装完没跑过网页时的兜底，两套并存（动态排前）。 */
        @JavascriptInterface
        public void setShortcuts(final String json) {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return;
                    android.content.pm.ShortcutManager sm = getSystemService(android.content.pm.ShortcutManager.class);
                    if (sm == null) return;
                    org.json.JSONArray arr = new org.json.JSONArray(json);
                    java.util.List<android.content.pm.ShortcutInfo> list = new java.util.ArrayList<>();
                    for (int i = 0; i < arr.length() && i < 4; i++) {
                        org.json.JSONObject o = arr.getJSONObject(i);
                        String cid = o.optString("cid", "");
                        String label = o.optString("label", "回一句");
                        String avatar = o.optString("avatar", "");
                        if (cid.isEmpty()) continue;
                        Intent it = new Intent(Intent.ACTION_VIEW,
                            Uri.parse("xuzika://shortcut?compose=1&cid=" + Uri.encode(cid)));
                        it.setClass(MainActivity.this, MainActivity.class);
                        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                        list.add(new android.content.pm.ShortcutInfo.Builder(MainActivity.this, "reply_" + cid)
                            .setShortLabel(label)
                            .setLongLabel(label)
                            .setIcon(shortcutIcon(avatar))
                            .setIntent(it)
                            .build());
                    }
                    if (!list.isEmpty()) sm.setDynamicShortcuts(list);
                } catch (Throwable ignored) {}
            });
        }

        /* 桌面小组件：网页推 { cid, name, last, unread, night }，存 prefs 并刷新实例。 */
        @JavascriptInterface
        public void widgetSync(final String json) {
            ui("widgetSync", () -> XzWidgetProvider.save(MainActivity.this, json));
        }

        /* ---------- 通话悬浮小窗 ---------- */
        @JavascriptInterface
        public boolean floatPerm() {
            try { return XzFloatView.canDraw(MainActivity.this); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public void floatAsk() {
            ui("floatAsk", () -> XzFloatView.ask(MainActivity.this));
        }

        /* 网页把当前通话状态推上来：只有 App 不在前台时才落窗（前台用网页那枚小卡）。
           payload: { state, name, startAt, avatar, night, style }；state 不是通话态就收窗。 */
        @JavascriptInterface
        public void floatSync(final String payload) {
            ui("floatSync", () -> XzFloatView.show(MainActivity.this, payload));
        }

        @JavascriptInterface
        public void floatHide() {
            ui("floatHide", () -> XzFloatView.hide(MainActivity.this));
        }

        /* ---------- 导出落盘（2026-11-28） ----------
           用户报「APK 无法导出数据，没有任何反应」。真因在网页那一侧：
           导出走的是 <a download> + blob: URL，WebView 没有 DownloadListener，
           blob: 也不归 DownloadManager 管，点了就是彻底静默。
           这里让网页把字节以 base64 交上来，原生直接写进系统「下载」目录：
             · Android 10（Q）及以上走 MediaStore.Downloads，不需要任何权限，
               文件管理器 / 下拉通知里都看得到；
             · Q 以下落公共 Downloads 目录，要 WRITE_EXTERNAL_STORAGE，
               没授权就先申请一次，回来再写（那块数据暂存在 pendingSave*）。
           返回 false 只表示「这次没写成」，网页按回执提示；写完由原生 toast 报文件名。 */
        @JavascriptInterface
        public boolean saveFile(final String name, final String mime, final String base64) {
            if (name == null || name.isEmpty() || base64 == null || base64.isEmpty()) return false;
            final byte[] bytes;
            try {
                bytes = Base64.decode(base64, Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                return false;
            }
            final String safe = name.replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_");
            final String type = (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                return writeToDownloadsQ(safe, type, bytes);
            }
            if (checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                pendingSaveName = safe;
                pendingSaveMime = type;
                pendingSaveBytes = bytes;
                runOnUiThread(() -> requestPermissions(
                    new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_SAVE_FILE));
                return true;   /* 已受理：授权回来后接着写，回执由那时给 */
            }
            return writeToDownloadsLegacy(safe, bytes);
        }
    }

    /* ---- 导出落盘的两条通道（Q+ / Q 以下）---- */
    private static final int REQ_SAVE_FILE = 3301;
    private String pendingSaveName = null, pendingSaveMime = null;
    private byte[] pendingSaveBytes = null;

    private boolean writeToDownloadsQ(String name, String mime, byte[] bytes) {
        android.net.Uri uri = null;
        try {
            android.content.ContentValues cv = new android.content.ContentValues();
            cv.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
            cv.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
            cv.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH,
                android.os.Environment.DIRECTORY_DOWNLOADS);
            cv.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
            uri = getContentResolver().insert(
                android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) return false;
            try (java.io.OutputStream os = getContentResolver().openOutputStream(uri)) {
                if (os == null) { getContentResolver().delete(uri, null, null); return false; }
                os.write(bytes);
                os.flush();
            }
            cv.clear();
            cv.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0);
            getContentResolver().update(uri, cv, null, null);
            toastSaved(name);
            return true;
        } catch (Exception e) {
            if (uri != null) { try { getContentResolver().delete(uri, null, null); } catch (Exception ignored) {} }
            return false;
        }
    }

    private boolean writeToDownloadsLegacy(String name, byte[] bytes) {
        try {
            java.io.File dir = android.os.Environment
                .getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
            if (!dir.exists() && !dir.mkdirs()) return false;
            java.io.File f = new java.io.File(dir, name);
            /* 重名不覆盖用户的旧导出：补 (1)(2)…（MediaStore 那条自己会改名） */
            for (int i = 1; f.exists() && i < 100; i++) {
                f = new java.io.File(dir, name.replaceFirst("(\\.[^.]+)?$", "(" + i + ")$1"));
            }
            try (java.io.FileOutputStream fo = new java.io.FileOutputStream(f)) {
                fo.write(bytes);
                fo.flush();
            }
            try {
                android.media.MediaScannerConnection.scanFile(this,
                    new String[]{f.getAbsolutePath()}, null, null);
            } catch (Exception ignored) {}
            toastSaved(f.getName());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void toastSaved(String name) {
        runOnUiThread(() -> {
            try {
                android.widget.Toast.makeText(MainActivity.this,
                    "已存到「下载」：" + name, android.widget.Toast.LENGTH_LONG).show();
            } catch (Exception ignored) {}
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_SAVE_FILE) return;
        String name = pendingSaveName;
        byte[] bytes = pendingSaveBytes;
        pendingSaveName = null; pendingSaveMime = null; pendingSaveBytes = null;
        if (name == null || bytes == null) return;
        boolean ok = grantResults.length > 0
            && grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED
            && writeToDownloadsLegacy(name, bytes);
        if (!ok) {
            runOnUiThread(() -> {
                try {
                    android.widget.Toast.makeText(MainActivity.this,
                        "没拿到存储权限，导出没写成", android.widget.Toast.LENGTH_LONG).show();
                } catch (Exception ignored) {}
            });
        }
    }

    private int statusBarHeight() {
        int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
        if (id == 0) return Math.round(24 * getResources().getDisplayMetrics().density);
        return getResources().getDimensionPixelSize(id);
    }

    /* 诊断用：读文件末尾若干行。只从尾部取一小段，不整份读（轨迹文件可能很长）。 */
    private static String tailOf(java.io.File f, int lines, int maxChars) {
        try {
            if (f == null || !f.isFile() || f.length() == 0) return "";
            long len = f.length();
            int take = (int) Math.min(len, Math.max(256, maxChars));
            boolean partial = take < len;
            try (java.io.RandomAccessFile raf = new java.io.RandomAccessFile(f, "r")) {
                raf.seek(len - take);
                byte[] buf = new byte[take];
                raf.readFully(buf);
                String s = new String(buf, java.nio.charset.StandardCharsets.UTF_8);
                String[] all = s.split("\\r?\\n");
                int from = Math.max(0, all.length - Math.max(1, lines));
                if (partial) from = Math.max(from, 1);   /* 第一行可能被截断，丢掉 */
                StringBuilder sb = new StringBuilder();
                for (int i = from; i < all.length; i++) {
                    if (all[i] == null || all[i].trim().isEmpty()) continue;
                    if (sb.length() > 0) sb.append('\n');
                    sb.append(all[i]);
                }
                return sb.toString();
            }
        } catch (Throwable e) {
            return "";
        }
    }

    /* 物理像素 → CSS 像素（≈dp）。只给 JS 桥用；View 的 setPadding 仍收物理像素，
       别拿这个去改那一处。density 为 0/异常时兜底 1，免得除零。 */
    private int pxToDp(int px) {
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f || density > 100f) density = 1f;
        return Math.round(px / density);
    }
}

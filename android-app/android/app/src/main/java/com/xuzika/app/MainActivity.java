package com.xuzika.app;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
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
import android.os.SystemClock;
import android.util.Base64;
import android.util.Rational;
import android.view.View;
import android.view.ViewTreeObserver;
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
    /* 真实前后台只认 Activity 生命周期：TYPE_APPLICATION_OVERLAY 在部分 ROM 上会
       让 WebView 的 visibilityState 一直停在 visible，网页据此会把后台消息当成
       「正在看着」吞掉。通知桥读这一枚，不再依赖 document.hidden。 */
    private volatile boolean activityForeground = false;
    /* 系统原生小窗（画中画，2026-12-23）：整个 Activity 交给系统缩成浮动小窗。
       pipOn 给 XzChatFloat / XzFloatView 看——原生小窗开着时别再叠一层自制悬浮窗；
       inPip 给网页桥读（html[data-pip] / 窄视口等比缩小）。 */
    static volatile boolean pipOn = false;
    private volatile boolean inPip = false;
    /* 悬浮小窗里的语音播放/其它原生按钮要回网页执行；这里留一个静态出口。 */
    private static MainActivity inst;
    private volatile boolean statusBarShown = false;
    private volatile int safeTopPx = 0;
    private volatile int barColor = 0xFFF1F2F2;
    /* 上一次交给 content 的左右/上让位与状态栏显隐（见 onCreate 的 inset 回调）：
       只有这几样真变了才回调网页重涂；键盘（IME）只改下 padding，不必重走
       状态栏那圈原生重涂（2026-12-20）。 */
    private int padSigL = -1, padSigT = -1, padSigR = -1;
    private boolean padSigSb = false;
    /* 软键盘高（物理 px）与最后一次推给网页的 CSS px（见 installKeyboardProbe）：
       Honor/MagicOS 那批 ROM 不把键盘算进布局视口，网页量不到差，只能原生量。
       kbPx＝原生量到的键盘总高；kbAppliedPx＝内容层已经吃掉的 padding（只给诊断看）。 */
    private volatile int kbPx = 0;
    private volatile int kbAppliedPx = 0;
    private volatile int kbCssLast = -1;
    /* 推送去重与弹起后的补量（见 scheduleKbSettle／measureKeyboard）。 */
    private boolean publishQueued = false;
    private int publishRestPx = 0;
    private boolean kbPolling = false;
    private int kbPollLeft = 0;
    private boolean kbSettleQueued = false;
    private long kbChangedAt = 0;
    private static final int KB_SETTLE_MS = 260;
    /* 两次渲染进程崩溃的间隔判据：20 秒内再崩就只收日志、不自动重开，防止重启循环。 */
    private static long lastRendererDeathAt = 0;
    /* 这次启动进了自愈梯子的哪一档（见 onCreate 的安全模式注释）；只给信息诊断读。 */
    private static volatile boolean safeModeRender = false;
    private static volatile boolean safeModeNoBridge = false;

    /* 当前 WebView 内核大版本（Chrome 号；取不到回 0＝按旧内核走 padding 那条路）。
       M139 起 IME 直接缩 visualViewport（Android 官方「Understand window insets in
       WebView」）；见 onCreate 里 imeByWebView 那条注。 */
    private static int webViewMajor() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                android.content.pm.PackageInfo pi = WebView.getCurrentWebViewPackage();
                if (pi != null && pi.versionName != null) {
                    int dot = pi.versionName.indexOf('.');
                    return Integer.parseInt(dot > 0 ? pi.versionName.substring(0, dot) : pi.versionName);
                }
            }
        } catch (Throwable ignored) {}
        return 0;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        XzLog.traceSync("MainActivity.onCreate 进入");
        registerPlugin(LocalNotificationsPlugin.class);
        registerPlugin(XzKeepAlivePlugin.class);
        super.onCreate(savedInstanceState);
        XzLog.trace("MainActivity.onCreate super 完成");
        /* 预测性返回（2027-01-01）：走 AndroidX 的 OnBackPressedDispatcher 挂回调——
           ComponentActivity 会自己把它接到平台 OnBackInvokedDispatcher（侧滑提前跟手预览），
           ⚠ 别自己再 registerOnBackInvokedCallback：会和 AndroidX 那枚并列，一次返回处理两次。 */
        try {
            getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
                @Override public void handleOnBackPressed() {
                    if (XzBackNav.handle(MainActivity.this)) return;
                    try { finish(); } catch (Throwable ignored) {}
                }
            });
            XzLog.trace("返回回调已挂到 OnBackPressedDispatcher（含预测性返回）");
        } catch (Throwable e) { XzLog.trace("返回回调注册异常: " + e); }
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
            /* 2026-12-24（小米 18 Pro · HyperOS 4.0.6 / Android 17 / WebView 149）：
               「点输入框屏幕会闪，改设置概率那些也是」。M139 起 WebView 自己把 IME
               算进 visualViewport（键盘弹起只缩可视区、不缩布局视口）；这里若再把
               IME 塞进 content 的下 padding，WebView 视图会随键盘一缩一放——每次都
               重建合成表面，Adreno 上就冒一帧整屏闪。新内核改回让网页自己收壳：
               视图尺寸不动，viewport.js 量 vv 收缩写 --xzk-kb 收短 .app（同一套
               聊天底栏/面板让位口径）。旧内核（<139）不认 IME→vv，照旧走 padding。 */
            final boolean imeByWebView = webViewMajor() >= 139;
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
                /* inset 回调跑在 UI 线程的布局分发里：这里抛出去就是整页崩。
                   量状态栏高度属于「取系统内部资源」，个别 ROM 上名目不同就会返回 0；
                   所以整段兜住，失败只记一条，不能让一个装饰问题带走整个 App。 */
                try {
                    int types = WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout();
                    /* vivo/部分 ROM 的 adjustResize 不一定把软键盘算进布局视口：
                       键盘弹起时 WebView 仍报整屏高，网页那套 --xzk-kb 拿不到差值，
                       输入框（聊天底栏、批量添加面板）就被键盘盖住。
                       API 30 起把 IME inset 一起交给 content 的下 padding，
                       WebView 内容区随之收到可视区，viewport.js 才有真数据可用。 */
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !imeByWebView) {
                        types |= WindowInsetsCompat.Type.ime();
                    }
                    Insets boxes = insets.getInsets(types);
                    int pl = boxes.left, pt = statusBarShown ? boxes.top : 0, pr = boxes.right;
                    v.setPadding(pl, pt, pr, boxes.bottom);
                    updateSafeTop(insets);
                    /* 状态栏显隐时 safeTopPx 可能不变，但 WebView 的顶部 padding 已变；
                       必须等这次 inset 真正落到 content 后再通知网页，避免先归零/先让位一帧。
                       ⚠ 2026-12-20（用户：「点击底部输入栏，打开手机键盘时，屏幕左上方会闪屏」）：
                       只在「左右/上让位或状态栏显隐」真变时才回调网页（postWebPaint → JS
                       paint() → 原生状态栏/导航栏/底色/图标明暗整圈重涂）。键盘（IME）只改
                       下 padding，网页那头的 --xzk-kb 由 viewport.js / 原生键盘探针自己量，
                       不用每次弹收键盘都多走一轮 JS↔原生往返——那一拍最容易冒闪帧。 */
                    if (pl != padSigL || pt != padSigT || pr != padSigR || statusBarShown != padSigSb) {
                        padSigL = pl; padSigT = pt; padSigR = pr; padSigSb = statusBarShown;
                        postWebPaint();
                    }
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
        /* 初始底色先铺上（见 applyStatusBarColor 里那条注释）：冷启动时网页还没
           tint，默认纸色 #F1F2F2 就是开屏那一套，第一帧不会露白。 */
        if (webView != null) {
            try { webView.setBackgroundColor(barColor); }
            catch (Throwable e) { XzLog.trace("webview 底色设置异常: " + e); }
        }
        /* 输入管线自报一行（2026-12-04）：「字总到末尾 / 只能粘一行」那一族。
           · 壳类名必须是 XzWebView——不是就说明 res/layout/capacitor_bridge_layout_main.xml
             那份覆盖没生效（Capacitor 改了布局名就会这样），ACTION_MULTIPLE 那条
             `.value = value + '…'` 的注入又在跑，字会重新落到末尾；
           · 简化键盘（captureInput）必须是 false——true 就等于把 Chromium 自己的
             IME 管线顶掉（android-app/capacitor.config.json）。
           两条都进 XzLog 的启动轨迹（下载/序字卡-启动-*.txt 里看得到）。 */
        try {
            String wvCls = webView == null ? "null" : webView.getClass().getSimpleName();
            boolean capIn = false;
            try {
                capIn = getBridge() != null && getBridge().getConfig() != null
                    && getBridge().getConfig().isInputCaptured();
            } catch (Throwable ignored) {}
            XzLog.trace("输入管线 webview=" + wvCls + " captureInput=" + capIn
                + (("XzWebView".equals(wvCls) && !capIn) ? "（正常）" : "（⚠ 不是标准 IME 管线）"));
        } catch (Throwable e) {
            XzLog.trace("输入管线自检异常: " + e);
        }
        /* 滚动条不画（2026-12-03 用户：字卡库「圈起来的地方 ui 有问题，显示不全」）：
           网页侧 css/muse.css 早就把滚动条藏了（::-webkit-scrollbar display:none），
           浏览器里量不出来；但 Android WebView 的滚动条是 View 自己那一层，
           CSS 压不住——组详情右侧因此常驻一条灰带（约 10px），把底栏「批量」那一端
           挤得像是被切掉。全站本来就不画滚动条（能滚，只是不显示），这里一并关掉。
           ⚠ 只关「画出来」，滚动与 overscroll 行为一个字没动。 */
        if (webView != null) {
            try {
                webView.setVerticalScrollBarEnabled(false);
                webView.setHorizontalScrollBarEnabled(false);
                XzLog.trace("webview 滚动条已关（竖／横）");
            } catch (Throwable e) { XzLog.trace("webview 滚动条设置异常: " + e); }
        }
        /* 视口按设备宽度，不要 980px 宽视口（2026-12-03 小米 civi4
           「进去是大长屏，屏幕适配没有正常显示手机端」）。
           Capacitor 的 Bridge 只关了缩放控件，没有开 useWideViewPort：
           Android WebView 默认忽略 <meta viewport> 的 width=device-width，
           按 980px 布局视口画整页，再整体缩到屏幕宽——应用被压成居中的
           窄条、两边大片留白、文字很小，正是用户截图里的样子。
           ⚠ 只开「认 meta + 按设备宽加载」两件，别开内置缩放控件。
           ⚠ 2026-12-30（用户：「apk 莫名其妙可以双指放大页面」）：
             wide viewport 打开后，Chromium WebView 会按 meta viewport 允许用户缩放；
             WebSettings.setSupportZoom 默认是 true，Capacitor 只把 builtInZoomControls
             设成 false（那只管屏幕上那组 +/- 按钮），双指捏合仍然能把整页放大——
             顶栏/底栏/聊天页全被撑出屏幕。
             这里把「支持缩放 + 内置缩放控件 + 屏幕缩放按钮」三格一起关死；
             textZoom（系统字号校准，见 setWebTextZoom）是另一条路，不受影响。 */
        if (webView != null) {
            try {
                webView.getSettings().setUseWideViewPort(true);
                webView.getSettings().setLoadWithOverviewMode(true);
                webView.getSettings().setSupportZoom(false);
                webView.getSettings().setBuiltInZoomControls(false);
                webView.getSettings().setDisplayZoomControls(false);
                XzLog.trace("webview 视口按 device-width（wide viewport + overview），页面缩放已关（禁双指放大）");
            } catch (Throwable e) { XzLog.trace("wide viewport 设置异常: " + e); }
        }
        /* 软键盘高度兜底（2026-12-02 荣耀 X50 APK）：见 installKeyboardProbe。 */
        installKeyboardProbe();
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
            try { webView.getSettings().setMediaPlaybackRequiresUserGesture(false); }
            catch (Throwable e) { /* 老内核没有这一格时静默跳过 */ }
            XzLog.trace("webview autoplay 免手势");
            /* 渲染进程优先级（2026-12-04）：WebView 的 JS/定时器跑在独立的 renderer
               进程里，默认优先级下切后台容易被系统按内存先回收——主进程和前台服务
               还在，网页却没了，闹钟醒来只能落占位通知。IMPORTANT 让它在后台也
               按「重要」排，回收顺序往后挪；不影响前台渲染行为。 */
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
                    XzLog.trace("webview renderer 优先级 important");
                }
            } catch (Throwable e) { XzLog.trace("renderer 优先级设置异常: " + e); }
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
            /* 长按：以前只吞图片。现在一并吞掉普通文字/链接的原生选择态——
               Android WebView 不认网页那两条 user-select / touch-callout，
               长按气泡先起系统选词条，还会 pointercancel 掐断站内「复制 / 引用 /
               撤回 / 删除」菜单（小米 13 / 红米 K80 Pro APK：「长按气泡没有引用」）。
               编辑框（输入法粘贴条）仍交回系统，见 XzWebView.tameLongPress。 */
            XzWebView.tameLongPress(webView);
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
        /* 15 分钟心跳在这次进前台时也补排一次：进程被系统收走之后，用户回来
           不一定先经过 Service.onCreate（服务可能还活着），闹钟却早过期了。 */
        try { XzQuickActionReceiver.ensureHeartbeat(this); } catch (Throwable ignored) {}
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
        /* 信件通知（2026-12-14）：正文住在信箱、聊天里不一定有那一行——
           带 letter 就直接摊开那一封，别再照 cid 进一次空聊天。
           ⚠ 两条 extra 只认一条：先清 cid，免得同一拍又派一次 openChat。 */
        String letter = intent.getStringExtra(XzNotifier.EXTRA_LETTER);
        if (letter != null && !letter.isEmpty()) {
            intent.removeExtra(XzNotifier.EXTRA_LETTER);
            intent.removeExtra(XzNotifier.EXTRA_CID);
            setIntent(intent);
            dispatchNotifLetter(letter, System.currentTimeMillis() + 5000);
            return;
        }
        String cid = intent.getStringExtra(XzNotifier.EXTRA_CID);
        if (cid == null || cid.isEmpty()) return;
        /* 摘掉再回前台／转屏就不会把同一次点击又送一遍。 */
        intent.removeExtra(XzNotifier.EXTRA_CID);
        setIntent(intent);
        dispatchNotifCid(cid, System.currentTimeMillis() + 5000);
    }

    /** 点信件通知：交给网页摊开那一封（已在信箱页时它自己就地打开）。 */
    private void dispatchNotifLetter(final String letter, final long until) {
        final WebView wv = webView;
        if (wv == null || System.currentTimeMillis() > until) return;
        final String quoted;
        try { quoted = JSONObject.quote(letter); }
        catch (Exception e) { return; }
        String js = "(function(){try{if(window.XZ&&XZ.data&&XZ.go&&XZ.notify&&XZ.notify.openLetter){" +
                "XZ.notify.openLetter(" + quoted + ");return true;}}catch(e){}return false;})()";
        wv.post(() -> {
            try {
                wv.evaluateJavascript(js, value -> {
                    if (!"true".equals(value)) wv.postDelayed(() -> dispatchNotifLetter(letter, until), 300);
                });
            } catch (Throwable e) { XzLog.mark("dispatchNotifLetter 异常: " + e); }
        });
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
        java.util.ArrayList<Uri> images = new java.util.ArrayList<>();
        if (Intent.ACTION_SEND.equals(action) || Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            String type = intent.getType();
            if (Intent.ACTION_SEND_MULTIPLE.equals(action) && type != null && !type.startsWith("image/")) return;
            if (type != null && type.startsWith("image/")) {
                if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                    java.util.ArrayList<Uri> list = null;
                    try { list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM); } catch (Throwable ignored) {}
                    if (list != null) for (Uri u : list) if (u != null && images.size() < 12) images.add(u);
                } else {
                    Object st = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                    if (st instanceof Uri) images.add((Uri) st);
                }
            }
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (cs != null) text = cs.toString();
        } else if (Intent.ACTION_PROCESS_TEXT.equals(action)) {
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            if (cs != null) text = cs.toString();
        }
        if ((text == null || text.trim().isEmpty()) && images.isEmpty()) return;
        intent.setAction(null);   /* 回前台/转屏不重复收一次 */
        setIntent(intent);
        if (!images.isEmpty()) {
            final String t = text;
            final java.util.ArrayList<Uri> uris = images;
            new Thread(() -> {
                java.util.ArrayList<String> urls = new java.util.ArrayList<>();
                for (Uri u : uris) {
                    String d = readImageDataUrl(u);
                    if (d != null && !d.isEmpty()) urls.add(d);
                }
                dispatchShare(t, urls.isEmpty() ? null : urls.get(0), urls);
            }).start();
        } else {
            dispatchShare(text, null, null);
        }
    }

    private void dispatchShare(String text, String image, java.util.ArrayList<String> images) {
        try {
            JSONObject o = new JSONObject();
            o.put("text", text == null ? "" : text);
            if (image != null) o.put("image", image);
            if (images != null && !images.isEmpty()) {
                org.json.JSONArray arr = new org.json.JSONArray();
                for (String s : images) arr.put(s);
                o.put("images", arr);
            }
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
        activityForeground = true;
        applySystemBars();
        postWebPaint();
        /* 人已经回到 App 里：聊天/通话两套系统悬浮窗都让位给网页界面。
           2026-12-31：聊天小窗只暂存（park）不再销毁网页——切出去直接复用，开窗不再等重新加载。
           网页 visibilitychange 也会收，这里再兜一次，避免个别 ROM 时序把浮窗留在前台。 */
        try { XzChatFloat.park(this); } catch (Throwable e) { XzLog.mark("chatFloat.park 异常: " + e); }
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
    public void onPause() {
        activityForeground = false;
        XzLog.trace("MainActivity.onPause");
        try { resetKeyboard(); } catch (Throwable e) { XzLog.mark("resetKeyboard 异常: " + e); }
        super.onPause();
    }

    /** 系统原生小窗（画中画，2026-12-23）：把整个应用交给系统缩成浮动小窗。
        安卓 8 以上、系统带画中画能力才可用；3:4 竖比例比 9:16 宽一点，窄框里还读得清。 */
    private boolean canNativePip() {
        try {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && getPackageManager().hasSystemFeature(android.content.pm.PackageManager.FEATURE_PICTURE_IN_PICTURE);
        } catch (Throwable e) { return false; }
    }

    private boolean enterPipNow() {
        if (!canNativePip()) return false;
        try {
            PictureInPictureParams.Builder b = new PictureInPictureParams.Builder();
            b.setAspectRatio(new Rational(3, 4));
            if (Build.VERSION.SDK_INT >= 31) b.setSeamlessResizeEnabled(true);
            boolean ok = enterPictureInPictureMode(b.build());
            if (ok) { pipOn = true; inPip = true; }
            return ok;
        } catch (Throwable e) { return false; }
    }

    /** 进出原生小窗都告诉网页：挂 data-pip 并重算窄视口等比缩小。 */
    private void notifyPipWeb(final boolean on) {
        WebView w = webView;
        if (w == null) return;
        w.post(() -> {
            try {
                w.evaluateJavascript(
                    "try{var _r=document.documentElement;if(_r)_r.setAttribute('data-pip','" + (on ? "1" : "0") + "');"
                    + "try{if(XZ&&XZ.miniFit)XZ.miniFit();}catch(e){}"
                    + "document.dispatchEvent(new CustomEvent('xz:pip',{detail:{on:" + (on ? "true" : "false") + "}}));}catch(e){}",
                    null);
            } catch (Throwable ignored) {}
        });
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        inPip = isInPictureInPictureMode;
        pipOn = isInPictureInPictureMode;
        if (isInPictureInPictureMode) {
            /* 整个应用已经在系统小窗里了，别再把自制悬浮小窗叠上来。 */
            try { XzChatFloat.hide(this); } catch (Throwable ignored) {}
            try { XzFloatView.hide(this); } catch (Throwable ignored) {}
        }
        applySystemBars();
        postWebPaint();
        notifyPipWeb(isInPictureInPictureMode);
    }

    /* ---------- 拍照 / 语音转文字 辅助（2026-12-31） ---------- */
    private String readPhotoDataUrl(java.io.File f) {
        try {
            android.graphics.BitmapFactory.Options probe = new android.graphics.BitmapFactory.Options();
            probe.inJustDecodeBounds = true;
            android.graphics.BitmapFactory.decodeFile(f.getAbsolutePath(), probe);
            int w = probe.outWidth, h = probe.outHeight;
            if (w <= 0 || h <= 0) return "";
            int sample = 1;
            while (Math.max(w / sample, h / sample) > 1600) sample *= 2;
            android.graphics.BitmapFactory.Options opt = new android.graphics.BitmapFactory.Options();
            opt.inSampleSize = sample;
            android.graphics.Bitmap bmp = android.graphics.BitmapFactory.decodeFile(f.getAbsolutePath(), opt);
            if (bmp == null) return "";
            try {
                int rot = 0;
                try {
                    android.media.ExifInterface ex = new android.media.ExifInterface(f.getAbsolutePath());
                    int o = ex.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1);
                    if (o == android.media.ExifInterface.ORIENTATION_ROTATE_90) rot = 90;
                    else if (o == android.media.ExifInterface.ORIENTATION_ROTATE_180) rot = 180;
                    else if (o == android.media.ExifInterface.ORIENTATION_ROTATE_270) rot = 270;
                } catch (Throwable ignored) {}
                if (rot != 0) {
                    android.graphics.Matrix mx = new android.graphics.Matrix();
                    mx.postRotate(rot);
                    bmp = android.graphics.Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), mx, true);
                }
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 82, bo);
                if (bmp != null) bmp.recycle();
                String b64 = android.util.Base64.encodeToString(bo.toByteArray(), android.util.Base64.NO_WRAP);
                if (b64.length() > 6 * 1024 * 1024) return "";
                return "data:image/jpeg;base64," + b64;
            } catch (Throwable e) { return ""; }
        } catch (Throwable e) { return ""; }
    }

    private void dispatchPhoto(final String url) {
        final WebView wv = webView;
        if (wv == null) return;
        wv.post(() -> {
            try {
                String q = JSONObject.quote(url == null ? "" : url);
                wv.evaluateJavascript("try{if(window.XZ&&XZ.onNativePhoto)XZ.onNativePhoto(" + q + ")}catch(e){}", null);
            } catch (Throwable ignored) {}
        });
    }

    private void dispatchSpeech(final String text, final boolean ok, final String err) {
        final WebView wv = webView;
        if (wv == null) return;
        wv.post(() -> {
            try {
                wv.evaluateJavascript("try{if(window.XZ&&XZ.onNativeSpeech)XZ.onNativeSpeech("
                    + JSONObject.quote(text == null ? "" : text) + "," + (ok ? "true" : "false") + ","
                    + JSONObject.quote(err == null ? "" : err) + ")}catch(e){}", null);
            } catch (Throwable ignored) {}
        });
    }

    private void stopSpeechNow() {
        try {
            if (speech != null) { speech.stopListening(); speech.destroy(); speech = null; }
        } catch (Throwable ignored) {}
    }

    private void startSpeechNow() {
        try {
            stopSpeechNow();
            if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) {
                dispatchSpeech("", false, "unavailable");
                return;
            }
            speech = android.speech.SpeechRecognizer.createSpeechRecognizer(this);
            speech.setRecognitionListener(new android.speech.RecognitionListener() {
                @Override public void onReadyForSpeech(android.os.Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int error) {
                    stopSpeechNow();
                    dispatchSpeech("", false, String.valueOf(error));
                }
                @Override public void onResults(android.os.Bundle results) {
                    StringBuilder sb = new StringBuilder();
                    try {
                        java.util.ArrayList<String> list = results == null ? null
                            : results.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                        if (list != null && !list.isEmpty()) sb.append(list.get(0));
                    } catch (Throwable ignored) {}
                    stopSpeechNow();
                    dispatchSpeech(sb.toString(), sb.length() > 0, sb.length() > 0 ? "" : "empty");
                }
                @Override public void onPartialResults(android.os.Bundle partialResults) {}
                @Override public void onEvent(int eventType, android.os.Bundle params) {}
            });
            Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            i.putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speech.startListening(i);
        } catch (Throwable e) {
            stopSpeechNow();
            dispatchSpeech("", false, "start");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CAMERA) {
            final java.io.File f = pendingPhotoFile;
            pendingPhotoFile = null;
            if (resultCode != RESULT_OK || f == null || !f.exists()) return;
            new Thread(() -> {
                final String url = readPhotoDataUrl(f);
                try { f.delete(); } catch (Throwable ignored) {}
                dispatchPhoto(url);
            }).start();
            return;
        }
        /* 「另存为」回来了（2026-12-01）：写进用户挑的那个位置。 */
        if (requestCode == REQ_SAVE_AS) {
            final byte[] bytes = pendingAsBytes;
            final String name = pendingAsName;
            pendingAsBytes = null; pendingAsName = null; pendingAsMime = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                toastText("已取消保存");
                return;
            }
            if (bytes == null || bytes.length == 0) {
                toastText("导出没写成：没有可写的字节");
                return;
            }
            try (java.io.OutputStream os = getContentResolver().openOutputStream(data.getData())) {
                if (os == null) { toastText("没写成：这个位置不给写"); return; }
                os.write(bytes);
                os.flush();
                toastText("已保存：" + name);
            } catch (Throwable e) {
                toastText("没写成：这个位置不给写");
            }
            return;
        }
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
        pipOn = false;
        inPip = false;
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

    /* ---------- 软键盘高度（2026-12-02 荣耀 X50 APK） ----------
       荣耀 MagicOS 那批 ROM 上，键盘弹起既不一定缩布局视口（adjustResize 被边到边
       吃掉），WebView 的 visualViewport 也可能停在整屏高——网页 js/viewport.js 量到的
       差是 0，聊天底栏照旧锚在物理屏底被键盘盖住（用户：「底部输入框会被键盘遮挡」）。
       这里补一条原生兜底：在 decorView 上量两次读数，取键盘高（物理 px），换成 CSS px
       推给网页 XZ.viewport.nativeKb()，网页照数收短壳（--xzk-kb）。
         · 首选 WindowInsetsCompat.Type.ime().bottom：正常 ROM 上最准；
         · 不报 IME inset 时回落到「窗口底 − 可见区底」：同一拍的两个读数，
           缩过窗口的 ROM 差为 0，只有键盘真盖在窗口上才有一截。
       推下去的数是「键盘还盖着 WebView 多少」（coveredByKeyboardPx），不是键盘总高：
       内容层 padding 已经让掉的那一截不再算，网页那边也不用再估第二遍。
       只在读数真变了才推（布局回调每帧都来），失败只记日志、不带走进程。 */
    private void installKeyboardProbe() {
        try {
            final View decor = getWindow().getDecorView();
            ViewTreeObserver vto = decor.getViewTreeObserver();
            vto.addOnGlobalLayoutListener(this::measureKeyboard);
            ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
                try { measureKeyboard(insets); } catch (Throwable ignored) {}
                return insets;
            });
            XzLog.trace("键盘探针已挂上");
        } catch (Throwable e) {
            XzLog.trace("键盘探针未挂上: " + e);
        }
    }

    private void measureKeyboard() { measureKeyboard(null); }

    private void measureKeyboard(WindowInsetsCompat insets) {
        try {
            if (insets == null) {
                insets = ViewCompat.getRootWindowInsets(getWindow().getDecorView());
            }
            int before = kbPx;
            int px = 0;
            /* 内容层吃到的 IME 下 padding（与 onCreate 里那一式同一个算法）：
               它就是 WebView 已经让掉的那一截，只给诊断看（推送按几何算）。 */
            int pad = 0;
            if (insets != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                px = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                pad = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime()).bottom;
            } else {
                /* API 30 以下内容层不吃 IME inset：键盘靠系统 adjustResize 缩窗口，
                   网页那一路本来量得到，这里别重复补。 */
                px = 0;
                pad = Integer.MAX_VALUE;
            }
            /* 两个读数取大的：个别 ROM 的 ime inset 与真实占位差一截
               （模拟器实测 inset 918px / 可见区少 965px，得按大的算）。 */
            px = Math.max(px, keyboardFromVisibleFrame());
            kbPx = Math.max(0, px);
            kbAppliedPx = pad == Integer.MAX_VALUE ? kbPx : pad;
            /* 推送等键盘「不动了」再发（见 scheduleKbSettle）：弹起动画里
               inset 与可见区不是同一拍到的，当场推会先推一个半高、再推 0，
               底栏弹上去一百多毫秒又落回（模拟器实测 263→0，荣耀一类没 inset
               的 ROM 则是半高就不再更新）。收起是立刻发 0，不等。 */
            if (kbPx <= 0) { queuePublish(0); return; }
            scheduleKbSettle();
            /* 不报 IME inset 的 ROM 只在开头给一次布局回调：弹起后补几拍
               （有上限，不会常驻轮询）。 */
            if (before != kbPx) {
                if (before <= 0) kbPollLeft = 6;
                if (kbPollLeft > 0) { kbPollLeft--; pollKeyboard(); }
            }
        } catch (Throwable e) {
            XzLog.mark("键盘量测异常: " + e);
        }
    }

    private void pollKeyboard() {
        if (kbPolling) return;
        final View decor = getWindow().getDecorView();
        if (decor == null) return;
        kbPolling = true;
        decor.postDelayed(() -> {
            kbPolling = false;
            measureKeyboard();
        }, 90);
    }

    /* 键盘高停稳 KB_SETTLE_MS 再推（每次读数变化都往后顺延，只留一只钟）。
       此时布局已经落定，几何那一式可以和个准；弹起动画里的半高不会再发出去。 */
    private void scheduleKbSettle() {
        kbChangedAt = SystemClock.uptimeMillis();
        if (kbSettleQueued) return;
        final View decor = getWindow().getDecorView();
        if (decor == null) return;
        kbSettleQueued = true;
        decor.postDelayed(new Runnable() {
            @Override public void run() {
                kbSettleQueued = false;
                if (kbPx <= 0) { queuePublish(0); return; }
                if (SystemClock.uptimeMillis() - kbChangedAt < KB_SETTLE_MS) {
                    scheduleKbSettle();   /* 还在动：再等一拍 */
                    return;
                }
                /* 停稳了才量几何：WebView 自己的屏幕下缘 vs 键盘上缘。这一式不猜
                   机制——ROM 是缩了窗口、我们补了 padding、还是两边都没动，它都按
                   实际位置算。⚠ 别改回「键盘高 − padding」：模拟器上系统 adjustResize
                   先把窗口缩掉了、IME inset 晚一秒才来，那一式会先算 312 再变 0
                   （底栏弹上去一百多毫秒又落回）。 */
                queuePublish(coveredByKeyboardPx());
            }
        }, KB_SETTLE_MS + 20);
    }

    /* 键盘盖掉了窗口多少（物理 px）：可见区底与**窗口**底之差。
       2026-12-02 改：以前记「无键盘时见过的最底一行」再拿它当基准——那只在
       「窗口不缩、键盘盖上来」的 ROM 上等于键盘高；一旦某个 ROM 真的用
       adjustResize 缩了窗口（或状态栏显隐改了这一行），基准就跟窗口错开，
       要么漏补要么多补。改成同一拍里量「窗口底 − 可见区底」：
       缩过窗口的 ROM 两者相等（差 0），只有键盘真盖住窗口才有一截。 */
    private int keyboardFromVisibleFrame() {
        View decor = getWindow().getDecorView();
        if (decor == null || decor.getHeight() <= 0) return 0;
        Rect r = new Rect();
        decor.getWindowVisibleDisplayFrame(r);
        int[] loc = new int[2];
        decor.getLocationOnScreen(loc);
        int gap = (loc[1] + decor.getHeight()) - r.bottom;
        /* 候选条/地址栏那几像素不算键盘：真键盘至少 80dp */
        if (gap < Math.round(80 * getResources().getDisplayMetrics().density)) return 0;
        return gap;
    }

    /* 键盘还盖着 WebView 多少（物理 px）——网页要补的就是这一截。
       直接量几何：WebView 自己的屏幕下缘 vs 键盘上缘。
       2026-12-02 荣耀 500 Pro：ime inset 会把键盘上方一段透明区也算进来
       （键盘实际 372 CSS，inset 报到 582），拿 inset 从窗口底往上减就会
       把 .app 多收一截，稿纸下面空一条、点它还会收键盘。所以键盘上缘优先取
       「窗口可见区下缘」（系统按真实可见范围给的，缩窗口／补 padding／平移
       三种 ROM 都落在同一处）；只有 visible frame 压根不认键盘（gap≈0）时，
       才退回「窗口底 − 键盘高」那一式。
       ⚠ 别改回单一「窗口底 − kbPx」：inset 报大的 ROM 上会多收（本轮病例）。 */
    private int coveredByKeyboardPx() {
        WebView wv = webView;
        if (wv == null || kbPx <= 0) return 0;
        try {
            View decor = getWindow().getDecorView();
            if (decor == null) return 0;
            int[] wloc = new int[2];
            wv.getLocationOnScreen(wloc);
            int webBottom = wloc[1] + wv.getHeight();
            int kbTop = 0;
            if (keyboardFromVisibleFrame() > 0) {
                Rect vis = new Rect();
                decor.getWindowVisibleDisplayFrame(vis);
                kbTop = vis.bottom;
            }
            if (kbTop <= 0) {
                int[] dloc = new int[2];
                decor.getLocationOnScreen(dloc);
                kbTop = dloc[1] + decor.getHeight() - kbPx;
            }
            return Math.max(0, webBottom - kbTop);
        } catch (Throwable e) {
            return 0;
        }
    }

    private void queuePublish(int restPx) {
        publishRestPx = Math.max(0, restPx);
        if (publishQueued) return;
        final View decor = getWindow().getDecorView();
        if (decor == null) return;
        publishQueued = true;
        /* 等这一帧的布局落定再算 CSS px：密度/尺寸都是朝下的那一拍最准。 */
        decor.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override public boolean onPreDraw() {
                try { decor.getViewTreeObserver().removeOnPreDrawListener(this); } catch (Throwable ignored) {}
                publishQueued = false;
                try { doPublishKeyboard(publishRestPx); } catch (Throwable e) { XzLog.mark("键盘推送异常: " + e); }
                return true;
            }
        });
        /* 没有重画时 PreDraw 不会来：踢一帧（只影响合成，不改版式）。 */
        decor.invalidate();
    }

    private void doPublishKeyboard(int rest) {
        float d = getResources().getDisplayMetrics().density;
        if (d <= 0) d = 1;
        int css = rest <= 0 ? 0 : Math.max(1, Math.round(rest / d));
        if (css == kbCssLast) return;
        WebView wv = webView;
        if (wv == null) return;            /* 桥还没建好：等下一次回调再推 */
        kbCssLast = css;
        final int n = css;
        wv.post(() -> {
            try {
                wv.evaluateJavascript(
                    "window.XZ&&XZ.viewport&&XZ.viewport.nativeKb&&XZ.viewport.nativeKb(" + n + ")", null);
            } catch (Throwable ignored) {}
        });
    }

    /* 切后台时键盘跟着收，个别 ROM 不再回调布局：主动归零，回前台时底栏别悬着。 */
    private void resetKeyboard() {
        if (kbPx == 0 && kbCssLast == 0) return;
        kbPx = 0;
        kbAppliedPx = 0;
        kbPollLeft = 0;
        queuePublish(0);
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
            /* WebView 自己的底也涂成同一张纸（2026-12-04 iQOO Neo7 APK
               「切页有概率闪一下」）：WebView 默认底色是纯白，切页／键盘收放
               时表面重建的那一帧要是还没画上内容，露出来的就是白——比纸亮一档，
               读作整屏闪白。涂成当前主题的 --bg 后，漏一帧也只是一张纸。
               跟随主题换色走同一条口（JS 的 XZ.apk.tint → setStatusBarColor）。 */
            if (webView != null) {
                try { webView.setBackgroundColor(color); } catch (Throwable ignored) {}
            }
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

        /* 信息诊断读：键盘还盖着 WebView 多少（CSS px，0＝没弹起或布局已经让过了）。 */
        @JavascriptInterface
        public int keyboardHeight() {
            try {
                float d = getResources().getDisplayMetrics().density;
                int rest = coveredByKeyboardPx();
                return rest <= 0 || d <= 0 ? 0 : Math.max(1, Math.round(rest / d));
            } catch (Throwable e) {
                return 0;
            }
        }

        /* 读系统剪贴板纯文字（2026-12-02，用户：荣耀 X50「增加字卡时，无法复制粘贴，
           单独打字可以」）。部分 ROM 的 WebView 不起来原生长按选词/粘贴条，输入框
           只剩手打一条路；网页侧字卡库的「粘贴」钮改走这里，由原生读一次。
           Android 10+ 只允许前台有焦点的应用读剪贴板——这一下正好是用户点按钮的时候；
           读不到（没焦点／剪贴板是图片）一律回空串，网页侧说「剪贴板里没有文字」。 */
        @JavascriptInterface
        public String pasteText() {
            try {
                android.content.ClipboardManager cm = (android.content.ClipboardManager)
                    getSystemService(android.content.Context.CLIPBOARD_SERVICE);
                if (cm == null || !cm.hasPrimaryClip()) return "";
                android.content.ClipData clip = cm.getPrimaryClip();
                if (clip == null || clip.getItemCount() == 0) return "";
                CharSequence cs = clip.getItemAt(0).coerceToText(MainActivity.this);
                return cs == null ? "" : cs.toString();
            } catch (Throwable e) {
                XzLog.mark("pasteText 异常: " + e);
                return "";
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

        /* ---- 内测门放行记录（2026-12-20）----
           用户报「每次打开都要重新输入内测密码」：网页把通过记录写在 localStorage，
           配额满（背景/配图内联图吃满 5MB）或被系统清掉时会静默丢；这一格落在原生
           SharedPreferences，WebView 存储被清也还认得这台设备过过门。
           gateOkReset 只清这一格（对应网页 XZ.gate.reset()），不动其它数据。 */
        @JavascriptInterface
        public boolean gateOk() {
            try {
                return getSharedPreferences(APK_PREFS, MODE_PRIVATE).getBoolean("gate_ok", false);
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public void gateOkMark() {
            try {
                getSharedPreferences(APK_PREFS, MODE_PRIVATE).edit().putBoolean("gate_ok", true).commit();
            } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public void gateOkReset() {
            try {
                getSharedPreferences(APK_PREFS, MODE_PRIVATE).edit().remove("gate_ok").commit();
            } catch (Throwable ignored) {}
        }

        /* ---- 系统字体放大校准（2026-12-03，iQOO Neo7「莫名其妙默认字体非常大」）----
           手机「字体大小」设成 1.4 档时，WebView 会把网页里的 15px 算成 21px；
           网页侧美化页的「字号」滑杆就一直显得怎么调都大（它还按 CSS px 读）。
           网页用一枚 100px 探针量出真实倍率，按「倍率 ∝ textZoom」反算一次
           交给这里落下去。这里只存/执行，不自己猜倍率（两套机制别打架）。 */
        @JavascriptInterface
        public int getTextZoom() {
            try { return webView == null ? 100 : webView.getSettings().getTextZoom(); }
            catch (Throwable e) { return 100; }
        }

        @JavascriptInterface
        public void setWebTextZoom(final int pct) {
            final int v = Math.max(30, Math.min(300, pct));
            XzApp.textZoomPct = v;
            runOnUiThread(() -> {
                try {
                    if (webView != null) webView.getSettings().setTextZoom(v);
                    XzLog.trace("网页字体校准：textZoom=" + v);
                } catch (Throwable e) { XzLog.mark("setWebTextZoom 异常: " + e); }
            });
        }

        /* 系统字号倍率（1.0＝标准）；信息诊断与网页侧判断用，只读。 */
        @JavascriptInterface
        public float getFontScale() {
            try { return getResources().getConfiguration().fontScale; }
            catch (Throwable e) { return 1f; }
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
                /* 输入管线两格（2026-12-04）：用户第六轮「字总到末尾 / 只能粘一行」。
                   · wvClass＝真正在用的 WebView 类名，应是 XzWebView（本仓的
                     res/layout/capacitor_bridge_layout_main.xml 覆盖生效）；
                   · captureInput＝Capacitor 那枚「简化键盘」还开着没有——开着就等于
                     Chromium 自己的 IME 管线不在场（输入法拿不到插入点，字只能落到
                     末尾），必须是 false（android-app/capacitor.config.json）。
                   报障时先看这两格，别再靠猜。 */
                try {
                    WebView wvNow = webView;
                    o.put("wvClass", wvNow == null ? "" : wvNow.getClass().getSimpleName());
                } catch (Throwable ignored) {}
                boolean capIn = false;
                try {
                    com.getcapacitor.Bridge b0 = getBridge();
                    capIn = b0 != null && b0.getConfig() != null && b0.getConfig().isInputCaptured();
                } catch (Throwable ignored) {}
                o.put("captureInput", capIn);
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
                /* 保活体检三格并进诊断（2026-12-04）：用户报「后台收不到」时，
                   白名单/精确闹钟/上次心跳一眼就能看出是环境还是代码。 */
                o.put("oem", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
                try {
                    org.json.JSONObject kh = new org.json.JSONObject(keepHealth());
                    o.put("batteryIgnoring", kh.optBoolean("batteryIgnoring", true));
                    o.put("exactAlarm", kh.optBoolean("exactAlarm", true));
                    o.put("lastTick", kh.optLong("lastTick", 0));
                    o.put("lastRevive", kh.optLong("lastRevive", 0));
                } catch (Throwable ignored) {}
                /* 键盘（CSS px）：kb＝还要网页补的、raw＝原生量到的总高、pad＝布局已让掉的。
                   诊断里三个数一排看，就能分出「ROM 没报键盘」还是「网页没补」。 */
                o.put("kb", keyboardHeight());
                float dyn = getResources().getDisplayMetrics().density;
                if (dyn <= 0) dyn = 1;
                o.put("kbRaw", Math.round(kbPx / dyn));
                o.put("kbPad", Math.round(kbAppliedPx / dyn));
                WebView wv0 = webView;
                View dec0 = getWindow().getDecorView();
                o.put("kbWvH", wv0 == null ? -1 : Math.round(wv0.getHeight() / dyn));
                o.put("kbDecH", dec0 == null ? -1 : Math.round(dec0.getHeight() / dyn));
                o.put("kbGap", Math.round(keyboardFromVisibleFrame() / dyn));
                o.put("kbCov", Math.round(coveredByKeyboardPx() / dyn));
                try {
                    WindowInsetsCompat ii = ViewCompat.getRootWindowInsets(dec0);
                    o.put("kbIme", ii == null ? -1 :
                        Math.round(ii.getInsets(WindowInsetsCompat.Type.ime()).bottom / dyn));
                } catch (Throwable e2) { o.put("kbIme", -2); }
                o.put("badBoots", XzApp.badBoots);
                /* 系统字号倍率与网页校准后的 textZoom（2026-12-03）：
                   用户报「字体莫名其妙很大」时，两个数一排就能分出是系统字号、
                   还是网页没校准（textZoom 应≈100，跟随系统时≈出厂值）。 */
                o.put("fontScale", getResources().getConfiguration().fontScale);
                o.put("textZoom", getTextZoom());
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

        /** 通知用的真实前后台（2026-12-02）：悬浮窗会骗 WebView 的 visibilityState。
           老壳没有这个方法时 native.isForeground() 回落网页，行为不变。 */
        @JavascriptInterface
        public boolean isForeground() {
            return activityForeground;
        }

        /** 屏幕是不是锁着/灭着（2026-12-04 三轮）：来电全屏通知只在锁屏时保留；
            解锁时小窗通话条已经能接/拒，不再叠一张全屏。
            ⚠ 也要认「屏幕灭」——没设安全锁的机器 keyguard 可能不报锁，
            但屏幕灭着时小窗看不见，必须留全屏通知。 */
        @JavascriptInterface
        public boolean isLocked() {
            try {
                KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
                if (km != null && km.isKeyguardLocked()) return true;
                android.os.PowerManager pm =
                    (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
                return pm != null && !pm.isInteractive();
            } catch (Throwable e) { return false; }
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
        public void callCancelAll() {
            ui("callCancelAll", () -> XzNotifier.cancelAllCalls(MainActivity.this));
        }

        /* 清除全部数据时原生侧收尾（2026-12-24 红米 K70）：
           两套悬浮窗收起、原生缓存的旧头像/通话态清掉、来电通知撤回、桌面小组件里的旧联系人擦掉。 */
        /* 进聊天 / 读信后把这一位挂着的系统通知收掉（2026-12-31）：以前网页只清
           浏览器 SW 通知，APK 通知栏里同一位的旧通知还在。 */
        /* ---------- 电台媒体会话（2026-12-31） ---------- */
        @JavascriptInterface
        public void mediaSession(final String json) {
            try {
                org.json.JSONObject o = new org.json.JSONObject(json == null ? "{}" : json);
                final String title = o.optString("title", "电台");
                final String sub = o.optString("sub", "");
                ui("mediaSession", () -> XzAudioService.update(MainActivity.this, title, sub));
            } catch (Throwable ignored) {}
        }
        @JavascriptInterface
        public void mediaStop() {
            ui("mediaStop", () -> XzAudioService.stop(MainActivity.this));
        }
        /* 电台原生音频引擎（2027-01-01）：声景噪声与朗读音频都在 XzAudioService 里放。 */
        @JavascriptInterface
        public void radioBedStart(final String json) {
            try {
                org.json.JSONObject o = new org.json.JSONObject(json == null ? "{}" : json);
                final String ch = o.optString("ch", "night");
                final float lv = (float) o.optDouble("level", 0.05);
                ui("radioBedStart", () -> XzAudioService.bedStart(MainActivity.this, ch, lv));
            } catch (Throwable ignored) {}
        }
        @JavascriptInterface
        public void radioBedLevel(final String json) {
            try {
                org.json.JSONObject o = new org.json.JSONObject(json == null ? "{}" : json);
                final float lv = (float) o.optDouble("level", 0.05);
                ui("radioBedLevel", () -> XzAudioService.bedLevel(MainActivity.this, lv));
            } catch (Throwable ignored) {}
        }
        @JavascriptInterface
        public void radioBedStop() {
            ui("radioBedStop", () -> XzAudioService.bedStop(MainActivity.this));
        }
        @JavascriptInterface
        public void radioVoicePlay(final String url) {
            ui("radioVoicePlay", () -> XzAudioService.voicePlay(MainActivity.this, url == null ? "" : url));
        }
        @JavascriptInterface
        public void radioVoiceStop() {
            ui("radioVoiceStop", () -> XzAudioService.voiceStop(MainActivity.this));
        }

        /* ---------- 本机语音转文字（2026-12-31）---------- */
        @JavascriptInterface
        public boolean speechAvailable() {
            try { return android.speech.SpeechRecognizer.isRecognitionAvailable(MainActivity.this); }
            catch (Throwable e) { return false; }
        }
        @JavascriptInterface
        public void speechStart() {
            ui("speechStart", () -> {
                try {
                    if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                        != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        pendingSpeechStart = true;
                        requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_SPEECH_PERM);
                        return;
                    }
                    startSpeechNow();
                } catch (Throwable e) { dispatchSpeech("", false, "start"); }
            });
        }
        @JavascriptInterface
        public void speechStop() {
            ui("speechStop", () -> stopSpeechNow());
        }

        /* ---------- 拍照发图（2026-12-31）---------- */
        @JavascriptInterface
        public void takePhoto() {
            ui("takePhoto", () -> {
                try {
                    java.io.File dir = new java.io.File(getCacheDir(), "camera");
                    if (!dir.exists()) dir.mkdirs();
                    java.io.File f = new java.io.File(dir, "shot_" + System.currentTimeMillis() + ".jpg");
                    pendingPhotoFile = f;
                    android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(
                        MainActivity.this, getPackageName() + ".fileprovider", f);
                    Intent i = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
                    i.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri);
                    i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(i, REQ_CAMERA);
                } catch (Throwable e) { toastText("这台设备打不开相机"); }
            });
        }

        /* ---------- 设备状态（电量/充电/系统免打扰/系统夜间，2026-12-31）---------- */
        @JavascriptInterface
        public String deviceState() {
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                android.os.BatteryManager bm = (android.os.BatteryManager) getSystemService(Context.BATTERY_SERVICE);
                int pct = -1, charging = 0;
                if (bm != null) {
                    pct = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY);
                    int st = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_STATUS);
                    if (st == android.os.BatteryManager.BATTERY_STATUS_CHARGING
                        || st == android.os.BatteryManager.BATTERY_STATUS_FULL) charging = 1;
                }
                boolean dnd = false;
                try {
                    android.app.NotificationManager nm = (android.app.NotificationManager)
                        getSystemService(Context.NOTIFICATION_SERVICE);
                    if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        int f = nm.getCurrentInterruptionFilter();
                        dnd = f == android.app.NotificationManager.INTERRUPTION_FILTER_NONE
                            || f == android.app.NotificationManager.INTERRUPTION_FILTER_ALARMS;
                    }
                } catch (Throwable ignored) {}
                boolean night = false;
                try {
                    int uiMode = getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK;
                    night = uiMode == android.content.res.Configuration.UI_MODE_NIGHT_YES;
                } catch (Throwable ignored) {}
                boolean screenOn = true;
                try {
                    android.os.PowerManager pm = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
                    if (pm != null) screenOn = pm.isInteractive();
                } catch (Throwable ignored) {}
                o.put("battery", pct);
                o.put("charging", charging == 1);
                o.put("dnd", dnd);
                o.put("night", night);
                o.put("screenOn", screenOn);
                return o.toString();
            } catch (Throwable e) { return "{}"; }
        }

        /* ---------- 系统日历（2026-12-31）：把纪念日一键加进系统日历 ---------- */
        @JavascriptInterface
        public boolean calendarAdd(final String title, final String ymd, final String desc) {
            ui("calendarAdd", () -> {
                try {
                    String[] p = String.valueOf(ymd == null ? "" : ymd).split("-");
                    if (p.length < 3) return;
                    java.util.Calendar cal = java.util.Calendar.getInstance();
                    cal.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 0, 0, 0);
                    cal.set(java.util.Calendar.MILLISECOND, 0);
                    long begin = cal.getTimeInMillis();
                    cal.add(java.util.Calendar.DAY_OF_MONTH, 1);
                    long end = cal.getTimeInMillis();
                    Intent i = new Intent(Intent.ACTION_INSERT);
                    i.setData(android.provider.CalendarContract.Events.CONTENT_URI);
                    i.putExtra(android.provider.CalendarContract.Events.TITLE, title == null ? "纪念日" : title);
                    i.putExtra(android.provider.CalendarContract.Events.DESCRIPTION, desc == null ? "" : desc);
                    i.putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin);
                    i.putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, end);
                    i.putExtra(android.provider.CalendarContract.Events.ALL_DAY, true);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Throwable e) { toastText("这台设备没有可用的日历应用"); }
            });
            return true;
        }

        /* ---------- 系统分享（2026-12-31）：把文字/一封信交给别的应用 ---------- */
        @JavascriptInterface
        public void shareText(final String text, final String title) {
            ui("shareText", () -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, title == null ? "" : title);
                    i.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                    startActivity(Intent.createChooser(i, title == null ? "分享" : title));
                } catch (Throwable ignored) {}
            });
        }

        /* ---------- 原生触感（2026-12-31）：XZ.haptic 优先走这一口 ---------- */
        @JavascriptInterface
        public boolean haptic(final int ms) {
            ui("haptic", () -> {
                try {
                    android.os.Vibrator v = (android.os.Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                    if (v == null || !v.hasVibrator()) return;
                    int m = Math.max(1, Math.min(80, ms));
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(android.os.VibrationEffect.createOneShot(m, android.os.VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        v.vibrate(m);
                    }
                } catch (Throwable ignored) {}
            });
            return true;
        }

        @JavascriptInterface
        public void notifyClear(final String cid) {
            final String c = cid == null ? "" : cid;
            if (c.isEmpty()) return;
            ui("notifyClear", () -> {
                try { XzNotifier.cancelGroup(MainActivity.this, c); } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void clearAllUi() {
            ui("clearAllUi", () -> {
                try { XzChatFloat.resetForDataClear(MainActivity.this); }
                catch (Throwable ignored) { try { XzChatFloat.hide(MainActivity.this); } catch (Throwable ignored2) {} }
                try { XzFloatView.hide(MainActivity.this); } catch (Throwable ignored) {}
                try { XzNotifier.cancelAllData(MainActivity.this); } catch (Throwable ignored) {}
                try { XzQuickActionReceiver.cancelWake(MainActivity.this); } catch (Throwable ignored) {}
                try { XzQuickActionReceiver.scheduleReminds(MainActivity.this, "[]"); } catch (Throwable ignored) {}
                try { XzWidgetProvider.clear(MainActivity.this); } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void scheduleWake(final String payload) {
            ui("scheduleWake", () -> XzQuickActionReceiver.scheduleWake(MainActivity.this, payload));
        }

        @JavascriptInterface
        public void cancelWake() {
            ui("cancelWake", () -> XzQuickActionReceiver.cancelWake(MainActivity.this));
        }

        /** 健康提醒预排（2026-12-20）：网页交来未来 48 小时的提醒清单 JSON，
            原生存盘并用系统闹钟逐条排上；网页进程被收走时到点直接弹通知。 */
        @JavascriptInterface
        public void scheduleReminds(final String payload) {
            ui("scheduleReminds", () -> XzQuickActionReceiver.scheduleReminds(MainActivity.this, payload));
        }

        /* ---- 保活体检（2026-12-04）----
           用户要的是 QQ/微信那种「一直在」：前台 Service + 事件闹钟之外，
           真正决定国产 ROM 上活不活得下去的还有三格——电池优化白名单、
           精确闹钟、自启动/后台运行。这一组只读状态 + 三个跳转，不偷偷改系统设置。 */
        @JavascriptInterface
        public String keepHealth() {
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                boolean ignoring = true;
                try {
                    android.os.PowerManager pm = (android.os.PowerManager)
                        getSystemService(Context.POWER_SERVICE);
                    /* 读不到时按「已放行」画：宁可少劝一次，也别把正常机器说成没白名单。 */
                    ignoring = pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
                } catch (Throwable e) { ignoring = true; }
                o.put("batteryIgnoring", ignoring);
                boolean powerSave = false;
                try {
                    android.os.PowerManager pm2 = (android.os.PowerManager)
                        getSystemService(Context.POWER_SERVICE);
                    powerSave = pm2 != null && pm2.isPowerSaveMode();
                } catch (Throwable e) { powerSave = false; }
                o.put("powerSave", powerSave);
                boolean exact = true;
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                        exact = am == null || am.canScheduleExactAlarms();
                    }
                } catch (Throwable e) { exact = true; }
                o.put("exactAlarm", exact);
                o.put("service", XzKeepAliveService.running);
                o.put("wanted", XzKeepAliveService.isWanted(MainActivity.this));
                o.put("oem", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
                o.put("api", Build.VERSION.SDK_INT);
                /* 上一次真跳过的时刻（0＝从没跳过）：停在一小时前＝闹钟被 ROM 压了。 */
                o.put("lastTick", XzQuickActionReceiver.lastTick(MainActivity.this));
                o.put("lastRevive", XzQuickActionReceiver.lastRevive(MainActivity.this));
                /* 最近心跳账本（2026-12-30）：逗号分隔 ms，网页算近 24 小时次数与最长间隔。 */
                o.put("tickHistory", XzQuickActionReceiver.tickHistory(MainActivity.this));
                /* 本次前台服务真正开始的时刻（2026-12-30）：设置页按真实钟点记保活时段。 */
                o.put("since", XzKeepAliveService.since(MainActivity.this));
                /* 原生端自己的近 7 天保活区间（2027-01-01）：WebView 没活着也照记。 */
                o.put("nativeLog", XzKeepAliveService.nativeLogJson(MainActivity.this));
                return o.toString();
            } catch (Throwable e) { return "{}"; }
        }

        /** 设置页「打一拍」：当场走一遍心跳同一条路（只为真机自检，不改任何状态）。 */
        @JavascriptInterface
        public void tickNow() {
            ui("tickNow", () -> XzQuickActionReceiver.tickNow(MainActivity.this));
        }

        /** 系统「不限制耗电」对话框。部分 ROM 没有这一页，退到电池优化列表。 */
        @JavascriptInterface
        public void requestIgnoreBattery() {
            ui("requestBattery", () -> {
                try {
                    Intent i = new Intent(
                        android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(
                            android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                    } catch (Exception ignored) { gotoAppDetails(); }
                }
            });
        }

        /** 精确闹钟授权页（13+ 默认关）：不开就只能退成 allowWhileIdle，到点会漂。 */
        @JavascriptInterface
        public void openExactAlarmSettings() {
            ui("exactAlarm", () -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        startActivity(new Intent(
                            android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            Uri.parse("package:" + getPackageName())));
                        return;
                    }
                } catch (Exception ignored) {}
                gotoAppDetails();
            });
        }

        /** 自启动/后台运行：没有统一入口，按厂商组件逐个试，失败退应用详情页。 */
        @JavascriptInterface
        public void openAutoStart() {
            ui("autoStart", () -> {
                String b = (Build.MANUFACTURER == null ? "" : Build.MANUFACTURER).toLowerCase();
                String[][] list;
                if (b.contains("xiaomi") || b.contains("redmi") || b.contains("poco")) {
                    list = new String[][]{
                        {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"}};
                } else if (b.contains("huawei") || b.contains("honor")) {
                    list = new String[][]{
                        {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                        {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"}};
                } else if (b.contains("oppo") || b.contains("realme") || b.contains("oneplus")) {
                    list = new String[][]{
                        {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
                        {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
                        {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"}};
                } else if (b.contains("vivo") || b.contains("iqoo")) {
                    list = new String[][]{
                        {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
                        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"}};
                } else if (b.contains("meizu")) {
                    list = new String[][]{
                        {"com.meizu.safe", "com.meizu.safe.permission.SmartBGActivity"}};
                } else if (b.contains("samsung")) {
                    list = new String[][]{
                        {"com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"}};
                } else {
                    list = new String[0][];
                }
                for (String[] c : list) {
                    try {
                        Intent i = new Intent();
                        i.setComponent(new android.content.ComponentName(c[0], c[1]));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                        return;
                    } catch (Exception ignored) {}
                }
                gotoAppDetails();
            });
        }

        private void gotoAppDetails() {
            try {
                startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())));
            } catch (Exception ignored) {}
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
        public void chatFloatPark() {
            ui("chatFloatPark", () -> XzChatFloat.park(MainActivity.this));
        }

        @JavascriptInterface
        public void chatFloatResetSize(final String mode) {
            ui("chatFloatResetSize", () -> XzChatFloat.resetSize(MainActivity.this, mode));
        }

        /* 原生自由尺寸回读（2027-01-01）：设置页打开时把原生拖出来的宽高同步回网页预览。 */
        @JavascriptInterface
        public String chatFloatCustomSize(final String mode) {
            try { return XzChatFloat.customSizeDp(MainActivity.this, mode); } catch (Throwable e) { return ""; }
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

        /* ---------- 系统原生小窗（画中画，2026-12-23）---------- */
        @JavascriptInterface
        public boolean nativePipSupported() {
            return canNativePip();
        }

        @JavascriptInterface
        public boolean enterNativePip() {
            runOnUiThread(() -> {
                if (!enterPipNow()) toastText("当前系统不支持原生小窗");
            });
            return canNativePip();
        }

        @JavascriptInterface
        public boolean inPip() {
            return inPip;
        }


        /* 悬浮窗授权状态与跳转：特殊权限 requestPermissions 弹不出来，
           只能跳 ACTION_MANAGE_OVERLAY_PERMISSION 让用户手动放行（通话浮窗同款）。 */
        @JavascriptInterface
        public boolean canDrawOverlays() {
            return XzChatFloat.canDraw(MainActivity.this);
        }

        /* 用户是不是正在聊天小窗里操作（2026-12-04 二轮）：网页切人前问这一枚。
           正用着就别把窗切走（切人会重载网页、丢草稿/光标），那条消息改走系统通知。 */
        @JavascriptInterface
        public boolean chatFloatBusy() {
            try { return XzChatFloat.isBusy(); } catch (Throwable e) { return false; }
        }

        /* 小窗是不是收成了小球（2026-12-05，用户：「缩成圆形的悬浮小框，无法触发后台通知弹窗」）：
           notify.js 判「小窗已经显示了就不弹系统通知」时，只信 JS 里那枚镜像不够——
           收球是用户在别的应用上点的，那一刻主 WebView 常被冻住，notifyCollapsed
           那发 evaluateJavascript 不一定跑得到，镜像停在 false，通知就一直被压掉。
           这里把原生真状态同步给网页读（同步桥，老包没这枚方法时网页自己回落镜像）。 */
        @JavascriptInterface
        public boolean chatFloatCollapsed() {
            try { return XzChatFloat.isCollapsed(); } catch (Throwable e) { return false; }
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

        /* 常驻保活通知的控制条内容（2026-12-31）：{cid,name,last,unread,night}。 */
        @JavascriptInterface
        public void keepBar(final String json) {
            try {
                org.json.JSONObject o = new org.json.JSONObject(json == null ? "{}" : json);
                final String cid = o.optString("cid", "");
                final String name = o.optString("name", "");
                final String last = o.optString("last", "");
                final int unread = o.optInt("unread", 0);
                final boolean night = o.optBoolean("night", false);
                ui("keepBar", () -> XzKeepAliveService.setBar(MainActivity.this, cid, name, last, unread, night));
            } catch (Throwable ignored) {}
        }

        /* ---------- 本机系统朗读（2026-12-31）：TextToSpeech，离线、免 Key ---------- */
        @JavascriptInterface
        public boolean ttsAvailable() {
            try { return XzTts.available(MainActivity.this); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean ttsSpeak(final String text, final float rate) {
            try {
                return XzTts.speak(MainActivity.this, text, rate, () -> {
                    try {
                        XzBridge.eval("try{document.dispatchEvent(new CustomEvent('xz:tts-done'))}catch(e){}");
                    } catch (Throwable ignored) {}
                });
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public void ttsStop() {
            try { XzTts.stop(); } catch (Throwable ignored) {}
        }
        @JavascriptInterface
        public String ttsVoices() {
            try { return XzTts.voices(MainActivity.this); } catch (Throwable e) { return "[]"; }
        }
        @JavascriptInterface
        public void ttsSetVoice(final String id) {
            try { XzTts.setVoice(MainActivity.this, id == null ? "" : id); } catch (Throwable ignored) {}
        }

        /* ---------- 厂商后台限制一键直达（2027-01-01） ---------- */
        @JavascriptInterface
        public String oemInfo() {
            try { return XzOemGuide.info(MainActivity.this); } catch (Throwable e) { return "{}"; }
        }
        @JavascriptInterface
        public void openOem(final String key) {
            ui("openOem", () -> { try { XzOemGuide.open(MainActivity.this, key); } catch (Throwable ignored) {} });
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

        /* ---------- 导出落盘（2026-11-28，2026-12-01 补两条兜底） ----------
           用户报「APK 无法导出数据，没有任何反应」。真因在网页那一侧：
           导出走的是 <a download> + blob: URL，WebView 没有 DownloadListener，
           blob: 也不归 DownloadManager 管，点了就是彻底静默。
           这里让网页把字节以 base64 交上来，原生直接写进系统「下载」目录：
             · Android 10（Q）及以上走 MediaStore.Downloads，不需要任何权限；
             · Q 以下落公共 Downloads 目录，要 WRITE_EXTERNAL_STORAGE，
               没授权就先申请一次，回来再写（那块数据暂存在 pendingSave*）。
           2026-12-01 用户又报「导出数据手机无法下载」，模拟器上量下来是好的
           （小文件到 64MB 都落进了 /sdcard/Download），所以问题在真机的写入通道。
           现在补两条：
             · saveBegin/saveChunk/saveEnd：分片过桥，不再把几十 MB 塞进一次调用；
             · commitBytes 写不进「下载」时自动开系统「另存为」（ACTION_CREATE_DOCUMENT），
               不吃权限、不依赖 MediaStore，用户挑哪儿写哪儿。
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
            return commitBytes(safeName(name), safeMime(mime), bytes);
        }

        /* 分片落盘（2026-12-01）：整包一次过桥时是一根几十 MB 的 base64 字符串，
           老一些的 WebView 上会抛（被网页侧 catch 吞掉，就成了「点了没反应」）。
           这里改成 saveBegin → saveChunk ×N → saveEnd，单片 1MB 上下。
           ⚠ 字节先攒在内存里，saveEnd 才提交：失败时能把整份交给「另存为」，
             不会出现「前半截写进下载、后半截没了」的半截文件。 */
        @JavascriptInterface
        public boolean saveBegin(final String name, final String mime) {
            saveAbort();
            if (name == null || name.isEmpty()) return false;
            streamName = safeName(name);
            streamMime = safeMime(mime);
            streamBuf = new ByteArrayOutputStream(1 << 20);
            return true;
        }

        @JavascriptInterface
        public boolean saveChunk(final String base64) {
            if (streamBuf == null || base64 == null || base64.isEmpty()) return false;
            try {
                streamBuf.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Throwable e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveEnd() {
            if (streamBuf == null) return false;
            final byte[] bytes = streamBuf.toByteArray();
            final String name = streamName, mime = streamMime;
            saveAbort();
            return commitBytes(name, mime, bytes);
        }

        @JavascriptInterface
        public void saveAbort() {
            streamBuf = null;
            streamName = null;
            streamMime = null;
        }

        /* 用户自己挑位置存（2026-12-01）：系统「另存为」对话框，落到哪儿由他定。
           不依赖 MediaStore，也不吃存储权限——所有 ROM 都有这条。 */
        @JavascriptInterface
        public boolean saveFileAs(final String name, final String mime, final String base64) {
            if (name == null || name.isEmpty() || base64 == null || base64.isEmpty()) return false;
            final byte[] bytes;
            try {
                bytes = Base64.decode(base64, Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                return false;
            }
            return startSaveAs(safeName(name), safeMime(mime), bytes);
        }
    }

    /* ---- 导出落盘的通道（Q+ / Q 以下 / 系统「另存为」）---- */
    private static final int REQ_SAVE_FILE = 3301;
    private static final int REQ_SAVE_AS = 3302;
    private String pendingSaveName = null, pendingSaveMime = null;
    private byte[] pendingSaveBytes = null;

    /* 分片写入的暂存（saveBegin…saveEnd） */
    private String streamName = null, streamMime = null;
    private ByteArrayOutputStream streamBuf = null;

    /* 「另存为」对话框那边等着写的字节 */
    private String pendingAsName = null, pendingAsMime = null;
    private byte[] pendingAsBytes = null;

    /* 拍照/语音转文字（2026-12-31） */
    private static final int REQ_CAMERA = 3304;
    private static final int REQ_SPEECH_PERM = 3305;
    private java.io.File pendingPhotoFile = null;
    private boolean pendingSpeechStart = false;
    private android.speech.SpeechRecognizer speech = null;

    private static String safeName(String name) {
        String s = String.valueOf(name == null ? "" : name).replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_").trim();
        return s.isEmpty() ? "xuzika-export" : s;
    }
    private static String safeMime(String mime) {
        return (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime;
    }

    /* 统一的提交口：先写系统「下载」（Q+ 走 MediaStore、Q 以下落公共目录），
       两条都写不进去（某些 ROM 禁第三方写 Downloads）才把选择权交给用户——
       开系统「另存为」，他挑哪儿写哪儿。返回 true 只表示「受理了」。 */
    private boolean commitBytes(String name, String mime, byte[] bytes) {
        if (bytes == null || bytes.length == 0) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (writeToDownloadsQ(name, mime, bytes)) return true;
            return startSaveAs(name, mime, bytes);
        }
        if (checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            pendingSaveName = name;
            pendingSaveMime = mime;
            pendingSaveBytes = bytes;
            runOnUiThread(() -> requestPermissions(
                new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_SAVE_FILE));
            return true;   /* 已受理：授权回来后接着写，回执由那时给 */
        }
        if (writeToDownloadsLegacy(name, bytes)) return true;
        return startSaveAs(name, mime, bytes);
    }

    /* 开系统「另存为」：ACTION_CREATE_DOCUMENT 是所有 ROM 都认的那一条，
       不需要权限、不需要 MediaStore，也没有「保存目录不存在」这种事。 */
    private boolean startSaveAs(String name, String mime, byte[] bytes) {
        if (bytes == null || bytes.length == 0) return false;
        pendingAsName = name;
        pendingAsMime = mime;
        pendingAsBytes = bytes;
        try {
            runOnUiThread(() -> {
                try {
                    Intent it = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    it.addCategory(Intent.CATEGORY_OPENABLE);
                    it.setType(safeMime(pendingAsMime));
                    it.putExtra(Intent.EXTRA_TITLE, pendingAsName == null ? "xuzika-export" : pendingAsName);
                    startActivityForResult(it, REQ_SAVE_AS);
                } catch (Throwable e) {
                    pendingAsBytes = null;
                    toastText("这台机器没有可用的保存窗口，导出没写成");
                }
            });
            return true;
        } catch (Throwable e) {
            pendingAsBytes = null;
            return false;
        }
    }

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
                    "已存到「下载」：" + name + "（文件管理里能看到）", android.widget.Toast.LENGTH_LONG).show();
            } catch (Exception ignored) {}
        });
    }

    private void toastText(String text) {
        runOnUiThread(() -> {
            try {
                android.widget.Toast.makeText(MainActivity.this, text, android.widget.Toast.LENGTH_LONG).show();
            } catch (Exception ignored) {}
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_SPEECH_PERM) {
            boolean ok = grantResults.length > 0
                && grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            if (pendingSpeechStart && ok) { pendingSpeechStart = false; startSpeechNow(); }
            else if (pendingSpeechStart) { pendingSpeechStart = false; dispatchSpeech("", false, "perm"); }
            return;
        }
        if (requestCode != REQ_SAVE_FILE) return;
        String name = pendingSaveName;
        byte[] bytes = pendingSaveBytes;
        pendingSaveName = null; pendingSaveMime = null; pendingSaveBytes = null;
        if (name == null || bytes == null) return;
        boolean ok = grantResults.length > 0
            && grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED
            && writeToDownloadsLegacy(name, bytes);
        if (!ok) {
            /* 权限没给：不再只留一句「没写成」，直接把「另存为」摆出来——
               那条路不吃存储权限，用户挑个位置就能存下来。 */
            if (!startSaveAs(name, "application/octet-stream", bytes)) {
                toastText("没拿到存储权限，导出没写成");
            }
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

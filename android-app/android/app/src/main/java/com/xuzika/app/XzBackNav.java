package com.xuzika.app;

import android.app.Activity;
import android.os.SystemClock;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

/* ---------- 安卓返回键 / 侧滑返回：先撤网页那一层，撤到桌面才收后台（2026-11-26） ----------
   用户报的：在 APK 里点进某个功能，从边缘侧滑返回，整个应用当场关掉。
   病根：Capacitor 7 核心不接管返回，网页侧虽然有层栈与 XZ.back，
   但壳里没有任何人去拨；onBackPressed 落到系统默认动作就是 finish()。

   这一层只做两件事：
   · 网页每次算完「现在还有没有可撤的层」报给 window.XZBack.setCanBack；
   · 原生按下返回：有层就调 window.__xzBack() 就地撤一层；
     没层（已在聊天桌面根上）第一下只提醒，两秒内再按一下 moveTaskToBack
     收进后台——不 finish，回来还是原样。

   为什么不让原生直接 webView.goBack()：网页的返回走 XZ.back（带上一页与参数），
   不是裸历史；让网页自己撤，才不会退错一层。 */
public class XzBackNav {

    private static final long ROOT_BACK_GAP = 2000;
    private static long rootBackAt = 0;

    /* JS 桥线程写、UI 线程读：只在真变化时写，volatile 一个布尔够。 */
    private static volatile boolean canBack = false;
    private static WebView host = null;

    public static void register(WebView web) {
        if (host != null && host != web) release(host);
        host = web;
        canBack = false;
        rootBackAt = 0;
        web.addJavascriptInterface(new Bridge(), "XZBack");
    }

    public static void release(WebView web) {
        if (host != web) return;
        host = null;
        canBack = false;
        rootBackAt = 0;
        try { web.removeJavascriptInterface("XZBack"); } catch (Exception ignored) { }
    }

    /* true＝这一发已处理，别再交给 Activity（那边的默认动作是关闭应用）。 */
    static boolean handle(Activity act) {
        WebView web = host;
        if (act == null) return false;
        try {
            if (canBack && web != null) {
                /* 回执也认：canBack 是上一帧的读数，万一这会儿已经没层
                   （刚撤完最后一层，报信还没到），网页会回 false/null。 */
                web.evaluateJavascript("window.__xzBack&&window.__xzBack()", value -> {
                    if (host != web) return;
                    if (value == null || "false".equals(value) || "null".equals(value)) rootBack(act, web);
                });
                return true;
            }
            rootBack(act, web);
            return true;
        } catch (Exception e) {
            /* 桥拆了／WebView 已销毁：交回系统原来的动作，别卡住返回键。 */
            return false;
        }
    }

    private static void rootBack(Activity act, WebView web) {
        long now = SystemClock.elapsedRealtime();
        if (rootBackAt > 0 && now - rootBackAt <= ROOT_BACK_GAP) {
            rootBackAt = 0;
            try { act.moveTaskToBack(true); } catch (Exception ignored) { /* 缩不了就留在原地 */ }
            return;
        }
        rootBackAt = now;
        if (web == null) { fallbackHint(act); return; }
        try {
            web.evaluateJavascript("window.__xzBackHome&&window.__xzBackHome()", value -> {
                if (value == null || "null".equals(value) || "false".equals(value)) fallbackHint(act);
            });
        } catch (Exception e) {
            fallbackHint(act);
        }
    }

    private static void fallbackHint(Activity act) {
        try { Toast.makeText(act, "再按一次回手机桌面", Toast.LENGTH_SHORT).show(); } catch (Exception ignored) { }
    }

    public static class Bridge {
        @JavascriptInterface
        public void setCanBack(boolean v) { canBack = v; }
    }
}

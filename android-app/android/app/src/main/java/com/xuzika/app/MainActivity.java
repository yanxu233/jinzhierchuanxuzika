package com.xuzika.app;

import android.os.Bundle;
import android.webkit.WebView;

import com.capacitorjs.plugins.localnotifications.LocalNotificationsPlugin;
import com.getcapacitor.BridgeActivity;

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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalNotificationsPlugin.class);
        registerPlugin(XzKeepAlivePlugin.class);
        super.onCreate(savedInstanceState);

        /* 长按图片不再交给 WebView 自己处理（2026-11-24，红米 K80 实报「长按头像
           卡顿死机」）。网页侧已经在 #cxAva 的 touchstart 上 preventDefault 了；
           这里再补一道原生兜底：个别 WebView 会在 JS 之前就把长按判成「取图/拖图」，
           原生菜单/拖影一出来，整页会卡在选区态。
           ⚠ 只拦图片（含图片链接）：输入框的长按选字/光标、正文的长按选字都不动——
           返回 false 就把事件交回 WebView 原来的处理。 */
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv != null) {
            wv.setOnLongClickListener(v -> {
                WebView.HitTestResult hit = wv.getHitTestResult();
                int type = hit == null ? WebView.HitTestResult.UNKNOWN_TYPE : hit.getType();
                return type == WebView.HitTestResult.IMAGE_TYPE
                    || type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE;
            });
        }
    }
}

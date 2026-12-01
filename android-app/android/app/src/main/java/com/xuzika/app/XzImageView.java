package com.xuzika.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

/**
 * 悬浮小窗点图后的全屏看图（系统级 TYPE_APPLICATION_OVERLAY）。
 *
 * 为什么不在浮窗里直接放大：浮窗只有 320×300dp，原图在里面只能缩着看；
 * 这里另开一层全屏的暗底，图按 CENTER_INSIDE 铺满，点背景或右上角 × 收起。
 * 字节由网页以 dataURL 经 XZAndroid.showFloatImage 交来，用 XzBitmap 下采样解码，
 * 不落文件、不需要 FileProvider；也不依赖 WebView（游戏在前台时也能看）。
 */
public final class XzImageView {

    private static FrameLayout root;
    private static WindowManager wm;

    private XzImageView() {}

    static void show(Context c, String dataUrl) {
        hide();
        Bitmap bmp = XzBitmap.decodeDataUrl(dataUrl, 2048);
        if (bmp == null) {
            try { android.widget.Toast.makeText(c, "这张图读不出来", android.widget.Toast.LENGTH_SHORT).show(); } catch (Exception ignored) {}
            return;
        }
        try {
            wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
            if (wm == null) return;
            FrameLayout r = new FrameLayout(c);
            r.setBackgroundColor(0xE6000000);
            ImageView iv = new ImageView(c);
            iv.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
            iv.setImageBitmap(bmp);
            FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
            ilp.setMargins(dp(c, 12), dp(c, 40), dp(c, 12), dp(c, 24));
            r.addView(iv, ilp);
            TextView x = new TextView(c);
            x.setText("×");
            x.setGravity(Gravity.CENTER);
            x.setTextSize(20);
            x.setTextColor(0xFFF7F7F7);
            GradientDrawable bg = new GradientDrawable();
            bg.setShape(GradientDrawable.OVAL);
            bg.setColor(0x44FFFFFF);
            x.setBackground(bg);
            x.setOnClickListener(v -> hide());
            FrameLayout.LayoutParams xlp = new FrameLayout.LayoutParams(dp(c, 36), dp(c, 36));
            xlp.gravity = Gravity.TOP | Gravity.END;
            xlp.topMargin = dp(c, 24);
            xlp.rightMargin = dp(c, 14);
            r.addView(x, xlp);
            r.setOnClickListener(v -> hide());
            WindowManager.LayoutParams wlp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                android.graphics.PixelFormat.TRANSLUCENT);
            wlp.gravity = Gravity.TOP | Gravity.START;
            root = r;
            wm.addView(root, wlp);
        } catch (Throwable e) {
            root = null;
            try { android.widget.Toast.makeText(c, "打不开这张图", android.widget.Toast.LENGTH_SHORT).show(); } catch (Exception ignored) {}
        }
    }

    static void hide() {
        if (root == null) return;
        try { if (root.getParent() != null && wm != null) wm.removeView(root); } catch (Exception ignored) {}
        root = null;
    }

    private static int dp(Context c, int v) {
        return Math.round(v * c.getResources().getDisplayMetrics().density);
    }
}

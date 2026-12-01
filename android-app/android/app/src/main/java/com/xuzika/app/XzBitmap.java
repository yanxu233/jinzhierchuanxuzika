package com.xuzika.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

/**
 * 头像/缩略图的统一解码口。
 *
 * 为什么单独一支：头像来自网页交上来的 dataURL，可能是用户相册里原尺寸的照片
 * （4000×3000 解出来就是 48MB）。通知、小组件、快捷方式、聊天小窗都各自解一遍，
 * 以前直接 decodeByteArray —— 大图在 UI 线程上就是 OutOfMemoryError（Error 不是
 * Exception，兜不住就是进程死）。这里统一先探尺寸、按 maxDim 下采样，再解。
 *
 * ⚠ maxDim 是「最长边最多多少像素」，不是显示尺寸；调用方按自己需要的清晰度给
 * （通知 1024、小窗/快捷方式 256、小组件 144）。
 */
final class XzBitmap {

    private XzBitmap() {}

    static Bitmap decodeDataUrl(String data, int maxDim) {
        if (data == null || data.length() < 32 || !data.startsWith("data:image/")) return null;
        try {
            int comma = data.indexOf(',');
            byte[] bytes = Base64.decode(comma >= 0 ? data.substring(comma + 1) : data, Base64.DEFAULT);
            BitmapFactory.Options probe = new BitmapFactory.Options();
            probe.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, probe);
            if (probe.outWidth <= 0 || probe.outHeight <= 0) return null;
            int sample = 1;
            int want = Math.max(16, maxDim);
            while (Math.max(probe.outWidth, probe.outHeight) / sample > want) sample *= 2;
            BitmapFactory.Options opt = new BitmapFactory.Options();
            opt.inSampleSize = sample;
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opt);
        } catch (OutOfMemoryError e) {
            return null;
        } catch (Throwable e) {
            return null;
        }
    }
}

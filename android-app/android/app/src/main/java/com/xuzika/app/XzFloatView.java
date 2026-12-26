package com.xuzika.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

/**
 * 系统级通话悬浮小窗（TYPE_APPLICATION_OVERLAY）。
 *
 * 跟网页里那枚 .call-mini 不是一回事：网页那枚是 App 内的 DOM，切到别的页面就没了；
 * 这一枚挂在 WindowManager 上，App 退到后台、切到微信/桌面都还在。
 *
 * 设计口径：
 *  - 只在 App 不在前台时显示（由网页 visibilitychange 驱动 floatSync/floatHide）；
 *    前台仍用网页那枚小卡，两套不同时亮，避免出现两张小窗。
 *  - 计时原生自算（startAt 由网页交来）——App 在后台 JS 定时器被节流甚至冻结，
 *    靠网页刷字会停在一格；时长账仍由网页的 XZ.callEnd 收，原生只管显示。
 *  - 点击一律唤起 MainActivity，把动作交回网页既有的判定（answer/reject/hangup/restore），
 *    判定与账本只留一份，不在原生里抄第二套。
 *  - 白灰两色，跟站内 .call-mini 同一副纸面语言；夜里由网页传 night=true 换深纸。
 *    不新增色相（冰蓝只标网页里的状态位，这里不铺）。
 */
public final class XzFloatView {
    static final String EXTRA_ACTION = "xzk_float_action";

    private static final String TAG = "XzFloatView";
    private static final String PREFS = "xzk_float";
    private static final String KEY_POS = "pos";
    private static final int CODE_EXPAND = 1, CODE_HANGUP = 2, CODE_ANSWER = 3, CODE_REJECT = 4;

    private static XzFloatView inst;

    private final Context ctx;
    private WindowManager wm;
    private WindowManager.LayoutParams lp;
    private View root;
    private TextView nameText, timeText, primaryText, secondaryText;
    private LinearLayout infoBox, actsBox;
    private ImageView avatarView;
    private TextView avatarLetter;
    private long startAt = 0;
    private boolean video = false;
    private String state = "";
    private String primaryAction = "expand", secondaryAction = "hangup";
    /* 外貌三档（2026-11-30）：网页折好 style 交来，原生只负责照着画。
       classic＝按钮常显（旧样子）；deco＝按钮收起点一下才浮出；
       bubble＝先只留头像＋计时，点一下摊成整张小卡。
       来电那一态强制摊开——接听/拒绝必须一眼能按到，不许藏在点击后面。 */
    private String style = "classic";
    private boolean folded = false;
    private String uiKey = "";
    private Runnable ticker;
    /* 按钮/状态字（2026-12-04 三轮）：网页按语言折好交来，原生只照抄；
       没有载荷时回落简体，行为与以前一样。 */
    private String lbAnswer = "接听", lbReject = "拒绝", lbExpand = "展开", lbHangup = "挂断",
        lbIncoming = "来电", lbCalling = "呼叫中…", lbVoice = "语音", lbVideo = "视频";

    private float downX, downY;
    private int startX, startY;
    private boolean dragging, moved;

    private XzFloatView(Context c) { ctx = c.getApplicationContext(); }

    static XzFloatView get(Context c) {
        if (inst == null) inst = new XzFloatView(c);
        return inst;
    }

    /** 悬浮窗权限（特殊权限，只能跳系统设置页开，不能用 requestPermissions）。 */
    static boolean canDraw(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try { return Settings.canDrawOverlays(c); }
        catch (Exception e) { return false; }
    }

    static void ask(Context c) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + c.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
        } catch (Exception ignored) {}
    }

    /** payload: { state, name, video, startAt, avatar, night, style: classic|deco|bubble } */
    static void show(Context c, String json) {
        /* 原生小窗（画中画）开着时整个应用已经在系统小窗里，别再叠一层通话悬浮窗。 */
        if (MainActivity.pipOn) { hide(c); return; }
        get(c).apply(json);
    }
    static void hide(Context c) { if (inst != null) inst.remove(); }

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                ctx.getResources().getDisplayMetrics()));
    }

    private void apply(String json) {
        try {
            JSONObject o = new JSONObject(json);
            String nextState = o.optString("state", "");
            /* 通话已经结束（close 之前那几帧）：直接收掉，别留一张空窗 */
            if (!"incoming".equals(nextState) && !"calling".equals(nextState)
                    && !"connected".equals(nextState)) { remove(); return; }
            if (!canDraw(ctx)) return;
            final boolean night = o.optBoolean("night", false);
            video = o.optBoolean("video", false);
            startAt = o.optLong("startAt", 0);
            String nextStyle = o.optString("style", "classic");
            if (!"deco".equals(nextStyle) && !"bubble".equals(nextStyle)) nextStyle = "classic";
            style = nextStyle;
            JSONObject lbl = o.optJSONObject("labels");
            if (lbl != null) {
                lbAnswer = lbl.optString("answer", lbAnswer);
                lbReject = lbl.optString("reject", lbReject);
                lbExpand = lbl.optString("expand", lbExpand);
                lbHangup = lbl.optString("hangup", lbHangup);
                lbIncoming = lbl.optString("incoming", lbIncoming);
                lbCalling = lbl.optString("calling", lbCalling);
                lbVoice = lbl.optString("voice", lbVoice);
                lbVideo = lbl.optString("video", lbVideo);
            }

            if (root == null) build(night);
            else paintTheme(night);

            nameText.setText(o.optString("name", "TA"));
            state = nextState;
            /* 换一通／换档位就回到那一档的初始收放态；同一通里反复补发状态不打断
               用户刚点开的按钮（浮窗每次 sync 都会重画文字，不能每次都折回去）。 */
            String key = state + "|" + style;
            if (!key.equals(uiKey)) {
                uiKey = key;
                folded = !"classic".equals(style) && !"incoming".equals(state);
            }
            if ("incoming".equals(state)) {
                primaryText.setText(lbAnswer);  primaryAction = "answer";
                secondaryText.setText(lbReject); secondaryAction = "reject";
                timeText.setText(lbIncoming);
                stopTicker();
            } else if ("calling".equals(state)) {
                primaryText.setText(lbExpand);  primaryAction = "expand";
                secondaryText.setText(lbHangup); secondaryAction = "hangup";
                timeText.setText(lbCalling);
                stopTicker();
            } else {
                primaryText.setText(lbExpand);  primaryAction = "expand";
                secondaryText.setText(lbHangup); secondaryAction = "hangup";
                startTicker();
            }
            setAvatar(o.optString("avatar", ""), o.optString("name", "TA"));
            paintFold();

            if (wm == null) wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            if (root.getParent() == null) {
                lp = params();
                try {
                    wm.addView(root, lp);
                    root.post(() -> clampIntoBounds(false));
                } catch (Exception e) { return; }
            } else if (lp != null) {
                try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                clampIntoBounds(false);
            }
        } catch (Exception ignored) {}
    }

    private WindowManager.LayoutParams params() {
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                android.graphics.PixelFormat.TRANSLUCENT);
        p.gravity = Gravity.TOP | Gravity.START;
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String saved = sp.getString(KEY_POS, "");
        if (saved.indexOf(',') > 0) {
            try {
                String[] a = saved.split(",");
                p.x = Integer.parseInt(a[0]); p.y = Integer.parseInt(a[1]);
            } catch (Exception ignored) {}
        }
        if (p.x == 0 && p.y == 0) {
            /* 首次没位置：右上角，避开状态栏与刘海（状态栏物理高度按 24dp 兜底） */
            p.x = dp(8);
            p.y = dp(40);
        }
        return p;
    }

    /** 当前窗口可用屏幕范围：分屏/旋转取 WindowMetrics，旧系统回落到真实显示尺寸。 */
    private Rect screenBounds() {
        if (wm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                android.view.WindowMetrics metrics = wm.getCurrentWindowMetrics();
                return metrics.getBounds();
            } catch (Exception ignored) {}
        }
        android.util.DisplayMetrics dm = new android.util.DisplayMetrics();
        if (wm != null) wm.getDefaultDisplay().getRealMetrics(dm);
        else dm.setTo(ctx.getResources().getDisplayMetrics());
        return new Rect(0, 0, dm.widthPixels, dm.heightPixels);
    }

    /** 不让小窗被拖丢；松手时再吸到左右边缘，单手更好够到。 */
    private void clampIntoBounds(boolean snap) {
        if (lp == null || root == null || wm == null) return;
        Rect b = screenBounds();
        int w = root.getWidth() > 0 ? root.getWidth() : dp(220);
        int h = root.getHeight() > 0 ? root.getHeight() : dp(52);
        int edge = dp(18);
        lp.x = Math.max(0, Math.min(lp.x, Math.max(0, b.width() - w)));
        lp.y = Math.max(0, Math.min(lp.y, Math.max(0, b.height() - h)));
        if (snap) {
            if (lp.x < edge) lp.x = 0;
            else if (lp.x + w > b.width() - edge) lp.x = Math.max(0, b.width() - w);
            if (lp.y < edge) lp.y = 0;
            else if (lp.y + h > b.height() - edge) lp.y = Math.max(0, b.height() - h);
        }
        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
    }

    private void build(boolean night) {
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.HORIZONTAL);
        box.setGravity(android.view.Gravity.CENTER_VERTICAL);

        FrameLayout avaBox = new FrameLayout(ctx);
        avaBox.setLayoutParams(new LinearLayout.LayoutParams(dp(30), dp(30)));
        avatarView = new ImageView(ctx);
        avatarView.setLayoutParams(new FrameLayout.LayoutParams(dp(30), dp(30)));
        avatarView.setScaleType(ImageView.ScaleType.CENTER_CROP);
        avatarLetter = new TextView(ctx);
        avatarLetter.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        avatarLetter.setGravity(android.view.Gravity.CENTER);
        avatarLetter.setTextColor(Color.parseColor("#8a8a8a"));
        avatarLetter.setTextSize(13);
        avaBox.addView(avatarLetter);
        avaBox.addView(avatarView);
        box.addView(avaBox);

        LinearLayout info = new LinearLayout(ctx);
        infoBox = info;
        info.setOrientation(LinearLayout.VERTICAL);
        /* v533（2026-12-26 用户：「联系人昵称过长时，通话小框无法显示昵称」）：
           原来信息列定宽 78dp、名字单行 Ellipsis，六字昵称只剩三字；现按内容宽
           最宽 120dp，名字最多折 2 行，整名读全（气泡档收起隐藏名字时列自动收窄）。 */
        LinearLayout.LayoutParams ip = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ip.setMargins(dp(7), 0, dp(6), 0);
        info.setLayoutParams(ip);
        nameText = new TextView(ctx);
        nameText.setTextColor(night ? Color.parseColor("#f2f2f2") : Color.parseColor("#242424"));
        nameText.setTextSize(12);
        nameText.setMaxWidth(dp(120));
        nameText.setMaxLines(2);
        nameText.setEllipsize(android.text.TextUtils.TruncateAt.END);
        timeText = new TextView(ctx);
        timeText.setTextColor(night ? Color.parseColor("#9a9a9a") : Color.parseColor("#777777"));
        timeText.setTextSize(10);
        timeText.setSingleLine(true);
        info.addView(nameText);
        info.addView(timeText);
        box.addView(info);

        LinearLayout acts = new LinearLayout(ctx);
        actsBox = acts;
        acts.setOrientation(LinearLayout.HORIZONTAL);
        acts.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        primaryText = actionBtn(acts, night, false);
        secondaryText = actionBtn(acts, night, true);
        box.addView(acts);

        box.setPadding(dp(6), dp(5), dp(6), dp(5));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(11));
        box.setBackground(bg);
        root = box;
        paintTheme(night);
        root.setOnTouchListener(touch);
    }

    /** 一按钮＝一枚 28dp 圆纸片，字 11；次要那枚描边、墨色，主要那枚实底 */
    private TextView actionBtn(LinearLayout parent, boolean night, boolean secondary) {
        TextView t = new TextView(ctx);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(34), dp(28));
        if (secondary) p.setMargins(dp(4), 0, 0, 0);
        t.setLayoutParams(p);
        t.setGravity(android.view.Gravity.CENTER);
        t.setTextSize(11);
        t.setTag(secondary ? "secondary" : "primary");
        parent.addView(t);
        return t;
    }

    private void paintTheme(boolean night) {
        if (root == null) return;
        GradientDrawable bg = (GradientDrawable) root.getBackground();
        bg.setColor(night ? Color.parseColor("#2e2e2e") : Color.parseColor("#ffffff"));
        bg.setStroke(dp(1), night ? Color.parseColor("#3d3d3d") : Color.parseColor("#e2e2e2"));
        nameText.setTextColor(night ? Color.parseColor("#f2f2f2") : Color.parseColor("#242424"));
        timeText.setTextColor(night ? Color.parseColor("#9a9a9a") : Color.parseColor("#777777"));
        for (TextView b : new TextView[]{primaryText, secondaryText}) {
            if (b == null) continue;
            boolean secondary = "secondary".equals(b.getTag());
            GradientDrawable d = new GradientDrawable();
            d.setCornerRadius(dp(14));
            if (secondary) {
                d.setColor(Color.TRANSPARENT);
                d.setStroke(dp(1), night ? Color.parseColor("#5a5a5a") : Color.parseColor("#cfcfcf"));
                b.setTextColor(night ? Color.parseColor("#e0e0e0") : Color.parseColor("#333333"));
            } else {
                d.setColor(night ? Color.parseColor("#e8e8e8") : Color.parseColor("#1f1f1f"));
                b.setTextColor(night ? Color.parseColor("#222222") : Color.parseColor("#ffffff"));
            }
            b.setBackground(d);
        }
    }

    /** 收起/摊开只改 View 可见性，不拆不建（WebView/WindowManager 上的铁律：别在手势里动 DOM/View 树）。 */
    private void paintFold() {
        if (actsBox == null) return;
        actsBox.setVisibility(folded ? View.GONE : View.VISIBLE);
        /* 气泡档收起时把名字也收掉，只留头像＋计时那一小点 */
        if (nameText != null) {
            nameText.setVisibility("bubble".equals(style) && folded ? View.GONE : View.VISIBLE);
        }
        if (root != null && lp != null) root.post(() -> clampIntoBounds(false));
    }

    private void setAvatar(String dataUrl, String name) {
        Bitmap bm = decode(dataUrl, 96);
        if (bm != null) {
            avatarView.setImageBitmap(bm);
            avatarView.setVisibility(View.VISIBLE);
            avatarLetter.setVisibility(View.GONE);
        } else {
            avatarView.setVisibility(View.GONE);
            avatarLetter.setVisibility(View.VISIBLE);
            avatarLetter.setText(name == null || name.isEmpty() ? "·" : name.substring(0, 1));
        }
    }

    /** dataURL → Bitmap，先探尺寸再抽采样，别让大图把 Binder 撑爆（同 XzNotifier.decode） */
    private Bitmap decode(String dataUrl, int maxDim) {
        if (dataUrl == null || dataUrl.length() < 32 || dataUrl.length() > 4000000) return null;
        if (!dataUrl.regionMatches(true, 0, "data:image/", 0, 11)) return null;
        int comma = dataUrl.indexOf(',');
        if (comma < 0) return null;
        byte[] bytes;
        try { bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT); }
        catch (IllegalArgumentException e) { return null; }
        BitmapFactory.Options probe = new BitmapFactory.Options();
        probe.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, probe);
        if (probe.outWidth <= 0 || probe.outHeight <= 0) return null;
        int sample = 1;
        while (Math.max(probe.outWidth, probe.outHeight) / sample > maxDim) sample *= 2;
        BitmapFactory.Options opt = new BitmapFactory.Options();
        opt.inSampleSize = sample;
        try { return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opt); }
        catch (OutOfMemoryError e) { return null; }
    }

    private void startTicker() {
        stopTicker();
        ticker = new Runnable() {
            @Override public void run() {
                if (root == null || !"connected".equals(state)) return;
                long ms = startAt > 0 ? System.currentTimeMillis() - startAt : 0;
                long s = Math.max(0, ms / 1000);
                String txt = (video ? lbVideo : lbVoice) + " · " + (s / 60) + ":"
                        + String.format(java.util.Locale.ROOT, "%02d", s % 60);
                if (!txt.equals(timeText.getText().toString())) timeText.setText(txt);
                if (root != null) root.postDelayed(this, 1000);
            }
        };
        root.post(ticker);
    }

    private void stopTicker() {
        if (ticker != null && root != null) root.removeCallbacks(ticker);
        ticker = null;
    }

    private final View.OnTouchListener touch = new View.OnTouchListener() {
        @Override public boolean onTouch(View v, MotionEvent e) {
            if (lp == null || wm == null) return false;
            switch (e.getAction()) {
                case MotionEvent.ACTION_DOWN:
                    dragging = true; moved = false;
                    downX = e.getRawX(); downY = e.getRawY();
                    startX = lp.x; startY = lp.y;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (!dragging) return false;
                    float dx = e.getRawX() - downX, dy = e.getRawY() - downY;
                    if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return true;
                    moved = true;
                    lp.x = (int) (startX + dx);
                    lp.y = (int) (startY + dy);
                    clampIntoBounds(false);
                    return true;
                case MotionEvent.ACTION_UP:
                    if (!dragging) return false;
                    dragging = false;
                    if (moved) {
                        clampIntoBounds(true);
                        try {
                            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                                    .putString(KEY_POS, lp.x + "," + lp.y).apply();
                        } catch (Exception ignored) {}
                    } else {
                        String action = hitAction(e);
                        if ("__reveal__".equals(action)) { folded = false; paintFold(); }
                        else if ("__fold__".equals(action)) { folded = true; paintFold(); }
                        else send(action);
                    }
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    dragging = false;
                    return true;
            }
            return false;
        }
    };

    /** 落点在哪个按钮上就走哪个动作；装饰/气泡档收起时点空白处＝先浮出按钮，
        摊开后再点空白处＝收回去（不结束通话），按「展开」才回通话页。 */
    private String hitAction(MotionEvent e) {
        if (root == null) return "expand";
        if (!folded) {
            if (hit(primaryText, e)) return primaryAction;
            if (hit(secondaryText, e)) return secondaryAction;
        }
        if (folded) return "__reveal__";
        return "classic".equals(style) || "incoming".equals(state) ? "expand" : "__fold__";
    }

    private boolean hit(View v, MotionEvent e) {
        if (v == null || v.getVisibility() != View.VISIBLE) return false;
        int[] a = new int[2], b = new int[2];
        v.getLocationOnScreen(a);
        root.getLocationOnScreen(b);
        float x = e.getRawX() - b[0], y = e.getRawY() - b[1];
        float l = a[0] - b[0], t = a[1] - b[1];
        /* 热区比按钮本身大一圈，手指按得不准也能中 */
        return x >= l - dp(5) && x <= l + v.getWidth() + dp(5)
                && y >= t - dp(7) && y <= t + v.getHeight() + dp(7);
    }

    private void send(String action) {
        sendAction(ctx, action);
    }

    /** 把一枚浮窗动作送回 App（聊天小窗的通话条也走这里，判定只留网页那一份）。
        action：answer / reject / hangup / expand；不认识的按 expand 处理。 */
    static void sendAction(Context c, String action) {
        int code;
        if ("answer".equals(action)) code = CODE_ANSWER;
        else if ("reject".equals(action)) code = CODE_REJECT;
        else if ("hangup".equals(action)) code = CODE_HANGUP;
        else { action = "expand"; code = CODE_EXPAND; }
        try {
            Intent i = new Intent(c, MainActivity.class);
            i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_NEW_TASK);
            i.putExtra(EXTRA_ACTION, action);
            int f = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent.getActivity(c, code, i, f).send();
        } catch (Exception ignored) {}
    }

    private void remove() {
        stopTicker();
        if (wm != null && root != null && root.getParent() != null) {
            try { wm.removeView(root); } catch (Exception ignored) {}
        }
        root = null;
        lp = null;
        state = "";
        uiKey = "";
        folded = false;
        infoBox = null;
        actsBox = null;
    }
}

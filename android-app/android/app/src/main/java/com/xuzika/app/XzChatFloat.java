package com.xuzika.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.ViewTreeObserver;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.List;

/**
 * 聊天悬浮小窗（系统级，TYPE_APPLICATION_OVERLAY）。
 *
 * 三种模式：
 *   caption＝视频上方的字幕横条，只显示最新一句；
 *   card＝带头像、名字与未读的小卡；
 *   chat＝真正的聊天窗——最近几句＋输入框＋发送，直接在这枚浮窗里回话。
 *
 * ⚠ chat 模式的输入框确实放在浮层里。老口径（AGENTS v158）说「浮层里不放 EditText，
 * 键盘会盖半张卡」，那是因为浮层不参加 Activity 的 resize。这里改成自己监听可见区域，
 * 键盘一顶起来就把整枚窗往上挪（focusInput/kbListener），焦点走了再挪回去——
 * 于是「不用打开主界面也能接着聊」这件事才真的成立。
 *
 * 三种模式共用拖动、右下角缩放与位置记忆；主界面回前台时由网页收掉。
 */
public final class XzChatFloat {

    private static final String PREFS = "xzk_chatfloat";
    private static final String KEY_LAST = "last";
    private static final String KEY_CUSTOM = "custom_";

    private static XzChatFloat inst;

    private final Context ctx;
    private WindowManager wm;
    private WindowManager.LayoutParams lp;
    private View root;
    private View dragHandle;
    private ImageView avatarImg;
    private TextView avatarText, nameText, lastText, badge, captionText, replyText, closeText;
    private TextView chatBadge, typingView, quoteText, quoteClose, quoteCopy, sendText, openText, minText, plusText;
    private LinearLayout plusRow;
    private FrameLayout ballRoot;
    private ImageView ballImg;
    private TextView ballTxt, ballBadge;
    private boolean collapsed = false;
    private int lastSafeTop = 0;
    private Bitmap avatarBmp;
    private float ballDownX, ballDownY;
    private int ballStartX, ballStartY;
    private boolean ballDragging, ballMoved;
    private android.media.MediaPlayer voicePlayer;
    private String seenSig = "";
    private Runnable seenTask = null;
    private View captionDot;
    private LinearLayout bubbleList, quoteBox;
    private EditText input;
    private ScrollView scroll;
    private ResizeGrip grip;
    private boolean night = false;
    private float downX, downY;
    private float sizeDownX, sizeDownY;
    private int startX, startY, startW, startH, baseY, minY;
    private boolean dragging, moved, kbAttached;
    private String cid = "";
    private String mode = "chat";
    private String size = "medium";
    private String currentName = "TA";
    private String currentLast = "";
    /* 字幕横条那一句是谁说的（2026-11-30）：网页按最后一条气泡算好交来——
       「我」或群里的成员名；1:1 里 TA 说话时为空，字幕条保持干净不加前缀。 */
    private String speaker = "";
    private String avatarData = "";
    private List<FloatBubble> currentBubbles = new ArrayList<>();
    /* 收藏架上的表情（2026-12-01）：网页给 stickFav=[{key,thumb}]，和这段对话里
       出现过的那些排在同一条表情条上——收藏的在小窗里终于点得到。 */
    private List<FloatBubble> favStickers = new ArrayList<>();
    private FloatBubble pendingQuote = null;
    private boolean typing = false;
    /* 新消息轻震（2026-11-30）：网页只在「这条不会弹系统通知」时才给 cue，
       这里按 1.5s 节流——一轮说两三条也只震一下。 */
    private long lastCueAt = 0;
    private float alpha = 1f;
    private int unread = 0;
    /* 表情条（2026-11-30）：网页在气泡上只给 media 钥匙，缩略图走 b.thumb。 */
    private HorizontalScrollView stickerBar;
    private LinearLayout stickerRow;
    /* 语音（2026-11-30）：点「语音」开那张小输入卡并直接开录（见 toggleVoice 的注释）。 */
    private TextView micText;
    /* 监视期点名（2026-11-30）：网页算好一句「X 正在看你 · 刚翻了…」，空串＝没在监视。 */
    private TextView watchLine;
    private String watchText = "";
    /* 换一位（2026-11-30）：长按头像摊开最近会话，点谁就把小窗切到谁。 */
    private LinearLayout pickBox, pickList;
    private JSONArray recents = new JSONArray();
    private boolean pickOpen = false;

    /* 浮窗失败足迹（2026-12-01）：同一种原因只记一次，别让 30 秒一次的同步
       把面包屑刷满；权限恢复后清空，下次再丢会重新记一条。 */
    private static String lastSkip = "";
    private static void noteSkip(String why) {
        if (why == null || why.isEmpty() || why.equals(lastSkip)) return;
        lastSkip = why;
        try { XzLog.mark("聊天小窗: " + why); } catch (Throwable ignored) {}
    }
    private static void clearSkip() {
        if (lastSkip.isEmpty()) return;
        lastSkip = "";
        try { XzLog.mark("聊天小窗: 悬浮窗权限已恢复"); } catch (Throwable ignored) {}
    }

    private static final class FloatBubble {
        final String id, from, text, kind, thumb, sticker;
        String senderName = "";
        String audio = "";
        final int dur;
        final long t;
        FloatBubble(String id, String from, String text, String kind, String thumb, int dur, long t) {
            this(id, from, text, kind, thumb, dur, t, "");
        }
        FloatBubble(String id, String from, String text, String kind, String thumb, int dur, long t, String sticker) {
            this.id = id == null ? "" : id;
            this.from = from == null ? "ta" : from;
            this.text = text == null ? "" : text;
            this.kind = kind == null ? "" : kind;
            this.thumb = thumb == null ? "" : thumb;
            this.dur = dur;
            this.t = t;
            this.sticker = sticker == null ? "" : sticker;
        }
    }

    private static final class ScrollKeep {
        final boolean stick;
        final int y;
        final String anchorId;
        final int anchorOffset;
        ScrollKeep(boolean stick, int y, String anchorId, int anchorOffset) {
            this.stick = stick; this.y = y; this.anchorId = anchorId; this.anchorOffset = anchorOffset;
        }
    }

    private static final class BubbleBox extends LinearLayout {
        private final int maxWidth;
        BubbleBox(Context context, int maxWidth) {
            super(context); this.maxWidth = maxWidth;
            setOrientation(VERTICAL);
        }
        @Override protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
            if (maxWidth > 0) {
                int mode = MeasureSpec.getMode(widthMeasureSpec);
                int width = MeasureSpec.getSize(widthMeasureSpec);
                if (width > maxWidth) widthMeasureSpec = MeasureSpec.makeMeasureSpec(maxWidth,
                    mode == MeasureSpec.UNSPECIFIED ? MeasureSpec.AT_MOST : mode);
            }
            super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        }
    }

    private XzChatFloat(Context c) { ctx = c.getApplicationContext(); }

    private static XzChatFloat get(Context c) {
        if (inst == null) inst = new XzChatFloat(c);
        return inst;
    }

    static boolean canDraw(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try { return Settings.canDrawOverlays(c); } catch (Exception e) { return false; }
    }

    /** payload: { cid, name, last, lines?, unread?, avatar?, night?, mode?, size?, safeTop? }。 */
    static void show(Context c, String json) {
        if (json == null || json.trim().isEmpty()) { hide(c); return; }
        try {
            JSONObject o = new JSONObject(json);
            String name = o.optString("name", "");
            String last = o.optString("last", "");
            if (name.isEmpty() && last.isEmpty()) { hide(c); return; }
            XzChatFloat f = get(c);
            if (f.apply(o)) {
                try { f.prefs().edit().putString(KEY_LAST, json).apply(); } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    static void hide(Context c) {
        if (inst == null) return;
        inst.remove();
    }

    static void resetSize(Context c, String mode) {
        String m = normMode(mode);
        try { c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_CUSTOM + m).apply(); }
        catch (Exception ignored) {}
        if (inst != null && m.equals(inst.mode)) inst.remove();
    }

    /** 只清这一模式各档的拖动位置；下次浮出回默认位。 */
    static void resetPos(Context c, String mode) {
        String m = normMode(mode);
        try {
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            SharedPreferences.Editor e = p.edit();
            for (String k : p.getAll().keySet()) {
                if (k.startsWith("pos_" + m + "_") || "pos_ball".equals(k)) e.remove(k);
            }
            e.apply();
        } catch (Exception ignored) {}
        if (inst != null && m.equals(inst.mode)) inst.remove();
    }

    private static String normMode(String m) {
        return "card".equals(m) ? "card" : "caption".equals(m) ? "caption" : "chat";
    }

    private boolean apply(JSONObject o) {
        /* 没权限时原来一声不响地 return：网页以为交出去了，用户只看到「小窗没了」。
           这里落一条足迹（同一种原因只记一次），下次「下载/序字卡-启动-*.txt」
           里就能看到是权限被系统收回，而不是版本坏了。 */
        if (!canDraw(ctx)) { noteSkip("没有悬浮窗权限（系统设置 → 显示在其他应用上层）"); return false; }
        clearSkip();
        String nextMode = normMode(o.optString("mode", "chat"));
        String nextSize = o.optString("size", "medium");
        if (!"small".equals(nextSize) && !"large".equals(nextSize)) nextSize = "medium";
        ScrollKeep keep = collapsed ? null : captureScroll();
        if (!collapsed && root != null && (!nextMode.equals(mode) || !nextSize.equals(size))) { remove(); keep = null; }
        mode = nextMode;
        size = nextSize;
        cid = o.optString("cid", "");
        night = o.optBoolean("night", false);
        currentName = o.optString("name", "TA");
        if (currentName.isEmpty()) currentName = "TA";
        currentLast = o.optString("last", "");
        speaker = o.optString("speaker", "");
        watchText = o.optString("watchText", "");
        avatarData = o.optString("avatar", "");
        unread = o.optInt("unread", 0);
        typing = o.optBoolean("typing", false);
        double a = o.optDouble("alpha", 1.0);
        alpha = (!Double.isNaN(a) && a >= 0.55 && a <= 1.0) ? (float) a : 1f;
        currentBubbles = parseBubbles(o);
        favStickers = parseFavStickers(o);
        /* 「换一位」那一列（2026-11-30）：只 id／名字／未读，不带头像。 */
        JSONArray rc = o.optJSONArray("recents");
        recents = rc == null ? new JSONArray() : rc;
        lastSafeTop = o.optInt("safeTop", 0);
        /* 新消息轻震：整窗与小球两条路都要提示，所以放在 collapsed 分支之前。 */
        if (o.optBoolean("cue", false)) cueVibrate();
        /* 收成小球时只更新球上的头像/未读，不因为 mode/size 变化把球拆成聊天窗。 */
        if (collapsed) {
            int pw = o.optInt("sizeW", 0), ph = o.optInt("sizeH", 0);
            if (pw > 0 && ph > 0) {
                try { prefs().edit().putString(KEY_CUSTOM + mode, dp(pw) + "," + dp(ph)).apply(); } catch (Exception ignored) {}
            }
            if (root == null) buildBall(0, 0);
            if (root == null) return false;
            paintBall();
            root.setAlpha(alpha);
            if (root.getParent() == null) {
                try { wm.addView(root, lp); } catch (Exception e) { remove(); return false; }
            }
            return true;
        }
        /* 预览里拖定的自由尺寸（dp）：写进 custom_<mode>，这一次 build 与以后都照它。
           0＝没拖过，仍走预设/原生自己的手调尺寸（chatFloatResetSize 会清掉这本）。 */
        int sw = o.optInt("sizeW", 0);
        int sh = o.optInt("sizeH", 0);
        if (sw > 0 && sh > 0) {
            int rawW = dp(sw), rawH = dp(sh);
            try {
                prefs().edit().putString(KEY_CUSTOM + mode, rawW + "," + rawH).apply();
            } catch (Exception ignored) {}
            if (root != null && lp != null) {
                int cw = clampWidth(rawW), ch = clampHeight(rawH);
                if (lp.width != cw || lp.height != ch) {
                    lp.width = cw;
                    lp.height = ch;
                    clampPos();
                    fitContent();
                    try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                }
            }
        }
        if (root == null) build(lastSafeTop);
        if (root == null) return false;
        paint();
        restoreScroll(keep);
        root.setAlpha(alpha);
        if (root.getParent() == null) {
            try { wm.addView(root, lp); } catch (Exception e) { remove(); return false; }
        }
        return true;
    }

    private List<FloatBubble> parseBubbles(JSONObject o) {
        List<FloatBubble> out = new ArrayList<>();
        JSONArray arr = o.optJSONArray("bubbles");
        try {
            if (arr != null) {
                for (int i = 0; i < arr.length() && out.size() < 30; i++) {
                    JSONObject b = arr.optJSONObject(i);
                    if (b == null) continue;
                    String text = b.optString("text", "").trim();
                    if (text.isEmpty()) continue;
                    FloatBubble fb = new FloatBubble(b.optString("id", ""), b.optString("from", "ta"),
                        text, b.optString("kind", ""), b.optString("thumb", ""), b.optInt("dur", 0), b.optLong("t", 0),
                        b.optString("sticker", ""));
                    fb.senderName = b.optString("senderName", "");
                    fb.audio = b.optString("audio", "");
                    out.add(fb);
                }
                return out;
            }
        } catch (Exception ignored) {}
        for (String s : parseLines(o.optJSONArray("lines"))) {
            String from = s.startsWith("我：") ? "me" : s.startsWith("TA：") ? "ta" : "system";
            String text = s.startsWith("我：") || s.startsWith("TA：") ? s.substring(2) : s.startsWith("· ") ? s.substring(2) : s;
            out.add(new FloatBubble("", from, text, "", "", 0, 0));
        }
        return out;
    }

    /* 收藏架上的表情（2026-12-01）：网页给的是一串 {key,thumb}，与气泡同一套画法，
       只是它们不占聊天气泡的位置——直接进表情条。 */
    private List<FloatBubble> parseFavStickers(JSONObject o) {
        List<FloatBubble> out = new ArrayList<>();
        JSONArray arr = o == null ? null : o.optJSONArray("stickFav");
        try {
            if (arr != null) {
                for (int i = 0; i < arr.length() && out.size() < 8; i++) {
                    JSONObject f = arr.optJSONObject(i);
                    if (f == null) continue;
                    String key = f.optString("key", "");
                    if (key.isEmpty()) continue;
                    out.add(new FloatBubble("", "me", "[表情]", "sticker", f.optString("thumb", ""), 0, 0, key));
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    private List<String> parseLines(JSONArray arr) {
        List<String> out = new ArrayList<>();
        if (arr == null) return out;
        try {
            for (int i = 0; i < arr.length() && out.size() < 30; i++) {
                String s = arr.optString(i, "").trim();
                if (!s.isEmpty()) out.add(s.length() > 120 ? s.substring(0, 120) + "…" : s);
            }
        } catch (Exception ignored) {}
        return out;
    }

    private void build(int safeTop) {
        wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        if (wm == null) return;
        /* ⚠ 网页交上来的 safeTop 是 CSS px≈dp（读的是 --xzk-safe-top），
           WindowManager 的坐标是物理 px。高密度机（K80 2.75x）直接当 px 用，
           浮窗顶部上限会小一倍多，能拖到状态栏/挖孔底下。 */
        minY = dp(Math.max(0, safeTop)) + dp(4);
        if ("card".equals(mode)) buildCard();
        else if ("chat".equals(mode)) buildChat();
        else buildCaption();
        bindDrag(dragHandle != null ? dragHandle : root);

        int x = 0;
        int y = ("card".equals(mode) ? dp(112) : "chat".equals(mode) ? dp(70) : dp(50)) + minY;
        try {
            String s = prefs().getString(posKey(), "");
            if (s != null && s.contains(",")) {
                String[] p = s.split(",");
                x = Integer.parseInt(p[0]);
                y = Integer.parseInt(p[1]);
            }
        } catch (Exception ignored) {}
        int width;
        int height;
        if ("card".equals(mode)) {
            width = dp("small".equals(size) ? 250 : "large".equals(size) ? 326 : 286);
            height = ViewGroup.LayoutParams.WRAP_CONTENT;
        } else if ("chat".equals(mode)) {
            width = dp("small".equals(size) ? 260 : "large".equals(size) ? 380 : 320);
            height = dp("small".equals(size) ? 220 : "large".equals(size) ? 380 : 300);
        } else {
            width = Math.max(dp(220), screenBounds().width() - dp(24));
            height = captionHeight();
        }
        try {
            String custom = prefs().getString(KEY_CUSTOM + mode, "");
            if (custom != null && custom.contains(",")) {
                String[] p = custom.split(",");
                width = Integer.parseInt(p[0]);
                height = Integer.parseInt(p[1]);
            }
        } catch (Exception ignored) {}
        width = clampWidth(width);
        height = clampHeight(height);
        lp = new WindowManager.LayoutParams(
            width,
            height,
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            android.graphics.PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = x;
        lp.y = y;
        clampPos();
        fitContent();
    }

    private void buildCaption() {
        FrameLayout box = new FrameLayout(ctx);
        captionText = new TextView(ctx);
        captionText.setGravity(Gravity.CENTER);
        captionText.setSingleLine(true);
        captionText.setEllipsize(TextUtils.TruncateAt.END);
        captionText.setTextSize(TypedValue.COMPLEX_UNIT_SP,
            "small".equals(size) ? 12f : "large".equals(size) ? 15f : 13.5f);
        captionText.setPadding(dp(22), 0, dp(22), 0);
        FrameLayout.LayoutParams tlp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        tlp.rightMargin = dp(18);
        box.addView(captionText, tlp);
        /* 未读点：字幕条只在左边亮一枚很小的点，不加字、不抢视频的视线。 */
        captionDot = new View(ctx);
        captionDot.setBackground(circle(0xFFF7F7F7));
        captionDot.setVisibility(View.GONE);
        FrameLayout.LayoutParams dlp = new FrameLayout.LayoutParams(dp(6), dp(6));
        dlp.gravity = Gravity.START | Gravity.CENTER_VERTICAL;
        dlp.leftMargin = dp(9);
        box.addView(captionDot, dlp);
        grip = new ResizeGrip(ctx, 0x99FFFFFF);
        FrameLayout.LayoutParams glp = new FrameLayout.LayoutParams(dp(26), dp(26));
        glp.gravity = Gravity.BOTTOM | Gravity.END;
        box.addView(grip, glp);
        bindResize(grip);
        dragHandle = null;
        root = box;
    }

    private void buildCard() {
        int avatar = dp("small".equals(size) ? 34 : "large".equals(size) ? 44 : 38);
        int pad = dp("small".equals(size) ? 8 : 10);
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(pad, dp(8), pad, dp(8));

        avatarImg = new ImageView(ctx);
        avatarImg.setScaleType(ImageView.ScaleType.CENTER_CROP);
        avatarImg.setClipToOutline(true);
        avatarImg.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        avatarImg.setBackground(circle(0xFFEDEDED));
        avatarImg.setVisibility(View.GONE);
        row.addView(avatarImg, new LinearLayout.LayoutParams(avatar, avatar));

        avatarText = new TextView(ctx);
        avatarText.setGravity(Gravity.CENTER);
        avatarText.setTextSize(TypedValue.COMPLEX_UNIT_SP, "large".equals(size) ? 18f : 16f);
        avatarText.setBackground(circle(0xFFEDEDED));
        row.addView(avatarText, new LinearLayout.LayoutParams(avatar, avatar));

        LinearLayout mid = new LinearLayout(ctx);
        mid.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        mlp.leftMargin = dp(10);

        nameText = new TextView(ctx);
        nameText.setTextSize(TypedValue.COMPLEX_UNIT_SP, "large".equals(size) ? 15f : 14f);
        nameText.setSingleLine(true);
        mid.addView(nameText);

        lastText = new TextView(ctx);
        lastText.setTextSize(TypedValue.COMPLEX_UNIT_SP, "large".equals(size) ? 13f : 12f);
        lastText.setSingleLine(true);
        lastText.setEllipsize(TextUtils.TruncateAt.END);
        mid.addView(lastText);
        row.addView(mid, mlp);

        badge = new TextView(ctx);
        badge.setGravity(Gravity.CENTER);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        badge.setTextColor(Color.WHITE);
        badge.setBackground(pill(0xFF4A4A4A));
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(dp(18), dp(18));
        blp.rightMargin = dp(6);
        badge.setVisibility(View.GONE);
        row.addView(badge, blp);

        replyText = new TextView(ctx);
        replyText.setText("回");
        replyText.setGravity(Gravity.CENTER);
        replyText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        replyText.setBackground(pill(0xFFE9E9E9));
        replyText.setPadding(dp(12), dp(6), dp(12), dp(6));
        row.addView(replyText);

        closeText = new TextView(ctx);
        closeText.setText("×");
        closeText.setGravity(Gravity.CENTER);
        closeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        closeText.setPadding(dp(9), dp(2), dp(4), dp(2));
        row.addView(closeText);

        grip = new ResizeGrip(ctx, night ? 0x99A8A8A8 : 0x996B6B6B);
        row.addView(grip, new LinearLayout.LayoutParams(dp(20), ViewGroup.LayoutParams.MATCH_PARENT));
        bindResize(grip);
        dragHandle = null;
        root = row;
    }

    /** chat＝最近几句＋输入行；头那一行是拖拽把手，正文可滚，输入与发送不参与拖拽。 */
    private void buildChat() {
        int paper = night ? 0xFF2A2A2A : 0xFFFFFFFF;
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;

        FrameLayout wrapper = new FrameLayout(ctx);
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(12), dp(4), dp(12), dp(8));

        LinearLayout head = new LinearLayout(ctx);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(dp(2), dp(4), dp(2), dp(6));
        /* 头一行先给一枚小头像，再是名字与 ×；这样聊天窗跟小卡是同一副脸，
           不是一张陌生文字条。 */
        int av = dp(24);
        avatarImg = new ImageView(ctx);
        avatarImg.setScaleType(ImageView.ScaleType.CENTER_CROP);
        avatarImg.setClipToOutline(true);
        avatarImg.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        avatarImg.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        avatarImg.setVisibility(View.GONE);
        LinearLayout.LayoutParams avlp = new LinearLayout.LayoutParams(av, av);
        avlp.rightMargin = dp(7);
        head.addView(avatarImg, avlp);
        avatarText = new TextView(ctx);
        avatarText.setGravity(Gravity.CENTER);
        avatarText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        avatarText.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        avatarText.setTextColor(ink);
        LinearLayout.LayoutParams atlp = new LinearLayout.LayoutParams(av, av);
        atlp.rightMargin = dp(7);
        head.addView(avatarText, atlp);
        nameText = new TextView(ctx);
        nameText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        nameText.setTextColor(ink);
        nameText.setSingleLine(true);
        nameText.setEllipsize(TextUtils.TruncateAt.END);
        head.addView(nameText, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        chatBadge = new TextView(ctx);
        chatBadge.setGravity(Gravity.CENTER);
        chatBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        chatBadge.setTextColor(Color.WHITE);
        chatBadge.setBackground(pill(night ? 0xFF6A6A6A : 0xFF4A4A4A));
        chatBadge.setPadding(dp(6), dp(2), dp(6), dp(2));
        chatBadge.setVisibility(View.GONE);
        head.addView(chatBadge);
        /* 「−」收成一枚头像球：打游戏时整窗太挡，点球再展开。 */
        minText = new TextView(ctx);
        minText.setText("−");
        minText.setGravity(Gravity.CENTER);
        minText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        minText.setTextColor(ink2);
        minText.setPadding(dp(8), dp(0), dp(8), dp(0));
        minText.setOnClickListener(v -> collapse());
        head.addView(minText);
        /* 头行「↗」：把 app 拉到前台并打开这一位聊天（沿用通知 cid 那条唤回路径）。
           名字同一点击，游戏里想回整页时不用找桌面图标。 */
        openText = new TextView(ctx);
        openText.setText("↗");
        openText.setGravity(Gravity.CENTER);
        openText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        openText.setTextColor(ink2);
        openText.setPadding(dp(8), dp(2), dp(8), dp(2));
        openText.setOnClickListener(v -> openMainChat());
        head.addView(openText);
        nameText.setOnClickListener(v -> openMainChat());
        closeText = new TextView(ctx);
        closeText.setText("×");
        closeText.setGravity(Gravity.CENTER);
        closeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        closeText.setTextColor(ink2);
        closeText.setPadding(dp(10), dp(2), dp(2), dp(2));
        head.addView(closeText);
        dragHandle = head;
        box.addView(head, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        /* 监视期那一行：只在监视期出现，灰阶小字，不抢正文。 */
        watchLine = new TextView(ctx);
        watchLine.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        watchLine.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        watchLine.setSingleLine(true);
        watchLine.setEllipsize(TextUtils.TruncateAt.END);
        watchLine.setPadding(dp(4), 0, dp(4), dp(2));
        watchLine.setVisibility(View.GONE);
        box.addView(watchLine, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        scroll = new ScrollView(ctx);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        bubbleList = new LinearLayout(ctx);
        bubbleList.setOrientation(LinearLayout.VERTICAL);
        bubbleList.setPadding(dp(2), dp(4), dp(2), dp(6));
        scroll.addView(bubbleList, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        /* 竖向 LinearLayout 里 width=0 不会靠 weight 长出来：宽度必须 MATCH_PARENT，否则 ScrollView 恒 0 宽，气泡全不可见（2026-11-30 真机空白根因）。 */
        box.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        quoteBox = new LinearLayout(ctx);
        quoteBox.setOrientation(LinearLayout.HORIZONTAL);
        quoteBox.setGravity(Gravity.CENTER_VERTICAL);
        quoteBox.setBackground(paper(night ? 0xFF333333 : 0xFFF3F3F3, dp(10)));
        quoteBox.setPadding(dp(10), dp(7), dp(6), dp(7));
        quoteBox.setVisibility(View.GONE);
        quoteText = new TextView(ctx);
        quoteText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        quoteText.setTextColor(ink2);
        quoteText.setSingleLine(true);
        quoteText.setEllipsize(TextUtils.TruncateAt.END);
        quoteBox.addView(quoteText, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        /* 「复制」（2026-11-30）：长按气泡仍然是「引用」，不抢这个手势；
           引用条上多一枚复制，想只想抄走这句的人按它就完事（复制完收起引用条）。 */
        quoteCopy = new TextView(ctx);
        quoteCopy.setText("复制");
        quoteCopy.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        quoteCopy.setTextColor(ink2);
        quoteCopy.setPadding(dp(8), dp(2), dp(8), dp(2));
        quoteCopy.setOnClickListener(v -> copyQuote());
        quoteBox.addView(quoteCopy);
        quoteClose = new TextView(ctx);
        quoteClose.setText("×");
        quoteClose.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        quoteClose.setTextColor(ink2);
        quoteClose.setPadding(dp(8), dp(2), dp(2), dp(2));
        quoteClose.setOnClickListener(v -> { pendingQuote = null; paintQuote(); });
        quoteBox.addView(quoteClose);
        LinearLayout.LayoutParams qlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        qlp.topMargin = dp(6);
        box.addView(quoteBox, qlp);

        /* 「+」：图片走 QuickReplyActivity（那张小卡本来就有图片/语音），拍一拍直发，
           表情回 App 的聊天页挑（浮层里不另做一套表情面板）。 */
        plusRow = new LinearLayout(ctx);
        plusRow.setOrientation(LinearLayout.HORIZONTAL);
        plusRow.setVisibility(View.GONE);
        plusRow.setPadding(0, dp(2), 0, dp(2));
        plusRow.addView(plusChip("图片", v -> {
            plusRow.setVisibility(View.GONE);
            /* 一步到位：卡一开就把相册摊开（相册归 Activity，浮层里起不了）。 */
            QuickReplyActivity.openImage(ctx, cid, currentName, currentLast, night);
        }));
        micText = plusChip("语音", v -> toggleVoice());
        plusRow.addView(micText);
        plusRow.addView(plusChip("表情", v -> {
            plusRow.setVisibility(View.GONE);
            toggleStickers();
        }));
        plusRow.addView(plusChip("拍一拍", v -> {
            plusRow.setVisibility(View.GONE);
            boolean ok = XzBridge.sendOp(ctx, cid, XzBridge.OP_POKE, "", 0);
            Toast.makeText(ctx, ok ? "拍了一下" : "已记下，打开序字卡就拍", Toast.LENGTH_SHORT).show();
        }));
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        plp.topMargin = dp(4);
        box.addView(plusRow, plp);

        /* 表情条（2026-11-30）：把这段对话里出现过的表情包排成一行，点一下原样发回去。
           平时收起（由「+」里的「表情」摊开），不占常态高度。 */
        stickerBar = new HorizontalScrollView(ctx);
        stickerBar.setHorizontalScrollBarEnabled(false);
        stickerBar.setVisibility(View.GONE);
        stickerRow = new LinearLayout(ctx);
        stickerRow.setOrientation(LinearLayout.HORIZONTAL);
        stickerRow.setPadding(0, dp(4), 0, dp(2));
        stickerBar.addView(stickerRow, new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(stickerBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlp.topMargin = dp(6);
        /* 右下角那道缩放手柄压在窗角上；输入行往里收 18dp，发送键不被手柄盖住。 */
        rlp.rightMargin = dp(18);
        input = new EditText(ctx);
        input.setHint("说点什么…");
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        input.setTextColor(ink);
        input.setHintTextColor(ink2);
        input.setBackground(paper(night ? 0xFF333333 : 0xFFF3F3F3, dp(10)));
        input.setPadding(dp(10), dp(8), dp(10), dp(8));
        input.setSingleLine(true);
        /* 回车即发（2026-11-30）：以前窗口里只有右下角那枚「发送」，
           打一句还要腾出手去点；输入法上那颗「发送/完成」键现在直接发出去，
           发完焦点留在框里接着打（send() 里已 requestFocus）。 */
        input.setImeOptions(EditorInfo.IME_ACTION_SEND | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        input.setOnEditorActionListener((v, actionId, ev) -> {
            boolean enter = ev != null && ev.getKeyCode() == KeyEvent.KEYCODE_ENTER
                && ev.getAction() == KeyEvent.ACTION_DOWN;
            if (actionId == EditorInfo.IME_ACTION_SEND || actionId == EditorInfo.IME_ACTION_DONE || enter) {
                send();
                return true;
            }
            return false;
        });
        input.setOnFocusChangeListener((v, has) -> {
            if (has) focusInput();
            else blurInput();
        });
        plusText = new TextView(ctx);
        plusText.setText("+");
        plusText.setGravity(Gravity.CENTER);
        plusText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        plusText.setTextColor(ink2);
        plusText.setPadding(dp(6), 0, dp(6), 0);
        plusText.setOnClickListener(v -> plusRow.setVisibility(
            plusRow.getVisibility() == View.VISIBLE ? View.GONE : View.VISIBLE));
        row.addView(plusText, new LinearLayout.LayoutParams(dp(30), ViewGroup.LayoutParams.WRAP_CONTENT));
        row.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        sendText = new TextView(ctx);
        sendText.setText("发送");
        sendText.setGravity(Gravity.CENTER);
        sendText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        sendText.setTextColor(Color.WHITE);
        sendText.setBackground(paper(night ? 0xFF5A5A5A : 0xFF2A2A2A, dp(10)));
        sendText.setPadding(dp(12), dp(9), dp(12), dp(9));
        sendText.setOnClickListener(v -> send());
        row.addView(sendText);
        box.addView(row, rlp);
        wrapper.addView(box, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        grip = new ResizeGrip(ctx, night ? 0x99A8A8A8 : 0x996B6B6B);
        FrameLayout.LayoutParams glp = new FrameLayout.LayoutParams(dp(24), dp(24));
        glp.gravity = Gravity.BOTTOM | Gravity.END;
        wrapper.addView(grip, glp);
        bindResize(grip);

        /* 「换一位」（2026-11-30）：长按头像摊开最近会话，点谁切谁。
           铺满整窗（含头行）——摊开时它是一张独立小目录，退出点列表外的「收起」。 */
        pickBox = new LinearLayout(ctx);
        pickBox.setOrientation(LinearLayout.VERTICAL);
        pickBox.setVisibility(View.GONE);
        pickBox.setBackground(paper(night ? 0xFF2A2A2A : 0xFFFFFFFF, dp(16)));
        pickBox.setPadding(dp(10), dp(8), dp(10), dp(8));
        pickList = new LinearLayout(ctx);
        pickList.setOrientation(LinearLayout.VERTICAL);
        pickBox.addView(pickList, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        wrapper.addView(pickBox, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        /* 长按头像／名字＝换一位（拖拽仍是短按按住就拖，两者不抢）。 */
        View.OnLongClickListener picker = v -> { togglePicker(true); return true; };
        if (avatarImg != null) avatarImg.setOnLongClickListener(picker);
        if (avatarText != null) { avatarText.setLongClickable(true); avatarText.setOnLongClickListener(picker); }
        if (nameText != null) nameText.setOnLongClickListener(picker);

        root = wrapper;
    }

    private void paintChatMessages() {
        if (bubbleList == null) return;
        bubbleList.removeAllViews();
        typingView = null;
        int maxW = Math.max(dp(120), (root != null && root.getWidth() > 0 ? root.getWidth() : lp.width) - dp(44));
        long lastT = 0;
        for (FloatBubble b : currentBubbles) {
            /* 隔 5 分钟插一枚时间小戳，跟微信一样按段落而不是每条都盖时间。 */
            if (b.t > 0 && (lastT == 0 || b.t - lastT >= 5 * 60000L)) {
                TextView tm = new TextView(ctx);
                tm.setText(new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(b.t)));
                tm.setTextColor(0xFF8A8A8A);
                tm.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
                tm.setGravity(Gravity.CENTER);
                tm.setPadding(0, dp(3), 0, dp(3));
                bubbleList.addView(tm, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                lastT = b.t;
            }
            bubbleList.addView(makeBubbleRow(b, maxW));
        }
        if (typing) {
            typingView = new TextView(ctx);
            typingView.setText(currentName + " 正在输入…");
            typingView.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
            typingView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            typingView.setPadding(dp(6), dp(5), dp(6), dp(5));
            bubbleList.addView(typingView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        if (currentBubbles.isEmpty() && !typing) {
            TextView empty = new TextView(ctx);
            empty.setText(currentLast.isEmpty() ? "在下面输入框说一句，TA 会接着回" : currentLast);
            empty.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(12), dp(18), dp(12), dp(18));
            bubbleList.addView(empty);
        }
        fitBubbleText();
        scheduleSeen();
    }

    private View makeBubbleRow(final FloatBubble b, int maxW) {
        FrameLayout row = new FrameLayout(ctx);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlp.bottomMargin = dp(5);
        row.setLayoutParams(rlp);
        if ("system".equals(b.from)) {
            TextView sys = new TextView(ctx);
            sys.setText(b.text);
            sys.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
            sys.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
            sys.setGravity(Gravity.CENTER);
            sys.setPadding(dp(8), dp(4), dp(8), dp(4));
            sys.setTag(b);
            FrameLayout.LayoutParams slp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            slp.gravity = Gravity.CENTER;
            row.addView(sys, slp);
            bindBubbleQuote(sys, b);
            return row;
        }
        boolean mine = "me".equals(b.from);
        BubbleBox bubble = new BubbleBox(ctx, maxW);
        bubble.setTag(b);
        bubble.setPadding(dp(10), dp(8), dp(10), dp(8));
        bubble.setBackground(paper(mine ? (night ? 0xFF555555 : 0xFF343434)
            : (night ? 0xFF3A3A3A : 0xFFF0F0F0), dp(15)));
        int ink = mine ? 0xFFF7F7F7 : (night ? 0xFFEDEDED : 0xFF202020);
        int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;
        FrameLayout.LayoutParams blp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        blp.gravity = mine ? Gravity.END : Gravity.START;
        row.addView(bubble, blp);
        bindBubbleQuote(bubble, b);
        if (!mine && b.senderName != null && !b.senderName.isEmpty()) {
            TextView nm = new TextView(ctx);
            nm.setText(b.senderName);
            nm.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
            nm.setTextColor(ink2);
            nm.setPadding(0, 0, 0, dp(2));
            bubble.addView(nm);
        }

        if ("image".equals(b.kind)) {
            Bitmap thumb = decodeThumb(b.thumb);
            if (thumb != null) {
                ImageView iv = new ImageView(ctx);
                iv.setImageBitmap(thumb);
                iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
                iv.setClipToOutline(true);
                iv.setOutlineProvider(new ViewOutlineProvider() {
                    @Override public void getOutline(View view, Outline outline) {
                        outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), dp(11));
                    }
                });
                int side = Math.min(maxW, dp(170));
                bubble.addView(iv, new LinearLayout.LayoutParams(side, side));
            }
            if (!b.text.isEmpty() && (thumb == null || (!"[图片]".equals(b.text) && !"[表情包]".equals(b.text)))) {
                bubble.addView(makeBubbleText(b.text, ink));
            }
        } else if ("voice".equals(b.kind)) {
            LinearLayout voice = new LinearLayout(ctx);
            voice.setOrientation(LinearLayout.HORIZONTAL);
            voice.setGravity(Gravity.CENTER_VERTICAL);
            TextView play = new TextView(ctx);
            play.setText("▶");
            play.setTextColor(ink);
            play.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            voice.addView(play);
            TextView dur = new TextView(ctx);
            dur.setText("  语音 · " + voiceDuration(b.dur));
            dur.setTextColor(ink);
            dur.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            voice.addView(dur);
            bubble.addView(voice);
        } else {
            bubble.addView(makeBubbleText(b.text, ink));
        }
        if ("voice".equals(b.kind)) {
            bubble.setOnClickListener(x -> playBubbleVoice(b));
        } else if ("image".equals(b.kind)) {
            /* 原生读不到 IDB 原图；点开回 App 这一页看原图。 */
            bubble.setOnClickListener(x -> requestFloatImage(b));
        }
        return row;
    }

    private TextView makeBubbleText(String text, int ink) {
        TextView tv = new TextView(ctx);
        tv.setText(text);
        tv.setTextColor(ink);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setLineSpacing(dp(3), 1f);
        return tv;
    }

    private void bindBubbleQuote(View v, final FloatBubble b) {
        if (b.id.isEmpty()) return;
        v.setLongClickable(true);
        v.setOnLongClickListener(x -> {
            pendingQuote = b;
            paintQuote();
            Toast.makeText(ctx, "已引用，接着输入", Toast.LENGTH_SHORT).show();
            return true;
        });
    }

    private Bitmap decodeThumb(String data) {
        /* 气泡里的小缩略图：按 256px 采样，别把原图整张解出来。 */
        return XzBitmap.decodeDataUrl(data, 256);
    }

    private String voiceDuration(int sec) {
        sec = Math.max(1, sec);
        return (sec / 60) + ":" + String.valueOf(sec % 60);
    }

    private void paintQuote() {
        if (quoteBox == null || quoteText == null) return;
        if (pendingQuote == null) {
            quoteBox.setVisibility(View.GONE);
            quoteText.setText("");
            return;
        }
        quoteText.setText("引用：" + pendingQuote.text);
        quoteBox.setVisibility(View.VISIBLE);
    }

    /* 引用条上那枚「复制」：只抄走这一句，然后收起引用（想引用的人接着打字就行）。 */
    private void copyQuote() {
        if (pendingQuote == null) return;
        String t = pendingQuote.text == null ? "" : pendingQuote.text.trim();
        if (t.isEmpty()) return;
        try {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("序字卡", t));
        } catch (Exception ignored) {}
        Toast.makeText(ctx, "已复制", Toast.LENGTH_SHORT).show();
        pendingQuote = null;
        paintQuote();
    }

    /* 新消息轻震：只在网页判定「这条不会弹系统通知」时来，1.5s 内只震一下。 */
    private void cueVibrate() {
        long now = System.currentTimeMillis();
        if (now - lastCueAt < 1500) return;
        lastCueAt = now;
        try {
            Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(18);
            }
        } catch (Exception ignored) {}
    }

    /* ---------------- 表情条（2026-11-30） ----------------
       网页在气泡上给了 media 钥匙（b.sticker）和缩略图（b.thumb）——
       这里先排最近出现过的 8 枚，再补收藏架上那几枚（2026-12-01），
       点一下都走 OP_STICKER 原样发回去。
       顺序是有意的：这段对话里刚用过的更顺手，收藏的排在后面；
       同一个钥匙只出现一次。
       ⚠ 不发 dataURL：表情包字节本来就在本机，重传一遍既慢又可能丢图质。 */
    private void paintStickers() {
        if (stickerRow == null) return;
        stickerRow.removeAllViews();
        java.util.HashSet<String> seen = new java.util.HashSet<>();
        int shown = 0;
        for (int i = currentBubbles.size() - 1; i >= 0 && shown < 8; i--) {
            FloatBubble b = currentBubbles.get(i);
            if (b == null || b.sticker.isEmpty() || seen.contains(b.sticker)) continue;
            Bitmap bmp = decodeThumb(b.thumb);
            if (bmp == null) continue;
            seen.add(b.sticker);
            addStickerCell(bmp, b.sticker, b.thumb);
            shown++;
        }
        for (int i = 0; i < favStickers.size() && shown < 16; i++) {
            FloatBubble b = favStickers.get(i);
            if (b == null || b.sticker.isEmpty() || seen.contains(b.sticker)) continue;
            Bitmap bmp = decodeThumb(b.thumb);
            if (bmp == null) continue;
            seen.add(b.sticker);
            addStickerCell(bmp, b.sticker, b.thumb);
            shown++;
        }
    }

    private void addStickerCell(Bitmap bmp, final String key, final String thumb) {
        ImageView iv = new ImageView(ctx);
        iv.setImageBitmap(bmp);
        iv.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        iv.setPadding(dp(3), dp(3), dp(3), dp(3));
        iv.setBackground(paper(night ? 0xFF333333 : 0xFFF3F3F3, dp(10)));
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(dp(42), dp(42));
        ilp.rightMargin = dp(6);
        iv.setOnClickListener(v -> sendSticker(key, thumb));
        stickerRow.addView(iv, ilp);
    }

    private void toggleStickers() {
        if (stickerBar == null) return;
        if (stickerBar.getVisibility() == View.VISIBLE) { stickerBar.setVisibility(View.GONE); return; }
        paintStickers();
        if (stickerRow.getChildCount() == 0) {
            Toast.makeText(ctx, "这段对话里还没有表情包 · 去 App 里挑一个", Toast.LENGTH_SHORT).show();
            openMainChat();
            return;
        }
        stickerBar.setVisibility(View.VISIBLE);
    }

    private void sendSticker(String key, String thumb) {
        if (key == null || key.isEmpty()) return;
        boolean ok = XzBridge.sendOp(ctx, cid, XzBridge.OP_STICKER, key, 0);
        Toast.makeText(ctx, ok ? "表情发出去了" : "已记下，打开序字卡就发", Toast.LENGTH_SHORT).show();
        /* 本地先落一枚，别等网页回包才看见自己发的（回包后会被真实载荷换掉）。 */
        currentBubbles.add(new FloatBubble("local:" + System.currentTimeMillis(), "me",
            "", "image", thumb, 0, System.currentTimeMillis(), key));
        while (currentBubbles.size() > 30) currentBubbles.remove(0);
        paintChatMessages();
        scrollToBottom();
    }

    /* ---------------- 语音（2026-11-30） ----------------
       点「语音」开那张小输入卡并直接开录。⚠ 不在浮层里自己录：Android 11+ 只把麦克风
       给**前台的 Activity**（"使用时"授权），浮窗出现时 App 一定在后台——录出来会是静音
       或被系统拦。卡是 Activity，权限框与 MediaRecorder 都在它那儿（QuickReplyActivity）。 */
    private void toggleVoice() {
        if (plusRow != null) plusRow.setVisibility(View.GONE);
        QuickReplyActivity.open(ctx, cid, currentName, currentLast, night, true);
    }

    /* ---------------- 换一位（2026-11-30） ---------------- */
    private void togglePicker(boolean on) {
        if (pickBox == null) return;
        if (on) {
            if (recents == null || recents.length() == 0) {
                Toast.makeText(ctx, "还没有聊过的人可以切", Toast.LENGTH_SHORT).show();
                return;
            }
            paintPicker();
            pickOpen = true;
            pickBox.setVisibility(View.VISIBLE);
            if (plusRow != null) plusRow.setVisibility(View.GONE);
            if (stickerBar != null) stickerBar.setVisibility(View.GONE);
            try { root.setContentDescription("换一位：选择要看的会话"); } catch (Exception ignored) {}
        } else {
            pickOpen = false;
            pickBox.setVisibility(View.GONE);
        }
    }

    private void paintPicker() {
        if (pickList == null) return;
        pickList.removeAllViews();
        TextView hd = new TextView(ctx);
        hd.setText("换一位");
        hd.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        hd.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        hd.setPadding(dp(2), dp(2), dp(2), dp(6));
        pickList.addView(hd);
        for (int i = 0; i < recents.length(); i++) {
            JSONObject r = recents.optJSONObject(i);
            if (r == null) continue;
            final String target = r.optString("cid", "");
            if (target.isEmpty()) continue;
            String nm = r.optString("name", "联系人");
            int un = r.optInt("unread", 0);
            LinearLayout row = new LinearLayout(ctx);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(8), dp(9), dp(8), dp(9));
            row.setBackground(paper(target.equals(cid) ? (night ? 0xFF3A3A3A : 0xFFF2F2F2)
                : (night ? 0xFF2A2A2A : 0xFFFFFFFF), dp(10)));
            /* 头像（2026-12-01）：网页给了 48px 缩略图就画出来，没给过（没上传/这一拍还没做好）
               就留空——不留占位灰块，行名照旧靠左。 */
            Bitmap ava = decodeThumb(r.optString("avatar", ""));
            if (ava != null) {
                ImageView ai = new ImageView(ctx);
                ai.setImageBitmap(ava);
                ai.setScaleType(ImageView.ScaleType.CENTER_CROP);
                ai.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
                LinearLayout.LayoutParams alp = new LinearLayout.LayoutParams(dp(24), dp(24));
                alp.rightMargin = dp(8);
                row.addView(ai, alp);
            }
            TextView t = new TextView(ctx);
            t.setText(nm);
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            t.setTextColor(night ? 0xFFEDEDED : 0xFF202020);
            t.setSingleLine(true);
            t.setEllipsize(TextUtils.TruncateAt.END);
            row.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (un > 0) {
                TextView bd = new TextView(ctx);
                bd.setText(un > 99 ? "99+" : String.valueOf(un));
                bd.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
                bd.setTextColor(Color.WHITE);
                bd.setBackground(pill(night ? 0xFF6A6A6A : 0xFF4A4A4A));
                bd.setPadding(dp(6), dp(1), dp(6), dp(1));
                row.addView(bd);
            }
            row.setOnClickListener(v -> pickTo(target));
            LinearLayout.LayoutParams rlp2 = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rlp2.bottomMargin = dp(4);
            pickList.addView(row, rlp2);
        }
        TextView close = new TextView(ctx);
        close.setText("收起");
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        close.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        close.setGravity(Gravity.CENTER);
        close.setPadding(0, dp(6), 0, dp(4));
        close.setOnClickListener(v -> togglePicker(false));
        pickList.addView(close);
    }

    private void pickTo(String target) {
        if (target == null || target.isEmpty()) return;
        togglePicker(false);
        try {
            boolean ok = XzBridge.eval("XZ.apkFloatPick(" + JSONObject.quote(target) + ")");
            Toast.makeText(ctx, ok ? "切到这一位了" : "网页还没起来，先打开序字卡", Toast.LENGTH_SHORT).show();
        } catch (Exception ignored) {}
    }

    private ScrollKeep captureScroll() {
        if (scroll == null || bubbleList == null || bubbleList.getChildCount() == 0) return null;
        View content = scroll.getChildAt(0);
        int y = scroll.getScrollY();
        int max = Math.max(0, content.getHeight() - scroll.getHeight());
        boolean stick = y >= max - dp(24);
        String anchorId = "";
        int anchorOffset = 0;
        for (int i = 0; i < bubbleList.getChildCount(); i++) {
            View child = bubbleList.getChildAt(i);
            Object tag = child.getTag();
            View target = tag instanceof FloatBubble ? child : null;
            if (target == null && child instanceof ViewGroup) {
                ViewGroup group = (ViewGroup) child;
                for (int j = 0; j < group.getChildCount(); j++) {
                    if (group.getChildAt(j).getTag() instanceof FloatBubble) { target = group.getChildAt(j); break; }
                }
            }
            if (target != null) {
                int top = target == child ? child.getTop() : child.getTop() + target.getTop();
                if (top <= y + dp(2)) {
                    anchorId = ((FloatBubble) target.getTag()).id;
                    anchorOffset = y - top;
                }
            }
        }
        return new ScrollKeep(stick, y, anchorId, anchorOffset);
    }

    private void restoreScroll(final ScrollKeep keep) {
        if (scroll == null || !"chat".equals(mode)) return;
        scroll.post(() -> {
            try {
                if (keep == null || keep.stick) {
                    scroll.fullScroll(ScrollView.FOCUS_DOWN);
                    return;
                }
                if (keep.anchorId != null && !keep.anchorId.isEmpty() && bubbleList != null) {
                    for (int i = 0; i < bubbleList.getChildCount(); i++) {
                        View child = bubbleList.getChildAt(i);
                        View target = child;
                        if (!(target.getTag() instanceof FloatBubble) && child instanceof ViewGroup) {
                            target = ((ViewGroup) child).getChildAt(0);
                        }
                        if (target != null && target.getTag() instanceof FloatBubble &&
                            keep.anchorId.equals(((FloatBubble) target.getTag()).id)) {
                            int top = target == child ? child.getTop() : child.getTop() + target.getTop();
                            scroll.scrollTo(0, Math.max(0, top - keep.anchorOffset));
                            return;
                        }
                    }
                }
                View content = scroll.getChildAt(0);
                int max = content == null ? 0 : Math.max(0, content.getHeight() - scroll.getHeight());
                scroll.scrollTo(0, Math.max(0, Math.min(keep.y, max)));
            } catch (Exception ignored) {}
        });
    }

    private void scrollToBottom() {
        if (scroll == null) return;
        scroll.post(() -> { try { scroll.fullScroll(ScrollView.FOCUS_DOWN); } catch (Exception ignored) {} });
    }

    private void fitBubbleText() {
        if (bubbleList == null) return;
        float wd = lp == null ? 320 : lp.width / ctx.getResources().getDisplayMetrics().density;
        float fs = Math.max(11f, Math.min(16f, wd * .042f));
        fitTextTree(bubbleList, fs);
    }

    private void fitTextTree(View v, float fs) {
        if (v instanceof TextView) ((TextView) v).setTextSize(TypedValue.COMPLEX_UNIT_SP, fs);
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) fitTextTree(g.getChildAt(i), fs);
        }
    }

    private GradientDrawable circle(int color) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(color);
        return d;
    }

    private GradientDrawable pill(int color) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(12));
        d.setColor(color);
        return d;
    }

    private GradientDrawable paper(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(radius);
        return d;
    }

    /** 拖拽把手：caption/card 是整张卡，chat 只有头那一行——正文与输入框不能被拖走。 */
    private void bindDrag(final View handle) {
        handle.setOnTouchListener((v, e) -> {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX();
                    downY = e.getRawY();
                    startX = lp.x;
                    startY = lp.y;
                    dragging = true;
                    moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (!dragging) return false;
                    int dx = (int) (e.getRawX() - downX);
                    int dy = (int) (e.getRawY() - downY);
                    if (Math.abs(dx) > dp(6) || Math.abs(dy) > dp(6)) moved = true;
                    if (moved) {
                        lp.x = startX + dx;
                        lp.y = startY + dy;
                        clampPos();
                        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    dragging = false;
                    if (moved) savePos();
                    else if (e.getActionMasked() == MotionEvent.ACTION_UP) {
                        if (hit(closeText, e)) remove();
                        else if (hit(minText, e)) collapse();
                        else if (hit(replyText, e)) openReply();
                        else if ("chat".equals(mode)) {
                            if (hit(openText, e) || hit(nameText, e)) openMainChat();
                            else focusInput();
                        }
                        else openReply();
                    }
                    return true;
                default:
                    return false;
            }
        });
    }

    /** 原来 root 的 OnTouchListener 吞掉了子 View 的点击——× 这枚一直点不动，这里按坐标补回来。 */
    private boolean hit(View v, MotionEvent e) {
        if (v == null || v.getVisibility() != View.VISIBLE) return false;
        int[] loc = new int[2];
        v.getLocationOnScreen(loc);
        return e.getRawX() >= loc[0] && e.getRawX() <= loc[0] + v.getWidth()
            && e.getRawY() >= loc[1] && e.getRawY() <= loc[1] + v.getHeight();
    }

    private void bindResize(View handle) {
        handle.setOnTouchListener((v, e) -> {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    sizeDownX = e.getRawX();
                    sizeDownY = e.getRawY();
                    startW = lp.width;
                    startH = root.getHeight() > 0 ? root.getHeight() : lp.height;
                    if (startH <= 0) startH = defaultHeight();
                    return true;
                case MotionEvent.ACTION_MOVE:
                    int dx = Math.round(e.getRawX() - sizeDownX);
                    int dy = Math.round(e.getRawY() - sizeDownY);
                    lp.width = clampWidth(startW + dx);
                    lp.height = clampHeight(startH + dy);
                    clampPos();
                    fitContent();
                    try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    try {
                        prefs().edit().putString(KEY_CUSTOM + mode, lp.width + "," + lp.height).apply();
                    } catch (Exception ignored) {}
                    return true;
                default:
                    return false;
            }
        });
    }

    private void fitContent() {
        if (lp == null) return;
        float density = ctx.getResources().getDisplayMetrics().density;
        float wd = lp.width / density;
        float hd = Math.max(1, lp.height) / density;
        if (captionText != null) {
            captionText.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(11f, Math.min(24f, hd * .32f)));
            return;
        }
        if ("chat".equals(mode)) {
            fitBubbleText();
            return;
        }
        int avatar = Math.round(Math.max(28f, Math.min(60f, wd * .133f)) * density);
        if (avatarImg != null) {
            ViewGroup.LayoutParams p = avatarImg.getLayoutParams();
            p.width = avatar; p.height = avatar; avatarImg.setLayoutParams(p);
        }
        if (avatarText != null) {
            ViewGroup.LayoutParams p = avatarText.getLayoutParams();
            p.width = avatar; p.height = avatar; avatarText.setLayoutParams(p);
            avatarText.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(12f, Math.min(22f, wd * .056f)));
        }
        if (nameText != null) nameText.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(12f, Math.min(20f, wd * .049f)));
        if (lastText != null) lastText.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(10.5f, Math.min(16f, wd * .042f)));
        if (replyText != null) replyText.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(11f, Math.min(17f, wd * .045f)));
        if (closeText != null) closeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(13f, Math.min(22f, wd * .056f)));
        int pad = Math.round(Math.max(6f, Math.min(16f, wd * .035f)) * density);
        root.setPadding(pad, dp(8), pad, dp(8));
    }

    private void send() {
        if (input == null) return;
        String t = input.getText() == null ? "" : input.getText().toString().trim();
        if (t.isEmpty()) return;
        String op = XzBridge.OP_REPLY;
        String payload = t;
        if (pendingQuote != null) {
            try {
                JSONObject o = new JSONObject();
                o.put("text", t);
                o.put("mid", pendingQuote.id);
                payload = o.toString();
                op = XzBridge.OP_REPLY_QUOTE;
            } catch (Exception ignored) {}
        }
        boolean ok = XzBridge.sendOp(ctx, cid, op, payload, 0);
        Toast.makeText(ctx, ok ? "正在发送…" : "已记下，打开序字卡就发", Toast.LENGTH_SHORT).show();
        currentBubbles.add(new FloatBubble("local:" + System.currentTimeMillis(), "me", t, "", "", 0, System.currentTimeMillis()));
        while (currentBubbles.size() > 30) currentBubbles.remove(0);
        pendingQuote = null;
        paintQuote();
        paintChatMessages();
        scrollToBottom();
        input.setText("");
        /* 微信小框口径：发完不收键盘，接着打下一句；焦点留在输入框。 */
        input.requestFocus();
    }

    /* —— 键盘避让：浮层不参加 Activity resize，自己跟着可见区域挪 —— */

    private final ViewTreeObserver.OnGlobalLayoutListener kbListener = () -> {
        if (lp == null || root == null || input == null) return;
        try {
            Rect visible = new Rect();
            root.getWindowVisibleDisplayFrame(visible);
            int keyboard = Math.max(0, screenBounds().bottom - visible.bottom);
            int y = keyboard > dp(100) ? Math.max(minY, baseY - keyboard) : baseY;
            if (y != lp.y) {
                lp.y = y;
                try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    };

    private void focusInput() {
        if (input == null || lp == null || kbAttached) return;
        kbAttached = true;
        baseY = lp.y;
        try {
            lp.flags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL;
            lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN
                | WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE;
            wm.updateViewLayout(root, lp);
        } catch (Exception ignored) {}
        input.requestFocus();
        try {
            InputMethodManager imm = (InputMethodManager) ctx.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm != null) imm.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT);
        } catch (Exception ignored) {}
        try { root.getViewTreeObserver().addOnGlobalLayoutListener(kbListener); } catch (Exception ignored) {}
    }

    private void blurInput() {
        if (lp == null || root == null) return;
        kbAttached = false;
        try { root.getViewTreeObserver().removeOnGlobalLayoutListener(kbListener); } catch (Exception ignored) {}
        try {
            lp.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
            lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
            lp.y = baseY;
            clampPos();
            wm.updateViewLayout(root, lp);
        } catch (Exception ignored) {}
    }

    private int defaultHeight() {
        if ("chat".equals(mode)) return dp("small".equals(size) ? 220 : "large".equals(size) ? 380 : 300);
        return "caption".equals(mode) ? captionHeight() : dp(60);
    }

    /** 当前窗口可用范围：分屏/旋转取 WindowMetrics，旧系统回落到真实显示尺寸。 */
    private Rect screenBounds() {
        if (wm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try { return wm.getCurrentWindowMetrics().getBounds(); } catch (Exception ignored) {}
        }
        android.util.DisplayMetrics dm = new android.util.DisplayMetrics();
        try {
            if (wm != null) wm.getDefaultDisplay().getRealMetrics(dm);
            else dm.setTo(ctx.getResources().getDisplayMetrics());
        } catch (Exception ignored) { dm.setTo(ctx.getResources().getDisplayMetrics()); }
        return new Rect(0, 0, dm.widthPixels, dm.heightPixels);
    }

    private int clampWidth(int w) {
        int min = dp("card".equals(mode) ? 220 : "chat".equals(mode) ? 240 : 160);
        int max = Math.max(min, screenBounds().width() - dp(12));
        return Math.max(min, Math.min(max, w));
    }

    private int clampHeight(int h) {
        if (h == ViewGroup.LayoutParams.WRAP_CONTENT && "card".equals(mode)) return h;
        int min = dp("card".equals(mode) ? 52 : "chat".equals(mode) ? 180 : 30);
        int max = Math.max(min, screenBounds().height() - dp(24));
        return Math.max(min, Math.min(max, h));
    }

    private void clampPos() {
        if (lp == null || root == null) return;
        Rect b = screenBounds();
        int w = root.getWidth() > 0 ? root.getWidth() : lp.width;
        int h = root.getHeight() > 0 ? root.getHeight() : defaultHeight();
        if (w <= 0) w = lp.width;
        if (h <= 0) h = defaultHeight();
        lp.x = Math.max(0, Math.min(lp.x, Math.max(0, b.width() - w)));
        lp.y = Math.max(minY, Math.min(lp.y, Math.max(minY, b.height() - h - dp(12))));
    }

    private GradientDrawable ballBg() {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(night ? 0xFF2A2A2A : 0xFFFFFFFF);
        d.setStroke(dp(1), night ? 0x33FFFFFF : 0x1A000000);
        return d;
    }

    /** 收成小球：56dp 头像球，拖得动，点一下展开；未读挂在右上角。 */
    private void buildBall(int sx, int sy) {
        wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        if (wm == null) return;
        FrameLayout b = new FrameLayout(ctx);
        b.setBackground(ballBg());
        b.setElevation(dp(8));
        int side = dp(42);
        ballImg = new ImageView(ctx);
        ballImg.setScaleType(ImageView.ScaleType.CENTER_CROP);
        ballImg.setClipToOutline(true);
        ballImg.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        ballImg.setVisibility(View.GONE);
        FrameLayout.LayoutParams avlp = new FrameLayout.LayoutParams(side, side, Gravity.CENTER);
        b.addView(ballImg, avlp);
        ballTxt = new TextView(ctx);
        ballTxt.setGravity(Gravity.CENTER);
        ballTxt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        ballTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        b.addView(ballTxt, new FrameLayout.LayoutParams(side, side, Gravity.CENTER));
        ballBadge = new TextView(ctx);
        ballBadge.setGravity(Gravity.CENTER);
        ballBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        ballBadge.setTextColor(Color.WHITE);
        ballBadge.setBackground(pill(night ? 0xFF6A6A6A : 0xFF4A4A4A));
        ballBadge.setPadding(dp(4), 0, dp(4), 0);
        ballBadge.setVisibility(View.GONE);
        FrameLayout.LayoutParams blp = new FrameLayout.LayoutParams(dp(18), dp(18), Gravity.TOP | Gravity.END);
        blp.topMargin = dp(1);
        blp.rightMargin = dp(1);
        b.addView(ballBadge, blp);
        int size = dp(56);
        int x = sx, y = sy;
        try {
            String ps = prefs().getString("pos_ball", "");
            if (ps != null && ps.contains(",")) {
                String[] q = ps.split(",");
                x = Integer.parseInt(q[0]);
                y = Integer.parseInt(q[1]);
            }
        } catch (Exception ignored) {}
        lp = new WindowManager.LayoutParams(size, size,
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            android.graphics.PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = x;
        lp.y = y;
        clampBallPos();
        b.setOnTouchListener((v, e) -> {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    ballDownX = e.getRawX();
                    ballDownY = e.getRawY();
                    ballStartX = lp.x;
                    ballStartY = lp.y;
                    ballDragging = true;
                    ballMoved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (!ballDragging) return false;
                    int dx = (int) (e.getRawX() - ballDownX);
                    int dy = (int) (e.getRawY() - ballDownY);
                    if (Math.abs(dx) > dp(6) || Math.abs(dy) > dp(6)) ballMoved = true;
                    if (ballMoved) {
                        lp.x = ballStartX + dx;
                        lp.y = ballStartY + dy;
                        clampBallPos();
                        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    ballDragging = false;
                    if (ballMoved) saveBallPos();
                    else if (e.getActionMasked() == MotionEvent.ACTION_UP) expand();
                    return true;
                default:
                    return false;
            }
        });
        root = b;
        ballRoot = b;
    }

    private void clampBallPos() {
        if (lp == null) return;
        Rect b = screenBounds();
        lp.x = Math.max(0, Math.min(lp.x, Math.max(0, b.width() - lp.width)));
        lp.y = Math.max(0, Math.min(lp.y, Math.max(0, b.height() - lp.height - dp(8))));
    }

    private void saveBallPos() {
        try { prefs().edit().putString("pos_ball", lp.x + "," + lp.y).apply(); } catch (Exception ignored) {}
    }

    private void paintBall() {
        if (root == null) return;
        if (avatarData != null && !avatarData.isEmpty()) applyAvatar(avatarData);
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        root.setBackground(ballBg());
        if (ballTxt != null) {
            ballTxt.setText(currentName.isEmpty() ? "T" : currentName.substring(0, 1));
            ballTxt.setTextColor(ink);
            ballTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        }
        if (ballImg != null && ballTxt != null) {
            if (avatarBmp != null) {
                ballImg.setImageBitmap(avatarBmp);
                ballImg.setVisibility(View.VISIBLE);
                ballTxt.setVisibility(View.GONE);
            } else {
                ballImg.setVisibility(View.GONE);
                ballTxt.setVisibility(View.VISIBLE);
            }
        }
        if (ballBadge != null) {
            ballBadge.setVisibility(unread > 0 ? View.VISIBLE : View.GONE);
            ballBadge.setText(unread > 99 ? "99+" : String.valueOf(unread));
        }
        root.setAlpha(alpha);
        root.setContentDescription("聊天小窗已收起" + (unread > 0 ? "，有 " + unread + " 条未读" : "") + "，点按展开");
    }

    private void collapse() {
        if (collapsed || lp == null) return;
        savePos();
        int sx = lp.x, sy = lp.y;
        collapsed = true;
        remove();
        buildBall(sx, sy);
        if (root == null) return;
        saveBallPos();
        paintBall();
        try { if (root.getParent() == null) wm.addView(root, lp); } catch (Exception e) { remove(); }
    }

    private void expand() {
        if (!collapsed) return;
        saveBallPos();
        collapsed = false;
        remove();
        build(lastSafeTop);
        if (root == null) return;
        paint();
        root.setAlpha(alpha);
        try { if (root.getParent() == null) wm.addView(root, lp); } catch (Exception e) { remove(); }
    }

    private void playBubbleVoice(FloatBubble b) {
        if (b == null) return;
        if (b.audio != null && b.audio.startsWith("data:audio/")) { playNativeAudio(b); return; }
        playBubbleVoiceWeb(b);
    }

    private void playBubbleVoiceWeb(FloatBubble b) {
        if (b == null || b.id == null || b.id.isEmpty()) return;
        String js = "(function(){try{if(window.XZ&&XZ.floatPlayVoice){" +
            "XZ.floatPlayVoice(" + JSONObject.quote(cid) + "," + JSONObject.quote(b.id) + ");return true;}}catch(e){}return false;})()";
        MainActivity.evalFloatJs(js);
    }

    private void stopVoice() {
        android.media.MediaPlayer mp = voicePlayer;
        voicePlayer = null;
        if (mp != null) {
            try { mp.stop(); } catch (Exception ignored) {}
            try { mp.release(); } catch (Exception ignored) {}
        }
    }

    /** 原生播语音：数据是网页给的 data:audio base64，先落缓存文件再 MediaPlayer。
        放不出（容器不被系统支持）就退回 WebView 那条。 */
    private void playNativeAudio(final FloatBubble b) {
        stopVoice();
        new Thread(() -> {
            java.io.File f = null;
            try {
                String data = b.audio;
                int comma = data.indexOf(',');
                byte[] bytes = Base64.decode(comma >= 0 ? data.substring(comma + 1) : data, Base64.DEFAULT);
                f = new java.io.File(ctx.getCacheDir(), "xzk_v_" + System.currentTimeMillis() + ".dat");
                java.io.FileOutputStream fo = new java.io.FileOutputStream(f);
                fo.write(bytes);
                fo.close();
                final java.io.File ff = f;
                new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
                    android.media.MediaPlayer mp = null;
                    try {
                        mp = android.media.MediaPlayer.create(ctx, android.net.Uri.fromFile(ff));
                        if (mp == null) { ff.delete(); playBubbleVoiceWeb(b); return; }
                        mp.setOnCompletionListener(x -> { x.release(); ff.delete(); });
                        mp.setOnErrorListener((x, what, extra) -> {
                            try { x.release(); } catch (Exception ignored) {}
                            ff.delete();
                            playBubbleVoiceWeb(b);
                            return true;
                        });
                        voicePlayer = mp;
                        mp.start();
                    } catch (Throwable e) {
                        if (mp != null) { try { mp.release(); } catch (Exception ignored) {} }
                        ff.delete();
                        playBubbleVoiceWeb(b);
                    }
                });
            } catch (Throwable e) {
                if (f != null) f.delete();
                new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> playBubbleVoiceWeb(b));
            }
        }).start();
    }

    private void requestFloatImage(FloatBubble b) {
        if (b == null || b.id == null || b.id.isEmpty()) { openMainChat(); return; }
        String js = "(function(){try{if(window.XZ&&XZ.floatSendImage){XZ.floatSendImage(" +
            JSONObject.quote(cid) + "," + JSONObject.quote(b.id) + ");return true;}}catch(e){}return false;})()";
        MainActivity.evalFloatJs(js);
    }

    /** 停留看聊天窗 1.2 秒＝已读；tick 重画不重置（签名不变就不重排）。 */
    private void scheduleSeen() {
        if (root == null) return;
        if (seenTask != null) { root.removeCallbacks(seenTask); seenTask = null; }
        if (collapsed || !"chat".equals(mode) || unread <= 0 || currentBubbles.isEmpty()) { seenSig = ""; return; }
        FloatBubble last = currentBubbles.get(currentBubbles.size() - 1);
        String sig = cid + "|" + (last == null ? "" : last.id) + "|" + unread;
        if (sig.equals(seenSig)) return;
        seenSig = sig;
        final String c0 = cid;
        seenTask = () -> {
            seenTask = null;
            if (root == null || collapsed || !"chat".equals(mode) || unread <= 0) return;
            String js = "(function(){try{if(window.XZ&&XZ.floatMarkSeen){XZ.floatMarkSeen(" +
                JSONObject.quote(c0) + ");return true;}}catch(e){}return false;})()";
            MainActivity.evalFloatJs(js);
        };
        root.postDelayed(seenTask, 1200);
    }

    private TextView plusChip(String label, View.OnClickListener on) {
        TextView t = new TextView(ctx);
        t.setText(label);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        t.setTextColor(night ? 0xFFCFCFCF : 0xFF404040);
        t.setBackground(paper(night ? 0xFF333333 : 0xFFF3F3F3, dp(9)));
        t.setPadding(dp(12), dp(6), dp(12), dp(6));
        t.setOnClickListener(on);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.rightMargin = dp(6);
        t.setLayoutParams(lp);
        return t;
    }

    /** 点名字／↗：把 MainActivity 拉到前台，带 cid 走现有通知唤回那条路。 */
    private void openMainChat() {
        try {
            Intent i = new Intent(ctx, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (cid != null && !cid.isEmpty()) i.putExtra(XzNotifier.EXTRA_CID, cid);
            ctx.startActivity(i);
        } catch (Exception ignored) {}
    }

    private void openReply() {
        QuickReplyActivity.open(ctx, cid, currentName, currentLast, night);
    }

    private void paint() {
        if ("chat".equals(mode)) {
            int ink = night ? 0xFFEDEDED : 0xFF202020;
            if (root != null) {
                root.setBackground(paper(night ? 0xFF2A2A2A : 0xFFFFFFFF, dp(16)));
                root.setElevation(dp(6));
            }
            if (nameText != null) {
                nameText.setText(currentName);
                nameText.setTextColor(ink);
            }
            if (chatBadge != null) {
                chatBadge.setVisibility(unread > 0 ? View.VISIBLE : View.GONE);
                chatBadge.setText(unread > 99 ? "99+" : String.valueOf(unread));
            }
            if (avatarText != null) {
                avatarText.setText(currentName.isEmpty() ? "T" : currentName.substring(0, 1));
                avatarText.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
                avatarText.setTextColor(ink);
            }
            applyAvatar(avatarData);
            paintQuote();
            paintChatMessages();
            if (watchLine != null) {
                watchLine.setVisibility(watchText == null || watchText.isEmpty() ? View.GONE : View.VISIBLE);
                watchLine.setText(watchText == null ? "" : watchText);
            }
            paintStickers();
            if (pickOpen) paintPicker();
            if (root != null) root.setContentDescription("聊天小窗，左右气泡，长按引用，拖上面一行换位置，拖右下角调大小");
            return;
        }
        String last = currentLast.isEmpty() ? "点开回一句" : currentLast;
        if (captionText != null) {
            /* 字幕条上的说话人（2026-11-30）：只在「我」或群成员时给前缀——
               1:1 里 TA 说的那句不加，字幕条还是只露一句。 */
            String who = speaker == null ? "" : speaker.trim();
            if (who.isEmpty()) {
                captionText.setText(last);
            } else {
                String head = who + "：";
                SpannableStringBuilder sb = new SpannableStringBuilder(head + last);
                int end = head.length();
                sb.setSpan(new ForegroundColorSpan(0xB3F7F7F7), 0, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.setSpan(new RelativeSizeSpan(0.86f), 0, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                captionText.setText(sb);
            }
            captionText.setTextColor(0xFFF7F7F7);
            captionText.setBackground(null);
            if (captionDot != null) captionDot.setVisibility(unread > 0 ? View.VISIBLE : View.GONE);
            root.setBackground(paper(0xE61A1A1A, dp(14)));
            root.setElevation(dp(4));
            root.setContentDescription((unread > 0 ? "有 " + unread + " 条未读，" : "") +
                "最新消息：" + last + "，点按回话，拖右下角调大小");
            if (grip != null) { grip.setColor(0x99FFFFFF); grip.invalidate(); }
            return;
        }
        int paperColor = night ? 0xFF2A2A2A : 0xFFFFFFFF;
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;
        root.setBackground(paper(paperColor, dp(18)));
        root.setElevation(dp(6));
        if (nameText != null) {
            nameText.setText(currentName);
            nameText.setTextColor(ink);
        }
        if (lastText != null) {
            lastText.setText(last);
            lastText.setTextColor(ink2);
        }
        if (avatarText != null) {
            avatarText.setText(currentName.isEmpty() ? "T" : currentName.substring(0, 1));
            avatarText.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
            avatarText.setTextColor(ink);
        }
        applyAvatar(avatarData);
        if (badge != null) {
            badge.setVisibility(unread > 0 ? View.VISIBLE : View.GONE);
            badge.setText(unread > 99 ? "99+" : String.valueOf(unread));
            badge.setBackgroundColor(night ? 0xFF9A9A9A : 0xFF4A4A4A);
        }
        if (grip != null) { grip.setColor(night ? 0x99A8A8A8 : 0x996B6B6B); grip.invalidate(); }
        root.setContentDescription("聊天小窗，拖右下角调大小，点按回话");
    }

    private void applyAvatar(String data) {
        avatarData = data == null ? "" : data;
        /* 小窗头像最大 ~60dp：按 256px 采样解，避免用户相册原图把 UI 线程 OOM 掉。 */
        Bitmap bmp = XzBitmap.decodeDataUrl(avatarData, 256);
        avatarBmp = bmp;
        if (avatarImg == null || avatarText == null) return;
        if (bmp == null) {
            avatarImg.setVisibility(View.GONE);
            avatarText.setVisibility(View.VISIBLE);
            return;
        }
        avatarImg.setImageBitmap(bmp);
        avatarImg.setVisibility(View.VISIBLE);
        avatarText.setVisibility(View.GONE);
    }

    private int captionHeight() {
        return dp("small".equals(size) ? 34 : "large".equals(size) ? 52 : 42);
    }

    private String posKey() {
        return "pos_" + mode + "_" + size;
    }

    private void savePos() {
        if (lp == null) return;
        try {
            /* 松手吸附：chat/card 靠左三分之一就贴左、靠右三分之二就贴右。
               caption 是整条屏宽，不吸附。 */
            if ("chat".equals(mode) || "card".equals(mode)) {
                int w = root != null && root.getWidth() > 0 ? root.getWidth() : lp.width;
                int maxX = Math.max(0, screenBounds().width() - w);
                if (lp.x < maxX / 3) lp.x = 0;
                else if (lp.x > maxX * 2 / 3) lp.x = maxX;
                if (root != null) {
                    try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                }
            }
            prefs().edit().putString(posKey(), lp.x + "," + lp.y).apply();
        } catch (Exception ignored) {}
    }

    private void remove() {
        if (root != null) {
            try { root.getViewTreeObserver().removeOnGlobalLayoutListener(kbListener); } catch (Exception ignored) {}
            try { if (root.getParent() != null) wm.removeView(root); } catch (Exception ignored) {}
        }
        root = null;
        dragHandle = null;
        avatarImg = null;
        avatarText = null;
        nameText = null;
        lastText = null;
        badge = null;
        captionText = null;
        captionDot = null;
        replyText = null;
        closeText = null;
        openText = null;
        minText = null;
        plusText = null;
        plusRow = null;
        if (seenTask != null && root != null) { try { root.removeCallbacks(seenTask); } catch (Exception ignored) {} }
        seenTask = null;
        seenSig = "";
        stopVoice();
        ballRoot = null;
        ballImg = null;
        ballTxt = null;
        ballBadge = null;
        chatBadge = null;
        typingView = null;
        quoteText = null;
        quoteClose = null;
        quoteCopy = null;
        quoteBox = null;
        watchLine = null;
        stickerBar = null;
        stickerRow = null;
        micText = null;
        pickBox = null;
        pickList = null;
        pickOpen = false;
        bubbleList = null;
        pendingQuote = null;
        sendText = null;
        input = null;
        scroll = null;
        grip = null;
        kbAttached = false;
        avatarData = "";
    }

    private SharedPreferences prefs() {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private int dp(int v) {
        return Math.round(v * ctx.getResources().getDisplayMetrics().density);
    }

    private static final class ResizeGrip extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private int color = 0x99FFFFFF;

        ResizeGrip(Context context, int color) {
            super(context);
            this.color = color;
            paint.setStrokeWidth(dp(1.4f));
            paint.setStrokeCap(Paint.Cap.ROUND);
        }

        void setColor(int color) { this.color = color; }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            paint.setColor(color);
            float cx = getWidth() * .58f;
            float cy = getHeight() * .58f;
            for (int i = 0; i < 3; i++) {
                float o = i * dp(4);
                canvas.drawLine(cx - dp(7) + o, cy + dp(7), cx + dp(7), cy - dp(7) + o, paint);
            }
        }

        private int dp(float v) {
            return Math.round(v * getResources().getDisplayMetrics().density);
        }
    }
}

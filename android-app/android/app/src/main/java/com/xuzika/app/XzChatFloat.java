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
import android.net.Uri;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.animation.ObjectAnimator;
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
import android.webkit.WebView;
import android.webkit.WebSettings;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.InputStream;
import android.webkit.MimeTypeMap;
import android.webkit.JavascriptInterface;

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
    private static final String KEY_CUSTOM_REV = "customrev_";
    private static final String KEY_POSLOCK = "poslock_";

    private static XzChatFloat inst;

    private final Context ctx;
    private WindowManager wm;
    private WindowManager.LayoutParams lp;
    private View root;
    private View dragHandle;
    private ImageView avatarImg;
    private TextView avatarText, nameText, lastText, badge, captionText, replyText, closeText;
    private TextView swapText, chatBadge, typingView, quoteText, quoteClose, quoteCopy, sendText, openText, minText, plusText;
    /* 顶栏那枚「⋯」（2026-12-07）：要跟着夜里/白天换色，得挂在字段上。 */
    private TextView moreText;
    private LinearLayout plusRow;
    private FrameLayout ballRoot;
    private ImageView ballImg;
    private TextView ballTxt, ballBadge;
    /* volatile（2027-01-02）：JS 桥 collapsed() 跑在 JavaBridge 线程，收/展写它的是 UI 线程；
       不加 volatile 时桥线程可能读到旧值，小球态被当展开态→系统通知被压掉。 */
    private volatile boolean collapsed = false;
    /* App 回到前台时把浮窗从屏幕摘下、保留已加载好的聊天网页（2026-12-31，用户：
       「APK 打开悬浮小框的速度很慢」）：以前回前台就 remove 掉整棵 WebView，
       再切出去又从零加载一遍；现在只摘窗并 pause 网页，下次切出去直接贴回去，秒开。 */
    private boolean parked = false;
    /* 小球通话态（2026-12-07，用户：「悬浮的小圆球里显示通话时长，点一下出现挂断/接听」）：
       球收着时通话不再把整扇聊天窗撑开——球底挂一枚计时小片；
       点一下球先摊出一张只讲这一通的小卡（接听/拒绝 或 展开/挂断），点空白回球。
       ⚠ 只在小球态用；聊天窗摊开时仍走顶部那条 callBar。 */
    private LinearLayout ballCallCard;
    private TextView ballCallChip, ballCallName, ballCallTime, ballCallPri, ballCallSec;
    private TextView ballCardAvaTxt;
    private ImageView ballCardAvaImg;
    private boolean ballCallOpen = false;
    private int ballXBeforeOpen = -1;
    private Runnable ballTicker;
    /* 顶栏「⋯」里的三项（换一位 / 打开聊天 / 关闭小窗）：菜单本身只活在这一枚浮层里，
       退出/重建时一并摘掉，别把旧 View 留在新窗口上。 */
    private LinearLayout menuBox;
    private View menuScrim;
    /* 上一次小球上的未读数（2026-12-05）：只在真的变多时让球弹一下。 */
    private int lastBallUnread = 0;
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
    private ResizeHandle headGrip;
    private boolean night = false;
    private float downX, downY;
    private float sizeDownX, sizeDownY;
    private int startX, startY, startW, startH, baseY, minY;
    private boolean kbLifted = false;
    private boolean dragging, moved, kbAttached;
    /* 键盘真的起来过（2026-12-04 华为畅享70X）：系统用返回键收键盘时，
       WebView 里的输入框常常还“聚焦着”（不派 blur/focusout）。不认这一格，
       就会一直留着可聚焦的浮层占住输入法，别的应用又弹不出键盘。 */
    private boolean kbShown;
    private String cid = "";
    private String mode = "chat";
    private String size = "medium";
    private String currentName = "TA";
    /* 系统浮窗里的真聊天页（2026-12-02）：第二个 WebView 加载 index.html?float=1&cid=…
       只挂在 chat 模式；caption/card 与小球仍是原生，失败自动回落原生聊天窗。 */
    private WebView webView;
    private boolean webChat = false;
    /* 浮窗网页的加载占位与就绪桥（2026-12-20，用户：「每次打开悬浮小框会灰屏，
       不会马上显示里面的正常内容」）：切后台新建第二个 WebView 时，页面 JS 还没挂好
       前只剩一片纸面底色。先在原地画一层「最近消息预览＋正在打开」遮住灰屏；
       网页 mount 成功经 XZFloatNative.ready() 报回来就收掉遮层，挂失败/超时回落原生简版。 */
    private View webLoadMask;
    private boolean webReady = false;
    private int webLoadSeq = 0;
    private boolean forceNativeChat = false;
    /* 上次推给浮窗页的「被键盘盖住的那些像素」（CSS px）：变了才 evaluateJavascript（2026-12-16）。 */
    private int webKbCss = -1;
    /* 收成小球时把网页聊天树留着（2026-12-08，用户：「小框每次打开还会闪屏重新加载」）：
       以前 collapse() 走 remove()，把 WebView 一起销毁，再摊开只能新开一只重新 loadUrl
       ——白屏一帧、整页重新启动（读档、重画消息）。现在只把它从窗口摘下来，
       摊开时原样放回去；模式/尺寸变了才真的重建。 */
    private View keptRoot;
    private WindowManager.LayoutParams keptLp;
    private String keptMode = "", keptSize = "";
    private Context hostCtx;
    private String webUrl = "";
    private String lockMode = "full";
    private String currentLast = "";
    /* 通话条（2026-12-04，用户：「聊天小框和通话小框没有合并成一个」）：
       聊天窗模式下，网页把这通电话折进载荷 call，原生在顶部画一条
       「来电／呼叫中／已接通 · 计时 · 接听/拒绝 或 展开/挂断」，
       同时网页侧收掉独立通话小窗——屏幕上只留这一个窗。
       字幕横条／联系人小卡不画通话条（仍在网页侧用独立通话小窗）。
       按钮走 XzFloatView.sendAction，判定与账本只留网页那一份。 */
    private LinearLayout callBar, webBox;
    /* 头行（2026-12-04 四轮）：通话条不另起一行——通话时把头行收起、通话条顶上，
       窗口外框与内容区都不长高（用户：「悬浮小框就变大了…通话应该显示在小框内 UI 的顶部」）。 */
    private View headBar;
    /* 顶部「通话条＋头行」那一摞（2026-12-04 二轮）：WebView 的顶部内距不再写死
       42/76dp——系统字体放大时头行会长高，写死就会被盖住。按它的实际高度算。 */
    private LinearLayout webTop;
    private TextView callText, callPriText, callSecText;
    /* 顶栏胶囊里的通话状态（2026-12-23，用户：「挂的通话时长为什么不显示在圈起来的地方，
       反而在下面一排挡住了小框原本的大小长度形状」）：名字右边常驻「语音 · 17:47／来电／呼叫中」，
       下面那条通话条只在点状态文字时才摊出来放接听/拒绝/展开/挂断，平时 GONE 不占位。 */
    private TextView callHeadText;
    /* 顶栏跟随小窗等比缩小（2026-12-23）：之前只有网页那层会按 --fl-z 缩，
       原生胶囊头/头像/名字/按钮一直是固定 dp，框缩小后头显得又大又挤。
       fitWebHead() 用与网页同一条尺（min(宽/320, 高/300)，夹 0.75~1）把整条头一起缩。 */
    private float webHeadZ = -1f;
    /* 通话条左端的小头像（2026-12-04 四轮）：头行收起后仍认得出是谁。 */
    private ImageView callAvaImg;
    private TextView callAvaTxt;
    private String callPriAction = "expand", callSecAction = "hangup";
    private String callState = "";
    /* 通话条默认只报状态、不摆按钮（2026-12-08，用户：「聊天小框里不要显示通话的按钮挤压页面，
       应该也是默认隐藏，点击才出现」）：条子浮在聊天内容上方，不进顶栏的排版流，
       所以它生不长也挤不动消息；点一下状态文字才把接听/拒绝或展开/挂断摊出来。 */
    private boolean callActionsOpen = false;
    private TextView callMore;
    private boolean callVideo = false;
    private long callStartAt = 0;
    private Runnable callTicker;
    /* 通话条上的字（2026-12-04 三轮）：网页按当前语言折好交来，原生只照抄。
       没有载荷时回落简体，行为与以前一模一样。 */
    private String lbAnswer = "接听", lbReject = "拒绝", lbExpand = "展开", lbHangup = "挂断",
        lbIncoming = "来电", lbCalling = "呼叫中…", lbVoice = "语音", lbVideo = "视频";
    /* 用户正在这扇小窗里操作（2026-12-04 二轮）：输入框聚焦，或浮窗本身有焦点。
       别的联系人发来消息时，网页先问这一枚——正用着就不把窗切走（切人会重载
       网页、丢草稿/光标），那一条改走系统通知。 */
    private boolean inputFocused;
    /* 输入框里已经打了字但焦点可能不在（2026-12-04 二轮）：浮窗页 input 事件
       经 setDraft 回报。有草稿也不切人——切人会重载网页、草稿直接没。 */
    private boolean draft;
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
    /* 三种陪伴样子（2026-12-05）：watch／breathe／night 共用一个两行正文，
       文案由网页 floatCompanionOf 算好交来，原生只负责画与轮播。
       breathe 的短句在本机每 9 秒换一句（网页每 30 秒才同步一次，等它太慢），
       halo 用极淡的 --text 晕做呼吸，不加第二种色相。 */
    private TextView compTitle, compMeta;
    private View compHalo;
    private ObjectAnimator breatheAnim;
    private JSONObject watchInfo = new JSONObject();
    private JSONObject breatheInfo = new JSONObject();
    private JSONObject nightInfo = new JSONObject();
    private String[] breatheLines = new String[0];
    private int breatheIdx = 0;
    private final Runnable breatheTick = new Runnable() {
        @Override public void run() {
            if (root == null || !"breathe".equals(mode) || breatheLines.length == 0) return;
            breatheIdx = (breatheIdx + 1) % breatheLines.length;
            if (compTitle != null) compTitle.setText(breatheLines[breatheIdx]);
            root.postDelayed(this, 9000);
        }
    };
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

    private XzChatFloat(Context c) {
        ctx = c.getApplicationContext();
        hostCtx = (c instanceof android.app.Activity) ? c : ctx;
    }

    private static XzChatFloat get(Context c) {
        if (inst == null) inst = new XzChatFloat(c);
        return inst;
    }

    static boolean canDraw(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try { return Settings.canDrawOverlays(c); } catch (Exception e) { return false; }
    }

    /** 用户是不是正在这扇小窗里输入（输入框聚焦）。
        网页切人前会问这一枚：正打字就不换人，改发系统通知（2026-12-04 二轮）。
        ⚠ 只认 inputFocused，不认 webView.hasFocus()——浮层是 focusable 的，
        它有没有窗口焦点跟「用户正在打字」不是一回事，后者会把切人全挡掉。 */
    static boolean isBusy() {
        XzChatFloat f = inst;
        return !!(f != null && f.root != null && (f.inputFocused || f.draft));
    }

    /** 小窗此刻是不是收成了小球（2026-12-05，用户：「缩成圆形的悬浮小框，无法触发后台通知弹窗」）。
        网页判「系统通知要不要让路」时必须读这一枚：收球是用户在别的应用上点的，
        那一刻主 WebView 常被冻住，notifyCollapsed 那发 evaluateJavascript 不一定跑得到；
        JS 里那枚镜像停在 false，通知就一直被当成「小窗已经显示了」而压掉。
        ⚠ 只认原生字段，不读网页回写——回写可能晚到，也可能根本没到。 */
    static boolean isCollapsed() {
        XzChatFloat f = inst;
        return f != null && f.collapsed;
    }

    /** payload: { cid, name, last, lines?, unread?, avatar?, night?, mode?, size?, safeTop? }。 */
    static boolean show(Context c, String json) {
        /* 原生小窗（画中画）开着时整个应用已经在系统小窗里，别再叠一层自制悬浮窗。 */
        if (MainActivity.pipOn) { hide(c); return false; }
        if (json == null || json.trim().isEmpty()) { hide(c); return false; }
        try {
            JSONObject o = new JSONObject(json);
            String name = o.optString("name", "");
            String last = o.optString("last", "");
            if (name.isEmpty() && last.isEmpty()) { hide(c); return false; }
            XzChatFloat f = get(c);
            if (f.apply(o)) {
                try { f.prefs().edit().putString(KEY_LAST, json).apply(); } catch (Exception ignored) {}
                return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    /** 通知动作「小窗」/ 常驻控制条「小窗」：不拉主界面，直接把这一位落到悬浮聊天窗（2026-12-31）。 */
    static boolean showFromNotification(Context c, String cid) {
        if (cid == null || cid.isEmpty()) return false;
        if (!canDraw(c)) return false;
        String name = "", last = "", avatar = "", lock = "full";
        boolean night = false;
        try {
            JSONObject p = XzNotifier.loadPayload(c, cid);
            if (p != null) {
                name = p.optString("title", "");
                last = p.optString("body", "");
                avatar = p.optString("avatar", "");
                night = p.optBoolean("night", false);
                lock = p.optString("lock", "full");
            }
        } catch (Throwable ignored) {}
        if (name.isEmpty() && last.isEmpty()) {
            try {
                name = XzKeepAliveService.barName(c);
                last = XzKeepAliveService.barLast(c);
                night = XzKeepAliveService.barNight(c);
            } catch (Throwable ignored) {}
        }
        if (name.isEmpty()) name = "TA";
        return showFromBar(c, cid, name, last, avatar, night, lock);
    }

    private static boolean showFromBar(Context c, String cid, String name, String last,
                                       String avatar, boolean night, String lock) {
        try {
            JSONObject o = new JSONObject();
            /* 以上一次小窗的载荷当底（尺寸/位置/透明度/安全区沿用）；上一份的身份与
               气泡整组清掉，只留当前这一位，别把旧联系人的消息串进来。 */
            try {
                String saved = c.getApplicationContext()
                    .getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LAST, "");
                if (saved != null && !saved.isEmpty()) o = new JSONObject(saved);
            } catch (Throwable ignored) {}
            String[] drop = new String[]{"bubbles", "lines", "stickFav", "recents", "call", "speaker",
                "typing", "watch", "breathe", "breatheLines", "nightInfo", "watchText"};
            for (String k : drop) o.remove(k);
            o.put("cid", cid);
            o.put("name", name == null || name.isEmpty() ? "TA" : name);
            o.put("last", last == null ? "" : last);
            if (avatar != null && !avatar.isEmpty()) o.put("avatar", avatar);
            o.put("night", night);
            o.put("lock", lock == null || lock.isEmpty() ? "full" : lock);
            o.put("mode", "chat");
            o.put("typing", false);
            o.put("unread", 0);
            o.put("cue", false);
            boolean wasCollapsed = inst != null && inst.collapsed;
            boolean ok = show(c, o.toString());
            /* 通知动作「小窗」/ 控制条「小窗」：用户点它就是要看这扇聊天窗。
               小球态里 apply() 只会更新球面（不摊开），这里再补一拍 expand()
               把聊天窗（或新载荷重载后的浮窗页）摊出来，别只让球颤一下没反应。 */
            if (ok && wasCollapsed && inst != null && inst.collapsed) {
                try { inst.expand(); } catch (Throwable ignored) {}
            }
            return ok;
        } catch (Exception e) {
            return false;
        }
    }

    static void hide(Context c) {
        if (inst == null) return;
        inst.remove();
    }

    /** App 回到前台：只把浮窗从屏幕摘下来，不销毁网页（2026-12-31）。 */
    static void park(Context c) {
        if (inst == null) return;
        inst.parkSelf();
    }

    /** 系统报内存紧（2027-01-01）：把只停驻着（parked，没在屏幕上）的浮窗 WebView 整棵丢掉，
        别在后台一直占几十 MB；下次切出去网页 visibilitychange 会重新交一份完整载荷，按需重建。
        只处理 parked——正在显示的浮窗不能拆，UI_HIDDEN 每次切后台都会来，也不在这里拆。 */
    static void onTrimMemory(int level) {
        /* 静态资源 LRU 也一起丢掉（最多 4MB）：内存紧时这一份不该再占着。 */
        try { ASSET_CACHE.evictAll(); } catch (Throwable ignored) {}
        final XzChatFloat f = inst;
        if (f == null || !f.parked) return;
        try {
            new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
                try {
                    if (inst != null && inst.parked) inst.remove();
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    private void parkSelf() {
        if (parked) return;
        if (root == null) return;
        try { if (!collapsed) savePos(); } catch (Throwable ignored) {}
        hideKbSoft();
        hideMenu();
        stopVoice();
        stopCallTicker();
        stopBallTicker();
        stopBreatheHalo();
        try { if (root.getParent() != null && wm != null) wm.removeView(root); } catch (Throwable ignored) {}
        parked = true;
        if (webView != null) { try { webView.onPause(); } catch (Throwable ignored) {} }
    }

    /** 清除全部数据时调（2026-12-24 红米 K70）：关窗并把原生手里这一份旧联系人、
        头像、通话状态、气泡与未读一起擦掉——不能留着上一局的头像和通话带进新数据。 */
    static void resetForDataClear(Context c) {
        XzChatFloat f = inst;
        if (f == null) return;
        try { f.remove(); } catch (Throwable ignored) {}
        f.cid = "";
        f.mode = "chat";
        f.size = "medium";
        f.currentName = "TA";
        f.currentLast = "";
        f.watchText = "";
        f.speaker = "";
        f.typing = false;
        f.unread = 0;
        f.lastBallUnread = 0;
        f.seenSig = "";
        f.callState = "";
        f.callVideo = false;
        f.callStartAt = 0;
        f.callActionsOpen = false;
        f.callPriAction = "expand";
        f.callSecAction = "hangup";
        f.collapsed = false;
        f.ballCallOpen = false;
        f.avatarData = "";
        f.avatarBmp = null;
        f.currentBubbles.clear();
        f.favStickers.clear();
        try { f.prefs().edit().remove(KEY_LAST).apply(); } catch (Exception ignored) {}
    }

    static void resetSize(Context c, String mode) {
        String m = normMode(mode);
        try {
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .remove(KEY_CUSTOM + m).remove(KEY_CUSTOM_REV + m).apply();
        } catch (Exception ignored) {}
        if (inst != null && m.equals(inst.mode)) inst.remove();
    }

    /** 原生自由尺寸回读（dp + 修订时刻），给网页设置页预览/同步兜底（2027-01-01）。 */
    static String customSizeDp(Context c, String mode) {
        String m = normMode(mode);
        try {
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String s = p.getString(KEY_CUSTOM + m, "");
            if (s == null || !s.contains(",")) return "";
            String[] a = s.split(",");
            if (a.length < 2) return "";
            int w = Integer.parseInt(a[0].trim()), h = Integer.parseInt(a[1].trim());
            if (w <= 0 || h <= 0) return "";
            float d = c.getResources().getDisplayMetrics().density;
            long rev = p.getLong(KEY_CUSTOM_REV + m, 0L);
            return Math.round(w / d) + "," + Math.round(h / d) + "," + rev;
        } catch (Throwable ignored) { return ""; }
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

    /** 六档（2026-12-05）：chat／caption／card 之外再加三种陪伴样子。
        watch＝看着你（监视状态），breathe＝呼吸陪伴，night＝夜间陪着。
        白名单必须跟网页 XZ.FLOAT_MODES 同一套，否则选了新档原生会悄悄落回 chat。 */
    private static String normMode(String m) {
        if ("card".equals(m) || "caption".equals(m) || "chat".equals(m)) return m;
        if ("watch".equals(m) || "breathe".equals(m) || "night".equals(m)) return m;
        return "chat";
    }

    /** 小卡与三种陪伴样子共用「宽按预设、高按内容」的那条路。 */
    private static boolean cardLike(String m) {
        return "card".equals(m) || "watch".equals(m) || "breathe".equals(m) || "night".equals(m);
    }

    private boolean apply(JSONObject o) {
        /* 没权限时原来一声不响地 return：网页以为交出去了，用户只看到「小窗没了」。
           这里落一条足迹（同一种原因只记一次），下次「下载/序字卡-启动-*.txt」
           里就能看到是权限被系统收回，而不是版本坏了。 */
        if (!canDraw(ctx)) { noteSkip("没有悬浮窗权限（系统设置 → 显示在其他应用上层）"); return false; }
        clearSkip();
        if (parked) {
            parked = false;
            if (webView != null) {
                try { webView.onResume(); } catch (Throwable ignored) {}
                /* parkSelf() 里调过 webView.onPause()（会暂停该 WebView 的 JS 定时器）：
                   只 onResume 不够，把定时器一起放行，浮窗页的回话钟/通知才继续跑。 */
                try { webView.resumeTimers(); } catch (Throwable ignored) {}
            }
        }
        String nextMode = normMode(o.optString("mode", "chat"));
        String nextSize = o.optString("size", "medium");
        if (!"small".equals(nextSize) && !"large".equals(nextSize)) nextSize = "medium";
        ScrollKeep keep = collapsed ? null : captureScroll();
        if (!collapsed && root != null && (!nextMode.equals(mode) || !nextSize.equals(size))) { remove(); keep = null; }
        mode = nextMode;
        size = nextSize;
        String prevCid = cid;
        cid = o.optString("cid", "");
        night = o.optBoolean("night", false);
        String prevLock = lockMode;
        lockMode = o.optString("lock", "full");
        /* 换人或隐私档被改：URL 里那一份要跟着换，否则页面还停在旧人或旧档。 */
        if ((!lockMode.equals(prevLock) || (prevCid != null && !prevCid.equals(cid))) && webChat && webView != null) {
            try { webView.loadUrl(webUrlFor()); } catch (Throwable ignored) {}
        }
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
        /* 陪伴三档的正文（2026-12-05）：三份对象都可以缺席（别的模式不带），
           缺席就留空对象——paintCompanion 会写空白而不是抛异常。 */
        JSONObject wo = o.optJSONObject("watch");
        JSONObject bo = o.optJSONObject("breathe");
        JSONObject no = o.optJSONObject("night");
        watchInfo = wo == null ? new JSONObject() : wo;
        breatheInfo = bo == null ? new JSONObject() : bo;
        nightInfo = no == null ? new JSONObject() : no;
        List<String> bl = parseLines(o.optJSONArray("breatheLines"));
        breatheLines = bl.toArray(new String[0]);
        String bline = breatheInfo.optString("line", "");
        breatheIdx = 0;
        for (int bi = 0; bi < breatheLines.length; bi++) {
            if (breatheLines[bi].equals(bline)) { breatheIdx = bi; break; }
        }
        /* 「换一位」那一列（2026-11-30）：只 id／名字／未读，不带头像。 */
        JSONArray rc = o.optJSONArray("recents");
        recents = rc == null ? new JSONArray() : rc;
        lastSafeTop = o.optInt("safeTop", 0);
        /* 通话条（2026-12-04，2026-12-08 改）：只认三种通话态，其余（结束/空）一律收掉。
           摊开的小球不在这里处理（走 paintBall 的球卡）；聊天窗里这条默认只报状态，
           状态一换就折回「不带按钮」——按钮要点一下才出来。 */
        String prevCall = callState;
        JSONObject callObj = o.optJSONObject("call");
        String nextCall = callObj == null ? "" : callObj.optString("state", "");
        if (!"incoming".equals(nextCall) && !"calling".equals(nextCall) && !"connected".equals(nextCall)) nextCall = "";
        callState = nextCall;
        if (!nextCall.equals(prevCall)) callActionsOpen = false;
        callVideo = callObj != null && callObj.optBoolean("video", false);
        callStartAt = callObj == null ? 0 : callObj.optLong("startAt", 0);
        /* 通话条上的字：网页按语言折好交来；缺键保留上一次（默认简体）。 */
        JSONObject lbl = o.optJSONObject("callLabels");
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
        /* 小球态遇到来电不再把整扇聊天窗撑开（2026-12-07，用户：「小圆球里显示通话时长，
           点一下出现挂断/接听」）：球底挂一枚「来电」小片、弹一下把眼睛带过去；
           点球才摊出接听/拒绝。⚠ 用户主动收起的小球，任何一种状态同步都不该自己撑开。 */
        if (collapsed && "incoming".equals(callState) && !"incoming".equals(prevCall)) pulseBall();
        /* 新消息轻震：整窗与小球两条路都要提示，所以放在 collapsed 分支之前。 */
        if (o.optBoolean("cue", false)) cueVibrate();
        /* 收成小球时只更新球上的头像/未读，不因为 mode/size 变化把球拆成聊天窗。 */
        if (collapsed) {
            int pw = o.optInt("sizeW", 0), ph = o.optInt("sizeH", 0);
            if (pw > 0 && ph > 0) {
                try {
                    prefs().edit().putString(KEY_CUSTOM + mode, dp(pw) + "," + dp(ph))
                        .remove(KEY_CUSTOM_REV + mode).apply();
                } catch (Exception ignored) {}
            }
            /* 新消息让小球弹一下（2026-12-05）：球只有角标、读不到内容；系统通知
               照旧会弹（ballNow 那条），这一下只是把眼睛带到球上。只在这一拍未读
               真的变多、且球已经在屏上时弹——首次浮出不弹，30 秒刷新也不弹。 */
            boolean ballWasShown = root != null && root.getParent() != null;
            if (root == null) buildBall(0, 0);
            if (root == null) return false;
            paintBall();
            if (ballWasShown && unread > lastBallUnread) pulseBall();
            lastBallUnread = unread;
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
                /* 网页（预览拖出来的）尺寸是权威源：写入后清掉原生自有修订标，
                   避免下一次回读把网页刚改的值又盖回原生旧值。 */
                prefs().edit().putString(KEY_CUSTOM + mode, rawW + "," + rawH)
                    .remove(KEY_CUSTOM_REV + mode).apply();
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
        /* 输入法焦点（2026-12-04 华为畅享70X）：⚠ 别在这里无条件把窗口改成可聚焦。
           可聚焦的 TYPE_APPLICATION_OVERLAY 会一直占着输入法：浮窗一摊开，别的应用
           点输入框就弹不出键盘（收成小球＝窗没了才好）。所以常态一律不可聚焦，
           只有用户真的点进浮窗输入框（showKbSoft）才临时借焦点，键盘收掉即交还。
           `if (!inputFocused) baseY` 同一条：打字时窗口已被键盘顶上去了，
           别把抬高的 y 当成落位，否则 kbListener 会再往上叠一次。 */
        if (webChat && lp != null) {
            if (!inputFocused) baseY = lp.y;
            setKbFocus(inputFocused);
            if (!kbAttached) {
                kbAttached = true;
                try { root.getViewTreeObserver().addOnGlobalLayoutListener(kbListener); } catch (Exception ignored) {}
            }
        }
        paint();
        /* 设置里开了/关了「窗口变小时等比缩小」：网页读同一个 localStorage 键，叫它当场重算
           （2026-12-16）。浮窗页还没加载完时 evaluate 会被丢，页面 boot 自己还会再跑一次。 */
        if (webChat) evalWebFit();
        restoreScroll(keep);
        root.setAlpha(alpha);
        if (root.getParent() == null) {
            try { wm.addView(root, lp); } catch (Exception e) { remove(); return false; }
            kickWebRepaint();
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
        callHeadText = null;
        webHeadZ = -1f;
        if ("card".equals(mode)) buildCard();
        else if ("watch".equals(mode) || "breathe".equals(mode) || "night".equals(mode)) buildCompanion();
        else if ("chat".equals(mode)) buildChat();
        else buildCaption();
        bindDrag(dragHandle != null ? dragHandle : root);

        int x = 0;
        int y = (cardLike(mode) ? dp(112) : "chat".equals(mode) ? dp(70) : dp(50)) + minY;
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
        if (cardLike(mode)) {
            /* 小卡与三种陪伴样子：宽按预设，高按内容（多一行状态，不写死）。 */
            width = dp("small".equals(size) ? 250 : "large".equals(size) ? 326 : 286);
            height = ViewGroup.LayoutParams.WRAP_CONTENT;
        } else if ("chat".equals(mode)) {
            /* 2027-01-01：小窗默认与三档整体放大一档（用户：「小框太小，很多功能无法触碰」）。
               旧的 240×280 最小档会让页面按 .75 比例缩成一片小字，现在最小 320×440（zoom=1）。 */
            width = dp("small".equals(size) ? 320 : "large".equals(size) ? 440 : 380);
            height = dp("small".equals(size) ? 460 : "large".equals(size) ? 720 : 580);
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
        /* 未读角标按内容撑宽：定宽 18dp 装不下两位/99+，Vivo S50 等机型会被裁成半个数字。 */
        badge.setIncludeFontPadding(false);
        badge.setSingleLine(true);
        badge.setPadding(dp(5), dp(1), dp(5), dp(1));
        badge.setMinWidth(dp(18));
        badge.setMinHeight(dp(18));
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        blp.rightMargin = dp(6);
        blp.gravity = Gravity.CENTER_VERTICAL;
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
        row.addView(grip, new LinearLayout.LayoutParams(dp(30), ViewGroup.LayoutParams.MATCH_PARENT));
        bindResize(grip);
        dragHandle = null;
        root = row;
    }

    /** 三种陪伴样子（2026-12-05，用户：「悬浮框要更多陪伴模式」）：
        watch＝谁在看着你，breathe＝呼吸陪伴，night＝夜间陪着。
        形制与小卡同一副比例尺：头像＋两行字＋未读＋×；区别只有正文与头像那圈呼吸。
        正文全部由网页 floatCompanionOf 算好（title/meta），原生不另写文案。
        ⚠ 别在这里加第三种色相：深夜与「正在翻看」都只靠纸面、墨色与字重区分。 */
    private void buildCompanion() {
        int avatar = dp("small".equals(size) ? 34 : "large".equals(size) ? 44 : 38);
        int padL = dp("small".equals(size) ? 10 : 12);
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(padL, dp(9), dp(8), dp(9));

        /* 头像框里多垫一层 halo：breathe 档用 05→16% 的墨晕做呼吸，
           其它两档 alpha 常 0（不显示，也不占交互）。 */
        FrameLayout ava = new FrameLayout(ctx);
        compHalo = new View(ctx);
        GradientDrawable hb = new GradientDrawable();
        hb.setShape(GradientDrawable.OVAL);
        hb.setColor(night ? 0xFFEDEDED : 0xFF202020);
        compHalo.setBackground(hb);
        compHalo.setAlpha(0f);
        FrameLayout.LayoutParams hlp = new FrameLayout.LayoutParams(avatar + dp(10), avatar + dp(10));
        hlp.gravity = Gravity.CENTER;
        ava.addView(compHalo, hlp);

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
        FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(avatar, avatar);
        ilp.gravity = Gravity.CENTER;
        ava.addView(avatarImg, ilp);

        avatarText = new TextView(ctx);
        avatarText.setGravity(Gravity.CENTER);
        avatarText.setTextSize(TypedValue.COMPLEX_UNIT_SP, "large".equals(size) ? 18f : 16f);
        avatarText.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        FrameLayout.LayoutParams tlp = new FrameLayout.LayoutParams(avatar, avatar);
        tlp.gravity = Gravity.CENTER;
        ava.addView(avatarText, tlp);

        LinearLayout.LayoutParams avlp = new LinearLayout.LayoutParams(avatar + dp(8), avatar + dp(8));
        avlp.rightMargin = dp(8);
        row.addView(ava, avlp);

        LinearLayout mid = new LinearLayout(ctx);
        mid.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        mlp.rightMargin = dp(4);
        compTitle = new TextView(ctx);
        compTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, "large".equals(size) ? 14.5f : 13.5f);
        compTitle.setSingleLine(true);
        compTitle.setEllipsize(TextUtils.TruncateAt.END);
        mid.addView(compTitle);
        compMeta = new TextView(ctx);
        compMeta.setTextSize(TypedValue.COMPLEX_UNIT_SP, "large".equals(size) ? 12.5f : 11.5f);
        compMeta.setSingleLine(true);
        compMeta.setEllipsize(TextUtils.TruncateAt.END);
        mid.addView(compMeta);
        row.addView(mid, mlp);

        badge = new TextView(ctx);
        badge.setGravity(Gravity.CENTER);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        badge.setTextColor(Color.WHITE);
        badge.setBackground(pill(0xFF4A4A4A));
        badge.setIncludeFontPadding(false);
        badge.setSingleLine(true);
        badge.setPadding(dp(5), dp(1), dp(5), dp(1));
        badge.setMinWidth(dp(18));
        badge.setMinHeight(dp(18));
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        blp.rightMargin = dp(4);
        blp.gravity = Gravity.CENTER_VERTICAL;
        badge.setVisibility(View.GONE);
        row.addView(badge, blp);

        closeText = new TextView(ctx);
        closeText.setText("×");
        closeText.setGravity(Gravity.CENTER);
        closeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        closeText.setPadding(dp(8), dp(2), dp(3), dp(2));
        row.addView(closeText);

        grip = new ResizeGrip(ctx, night ? 0x99A8A8A8 : 0x996B6B6B);
        row.addView(grip, new LinearLayout.LayoutParams(dp(18), ViewGroup.LayoutParams.MATCH_PARENT));
        bindResize(grip);
        dragHandle = null;
        root = row;
    }

    /** chat＝最近几句＋输入行；头那一行是拖拽把手，正文可滚，输入与发送不参与拖拽。 */
    /* ---------- 真聊天页（WebView）----------
       第二个 WebView 加载 index.html?float=1&cid=…，只画消息列表与输入栏；
       窗口外壳仍是这里的原生头行、拖动与缩放。网页从同源 IDB/localStorage
       读档，跨页用 rev/adoptStored 与主页面互相同步。
       加载失败返回 false，buildChat() 会继续走原来的原生简版，不开天窗。 */
    /** 小窗窗口高度（物理 px）：与 build() 里预设/自由尺寸同一口径，供矮窗收紧顶栏用。 */
    private int chatWindowHeightPx() {
        int h = dp("small".equals(size) ? 460 : "large".equals(size) ? 720 : 580);
        try {
            String custom = prefs().getString(KEY_CUSTOM + "chat", "");
            if (custom != null && custom.contains(",")) {
                String[] p = custom.split(",");
                if (p.length >= 2) h = Integer.parseInt(p[1]);
            }
        } catch (Exception ignored) {}
        return h;
    }

    /** 小窗（≤ 460dp 高）把胶囊顶栏收一档：34dp 高、小头像、28dp 按钮（新最小高 440 后仍用到）。 */
    private boolean compactWebHead() {
        return chatWindowHeightPx() <= dp(460);
    }

    private boolean buildChatWeb() {
        try {
            int ink = night ? 0xFFEDEDED : 0xFF202020;
            int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;
            boolean compact = compactWebHead();
            webKbCss = -1;
            webReady = false;
            final int loadSeq = ++webLoadSeq;
            /* 窗口失去焦点（用户切到别的应用/桌面）：当场收键盘并清掉 WebView 焦点，
               否则这枚浮层会一直占着 IME，别的应用点输入框弹不出键盘（2026-12-04）。 */
            FrameLayout wrapper = new FrameLayout(ctx) {
                @Override public void onWindowFocusChanged(boolean hasWindowFocus) {
                    super.onWindowFocusChanged(hasWindowFocus);
                    /* 等 300ms 再看：个别 ROM 在键盘自己的窗口起来时会先甩一次失焦，
                       立刻收会把刚请出来的键盘又关掉（iQOO Neo7 的「偶尔不弹」）。
                       真切到别的应用时，300ms 后这枚窗仍然没有窗口焦点，那时收才准。 */
                    if (!hasWindowFocus && root != null) {
                        root.postDelayed(() -> {
                            if (root != null && !root.hasWindowFocus()) hideKbSoft();
                        }, 300);
                    }
                }
            };
            LinearLayout box = new LinearLayout(ctx);
            box.setOrientation(LinearLayout.VERTICAL);
            /* 顶上只给这枚悬浮胶囊留位置：网页内容从它下面起，胶囊自己浮在纸面上，
               不再是一条通栏的「标题栏」（2026-12-07，用户：「顶栏挤、像标题栏」）。 */
            box.setPadding(0, dp(compact ? 44 : 52), 0, dp(4));
            webBox = box;

            LinearLayout head = new LinearLayout(ctx);
            head.setOrientation(LinearLayout.HORIZONTAL);
            head.setGravity(Gravity.CENTER_VERTICAL);
            head.setMinimumHeight(dp(compact ? 34 : 40));
            head.setPadding(dp(compact ? 5 : 6), 0, dp(compact ? 3 : 4), 0);
            int av = dp(compact ? 22 : 26);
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
            avlp.rightMargin = dp(8);
            head.addView(avatarImg, avlp);
            avatarText = new TextView(ctx);
            avatarText.setGravity(Gravity.CENTER);
            avatarText.setTextSize(TypedValue.COMPLEX_UNIT_SP, compact ? 11f : 12f);
            avatarText.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
            avatarText.setTextColor(ink);
            head.addView(avatarText, new LinearLayout.LayoutParams(av, av));
            nameText = new TextView(ctx);
            nameText.setTextSize(TypedValue.COMPLEX_UNIT_SP, compact ? 13.5f : 14.5f);
            nameText.setTextColor(ink);
            nameText.setSingleLine(true);
            nameText.setEllipsize(TextUtils.TruncateAt.END);
            try { nameText.setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)); } catch (Throwable ignored) {}
            head.addView(nameText, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            /* 通话状态就写在名字右边的空白里（用户圈的正是这一格），不另起一行、
               不撑高胶囊，也不盖住消息。点它才摊出通话条上的按钮。 */
            callHeadText = new TextView(ctx);
            callHeadText.setTextSize(TypedValue.COMPLEX_UNIT_SP, compact ? 10.5f : 11.5f);
            callHeadText.setTextColor(ink2);
            callHeadText.setSingleLine(true);
            callHeadText.setEllipsize(TextUtils.TruncateAt.END);
            callHeadText.setGravity(Gravity.CENTER_VERTICAL);
            callHeadText.setPadding(dp(4), dp(2), dp(4), dp(2));
            callHeadText.setVisibility(View.GONE);
            callHeadText.setOnClickListener(v -> toggleCallActions());
            LinearLayout.LayoutParams chl = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            chl.gravity = Gravity.CENTER_VERTICAL;
            chl.leftMargin = dp(4);
            head.addView(callHeadText, chl);
            chatBadge = new TextView(ctx);
            chatBadge.setGravity(Gravity.CENTER);
            chatBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f);
            chatBadge.setTextColor(Color.WHITE);
            chatBadge.setBackground(pill(night ? 0xFF6A6A6A : 0xFF4A4A4A));
            chatBadge.setIncludeFontPadding(false);
            chatBadge.setSingleLine(true);
            chatBadge.setPadding(dp(5), dp(1), dp(5), dp(1));
            chatBadge.setMinimumWidth(dp(16));
            chatBadge.setMinimumHeight(dp(16));
            chatBadge.setVisibility(View.GONE);
            LinearLayout.LayoutParams cbl = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            cbl.gravity = Gravity.CENTER_VERTICAL;
            cbl.leftMargin = dp(6);
            cbl.rightMargin = dp(2);
            head.addView(chatBadge, cbl);
            /* 只剩两枚：收起（下折）与「⋯」。
               换一位 / 打开聊天 / 关闭小窗收进「⋯」——三枚字钮并排正是「像标题栏」的来源。 */
            /* 顶栏斜箭头＝调大小把手（2027-01-01）：旧版右下角 18dp 小角标正好压在
               发送/语音键上（点发送常被它吃掉），又小又难摸。把 32dp 的斜箭头放到
               原生胶囊里：左右上下拖都能改宽高，不挡网页里任何按钮。 */
            headGrip = new ResizeHandle(ctx, ink2);
            headGrip.setContentDescription("拖动调整窗口大小");
            LinearLayout.LayoutParams hgl = new LinearLayout.LayoutParams(
                dp(compact ? 28 : 32), dp(compact ? 28 : 32));
            hgl.gravity = Gravity.CENTER_VERTICAL;
            hgl.leftMargin = dp(1);
            hgl.rightMargin = dp(1);
            head.addView(headGrip, hgl);
            bindResize(headGrip);
            minText = new TextView(ctx);
            minText.setText("▾");
            minText.setGravity(Gravity.CENTER);
            minText.setTextSize(TypedValue.COMPLEX_UNIT_SP, compact ? 13.5f : 15f);
            minText.setTextColor(ink2);
            minText.setContentDescription("收成小球");
            minText.setPadding(dp(8), 0, dp(8), 0);
            head.addView(minText, new LinearLayout.LayoutParams(dp(compact ? 28 : 32), dp(compact ? 28 : 32)));
            moreText = new TextView(ctx);
            moreText.setText("⋯");
            moreText.setGravity(Gravity.CENTER);
            moreText.setTextSize(TypedValue.COMPLEX_UNIT_SP, compact ? 15f : 17f);
            moreText.setTextColor(ink2);
            moreText.setContentDescription("更多");
            moreText.setPadding(dp(6), 0, dp(6), 0);
            moreText.setOnClickListener(v -> toggleMenu());
            head.addView(moreText, new LinearLayout.LayoutParams(dp(compact ? 28 : 32), dp(compact ? 28 : 32)));
            /* 旧版这三枚还挂在字段上；换成胶囊后它们不在这棵树里，
               必须清空，否则 bindDrag/旧路径按屏幕坐标还能「点中」已经不在的钮。 */
            swapText = null;
            openText = null;
            closeText = null;
            /* 名字不做 clickable：点它由头行的 bindDrag 判（hit(nameText)），
               这样在名字上按住也能拖窗；长按换一位仍留给左边那枚头像。 */
            nameText.setOnLongClickListener(null);
            dragHandle = head;
            headBar = head;
            paintHead();

            webView = new WebView(hostCtx != null ? hostCtx : ctx);
            webView.setBackgroundColor(Color.TRANSPARENT);
            /* 小窗里的长按同样不能起 WebView 自己的选择态（2026-12-09，小米 13 /
               红米 K80 Pro：「长按气泡没有引用」）：浮窗页也是同一份网页，站内长按
               菜单挂在 holdPress 上，pointercancel 一来就被掐断。与主 WebView 同一条修法。 */
            try { XzWebView.tameLongPress(webView); } catch (Throwable ignored) {}
            /* 小窗里的滚动条也不画（与 MainActivity 同一条，2026-12-03）：
               CSS 藏的只是网页那层滚动条，WebView 自己的那层要在这里关；
               小窗只有 240~320 宽，右侧一条灰带尤其挤字。滚动本身不受影响。 */
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);
            WebSettings ws = webView.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);
            ws.setMediaPlaybackRequiresUserGesture(false);
            ws.setAllowFileAccess(false);
            /* 浮窗里同样不让双指把整页放大（2026-12-30，与 MainActivity 同一条）：
               WebSettings.setSupportZoom 默认 true，只关 builtInZoomControls 挡不住捏合手势。 */
            ws.setSupportZoom(false);
            ws.setBuiltInZoomControls(false);
            ws.setDisplayZoomControls(false);
            try { ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); } catch (Throwable ignored) {}
            /* 浮窗页是本地 assets（serveAsset 内存 LRU 兜住热文件），资源 URL 都带 ?v= 版本戳，
               APK 升级即换 URL；不再整页 LOAD_NO_CACHE，让 WebView 自己复用未变的本地资源。 */
            ws.setCacheMode(WebSettings.LOAD_DEFAULT);
            /* 系统字体放大校准（2026-12-03）：主页面已经量出并落过 textZoom 时，
               浮窗这个 WebView 跟着用同一个值——否则小窗字比主窗大一圈。 */
            try {
                if (XzApp.textZoomPct > 0) ws.setTextZoom(XzApp.textZoomPct);
            } catch (Throwable ignored) {}
            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            /* 输入法（2026-12-04，用户：「打开悬浮小框时，手机其他的输入栏就无法打开键盘了，
               因为无法关闭悬浮小框的键盘和输入中状态」）：
               ⚠ 别在触摸里无条件 showSoftInput——旧码任何一次点按都会重开键盘，
               用户在别的应用里再点输入框时，IME 仍被这枚浮窗占着。
               现在只在浮窗网页回报「真的点进输入框」时请一次（FloatWebBridge.showKb），
               焦点走了、窗口失去焦点、或点原生头行时都收（hideKbSoft）。 */
            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);
            webView.addJavascriptInterface(new FloatWebBridge(), "XZFloatNative");
            webView.setWebChromeClient(new WebChromeClient());
            webView.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                    return serveAsset(req);
                }
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    /* 浮窗里不跳外链：所有页面都在同一个壳里。 */
                    return true;
                }
                @Override public void onReceivedError(WebView v, WebResourceRequest req, android.webkit.WebResourceError err) {
                    if (req == null || !req.isForMainFrame()) return;
                    /* 真聊天页起不来：当场退回原生简版，别留一扇白窗。 */
                    v.post(() -> {
                        /* 已经收球/关闭（webChat=false）时别再复活：销毁 WebView 自己也会回调这里。 */
                        if (!webChat) return;
                        try { XzLog.mark("浮窗网页加载出错，回落原生：" + (err == null ? "" : err.getDescription())); } catch (Throwable ignored) {}
                        forceNativeChat = true;
                        fallbackNativeChat();
                    });
                }
            });
            webUrl = webUrlFor();
            webView.loadUrl(webUrl);
            box.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
            wrapper.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            /* 网页挂好前先盖一层最近消息预览＋「正在打开聊天…」（2026-12-20）：
               切后台新建第二个 WebView 时脚本还要跑一会儿，旧版这段时间只有纸面灰底。
               头栏后加、画在遮层上面，所以头像/名字/⋯ 照旧可点。 */
            webLoadMask = buildWebLoadMask();
            wrapper.addView(webLoadMask, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            /* 顶部只有一枚悬浮胶囊（2026-12-08）：通话条不再排进这条竖列，
               它挂成一枚浮条（placeCallBar），多两枚按钮也挤不动聊天内容。 */
            LinearLayout topStack = new LinearLayout(ctx);
            topStack.setOrientation(LinearLayout.VERTICAL);
            topStack.setPadding(dp(compact ? 6 : 8), dp(compact ? 4 : 6), dp(compact ? 6 : 8), 0);
            webTop = topStack;
            callBar = buildCallBar();
            topStack.addView(head, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            FrameLayout.LayoutParams hlp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            hlp.gravity = Gravity.TOP;
            wrapper.addView(topStack, hlp);
            /* 通话条：浮在顶栏下面（MATCH_PARENT 宽、左右让 8dp），默认 GONE；
               出现时只盖住消息区顶部一小条，不参与 box 的顶部内距。 */
            FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            clp.gravity = Gravity.TOP;
            clp.leftMargin = dp(8);
            clp.rightMargin = dp(8);
            clp.topMargin = dp(52);
            wrapper.addView(callBar, clp);
            /* 顶栏长高（系统字体放大、换行）时把 WebView 往下让出来，并让通话浮条跟着下移；
               高度没变时 syncWebTopPad 自己不动，不会来回抖。通话条本身不算进内距。 */
            topStack.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
                syncWebTopPad();
                placeCallBar();
            });

            /* 换一位（2026-12-03）：真聊天页也要能长按头像/名字切人；
               选完走 XZ.apkFloatPick(cid)，原生 apply 收到新 cid 会重载网页 URL。 */
            pickBox = new LinearLayout(ctx);
            pickBox.setOrientation(LinearLayout.VERTICAL);
            pickBox.setVisibility(View.GONE);
            pickBox.setBackground(paper(night ? 0xFF2A2A2A : 0xFFFFFFFF, dp(16)));
            pickBox.setPadding(dp(10), dp(8), dp(10), dp(8));
            pickBox.setClickable(true);
            pickBox.setElevation(dp(12));
            pickList = new LinearLayout(ctx);
            pickList.setOrientation(LinearLayout.VERTICAL);
            /* 群多/联系人多了之后这一列会高过浮窗：包进 ScrollView 才能上下滑（2026-12-15 小米 13）。 */
            ScrollView pickScroll = new ScrollView(ctx);
            pickScroll.setFillViewport(true);
            pickScroll.addView(pickList, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            pickBox.addView(pickScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            pickBox.setOnClickListener(v -> { /* 吃掉点击，不漏到下面 */ });
            wrapper.addView(pickBox, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            View.OnLongClickListener picker = v -> { togglePicker(true); return true; };
            if (avatarImg != null) {
                avatarImg.setOnLongClickListener(picker);
                avatarImg.setOnClickListener(v -> openMainChat());
            }
            if (avatarText != null) {
                avatarText.setLongClickable(true);
                avatarText.setOnLongClickListener(picker);
                avatarText.setOnClickListener(v -> openMainChat());
            }
            /* ⚠ 名字上不再挂长按：挂了以后它变成 longClickable，会在 DOWN 就吃掉事件，
               整枚胶囊几乎没地方拖窗。换一位只留头像长按 / ⋯ 菜单两条路。 */

            /* 右下角旧缩放角标已撤掉（2027-01-01）：它压在网页发送/语音键上，
               调大小改走顶栏斜箭头与「⋯」里的放大/缩小窗口。 */
            root = wrapper;
            webChat = true;
            /* 兜底看门狗（2026-12-20）：6 秒还没收到网页 ready，就主动查一眼聊天页挂没挂；
               真挂上了＝只收遮层并逼重画，没挂上＝回落原生简版，别让灰屏一直挂着。 */
            final WebView created = webView;
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                if (!webChat || webView != created || loadSeq != webLoadSeq || webReady || collapsed) return;
                try {
                    created.evaluateJavascript(
                        "(function(){try{return !!(window.XZ&&XZ.ViewChuanxun&&document.querySelector('.view.cx')&&document.querySelector('#chatList'))?'1':'0'}catch(e){return '0'}})()",
                        val -> {
                            if (!webChat || webView != created || loadSeq != webLoadSeq) return;
                            if (val != null && val.indexOf("1") >= 0) {
                                webReady = true;
                                if (webLoadMask != null) webLoadMask.setVisibility(View.GONE);
                                kickWebRepaint();
                            } else {
                                try { XzLog.mark("浮窗网页超时未挂载，回落原生"); } catch (Throwable ignored) {}
                                forceNativeChat = true;
                                fallbackNativeChat();
                            }
                        });
                } catch (Throwable ignored) {}
            }, 6000);
            /* 不在这里抢焦点（2026-12-04）：旧码一建好就 requestFocusFromTouch，
               键盘会在用户没点输入框时自己弹出来，且切到别的应用后仍被这枚窗占着。
               要点输入框时由网页 focusin → XZFloatNative.showKb 再请。 */
            return true;
        } catch (Throwable e) {
            try { XzLog.mark("浮窗网页模式没起来，回落原生：" + e); } catch (Throwable ignored) {}
            try { if (webView != null) { webView.destroy(); webView = null; } } catch (Throwable ignored) {}
            webChat = false;
            return false;
        }
    }

    private String webUrlFor() {
        return "https://localhost/index.html?float=1&cid=" + Uri.encode(cid == null ? "" : cid)
            + "&lock=" + Uri.encode(lockMode == null ? "full" : lockMode);
    }

    /* 浮窗静态资源内存 LRU（2027-01-01）：serveAsset 原来每个请求都从 APK 现开 assets 流，
       浮窗 WebView 重建/重挂时 CSS 与几个大 JS 又要重新解压一遍。只缓存文本类资源（≤4MB），
       进程内有效；APK 升级重启后自然清空，不会拿旧文件。 */
    private static final android.util.LruCache<String, byte[]> ASSET_CACHE =
        new android.util.LruCache<String, byte[]>(4 * 1024 * 1024) {
            @Override protected int sizeOf(String k, byte[] v) { return v == null ? 0 : v.length; }
        };

    private static boolean cacheableAsset(String path) {
        String p = path == null ? "" : path.toLowerCase(Locale.US);
        return p.endsWith(".html") || p.endsWith(".js") || p.endsWith(".css")
            || p.endsWith(".json") || p.endsWith(".svg");
    }

    private static byte[] readAssetBytes(Context c, String path) {
        try (InputStream in = c.getAssets().open("public" + path)) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(8192);
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } catch (Throwable e) {
            return null;
        }
    }

    /* 资源从 APK 的 assets/public 现取：https://localhost/... 与主界面同源，
       localStorage/IDB 才接得上主页面那份存档。 */
    private WebResourceResponse serveAsset(WebResourceRequest req) {
        try {
            String path = req.getUrl().getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
            if (path.indexOf("..") >= 0) return null;
            Context c = hostCtx != null ? hostCtx : ctx;
            InputStream in;
            if (cacheableAsset(path)) {
                byte[] bytes = ASSET_CACHE.get(path);
                if (bytes == null) {
                    bytes = readAssetBytes(c, path);
                    if (bytes == null) return null;
                    ASSET_CACHE.put(path, bytes);
                }
                in = new java.io.ByteArrayInputStream(bytes);
            } else {
                in = c.getAssets().open("public" + path);
            }
            String ext = MimeTypeMap.getFileExtensionFromUrl(path);
            String mime = ext == null ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (mime == null) {
                if (path.endsWith(".js")) mime = "application/javascript";
                else if (path.endsWith(".css")) mime = "text/css";
                else if (path.endsWith(".json")) mime = "application/json";
                else if (path.endsWith(".svg")) mime = "image/svg+xml";
                else if (path.endsWith(".png")) mime = "image/png";
                else if (path.endsWith(".jpg") || path.endsWith(".jpeg")) mime = "image/jpeg";
                else mime = "application/octet-stream";
            }
            return new WebResourceResponse(mime, "UTF-8", in);
        } catch (Throwable e) {
            return null;
        }
    }

    /* 浮窗网页能用的原生动作：都在 UI 线程上跑，别让 JS 线程直接摸 View。 */
    /** 浮窗桥回调要回主线程：收起成球时 root 为 null，但 keptRoot/webView 还在。 */
    private void postToFloat(Runnable r) {
        View v = root != null ? root : (keptRoot != null ? keptRoot : webView);
        if (v != null) {
            try { v.post(r); return; } catch (Throwable ignored) {}
        }
        try { r.run(); } catch (Throwable ignored) {}
    }

    private final class FloatWebBridge {
        /* 浮窗聊天页挂好 / 挂失败（2026-12-20）：ready 收掉加载遮层并逼一次重绘；
           fail 当场回落原生简版（别把灰屏一直留在屏幕上）。 */
        @JavascriptInterface public void ready() {
            postToFloat(() -> {
                webReady = true;
                if (webLoadMask != null) webLoadMask.setVisibility(View.GONE);
                kickWebRepaint();
            });
        }
        @JavascriptInterface public void fail(final String why) {
            postToFloat(() -> {
                if (!webChat || !"chat".equals(mode)) return;
                try { XzLog.mark("浮窗网页挂载失败，回落原生：" + why); } catch (Throwable ignored) {}
                forceNativeChat = true;
                fallbackNativeChat();
            });
        }
        @JavascriptInterface public void openMain() {
            if (root != null) root.post(() -> openMainChat());
        }
        @JavascriptInterface public void close() {
            if (root != null) root.post(() -> hide(ctx));
        }
        @JavascriptInterface public void collapse() {
            if (root != null) root.post(() -> collapse());
        }
        @JavascriptInterface public void pickImage() {
            if (root != null) root.post(() ->
                QuickReplyActivity.openImage(hostCtx != null ? hostCtx : ctx, cid, currentName, currentLast, night));
        }
        @JavascriptInterface public void voice() {
            if (root != null) root.post(() ->
                QuickReplyActivity.open(hostCtx != null ? hostCtx : ctx, cid, currentName, currentLast, night, true));
        }
        /* 读系统剪贴板纯文字（2026-12-02）：浮窗页「+ → 粘贴文字」走这里。
           浮窗页只挂了 XZFloatNative，网页侧的 navigator.clipboard.readText
           实测 Permission denied；Android 10+ 只允许前台有焦点的应用读剪贴板，
           而这一下正好是用户点按钮的时候。读不到（没焦点／剪贴板是图片）回空串，
           网页侧说「剪贴板里没有文字」，不静默当作空。 */
        @JavascriptInterface public String pasteText() {
            try {
                ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null || !cm.hasPrimaryClip()) return "";
                ClipData clip = cm.getPrimaryClip();
                if (clip == null || clip.getItemCount() == 0) return "";
                CharSequence cs = clip.getItemAt(0).coerceToText(ctx);
                return cs == null ? "" : cs.toString();
            } catch (Throwable e) {
                return "";
            }
        }
        /* 输入法（2026-12-04）：只在浮窗网页真正 focusin 到输入框时请一次；
           焦点走了 / 点非输入区 / 窗口失去焦点都收。旧码在 Activity 里无条件
           showSoftInput，别的应用再点输入框时键盘被这枚浮窗占着起不来。 */
        @JavascriptInterface public void showKb() {
            if (root != null) root.post(() -> showKbSoft());
        }
        @JavascriptInterface public void hideKb() {
            if (root != null) root.post(() -> hideKbSoft());
        }
        /* 草稿有无（2026-12-04 二轮）：网页在 input/定时拍里回报。
           有草稿就别让别人的消息把这扇窗切走。 */
        @JavascriptInterface public void setDraft(final boolean d) {
            if (root != null) root.post(() -> { draft = d; });
        }
        /* 小窗是不是收成了圆形小球（2026-12-24，用户：「有桌面悬浮小框为圆形时，
           无法触发后台通知弹窗」）：浮窗页（?float=1）自己就是聊天页，收球后网页树还留着，
           里面的回话钟照样走；它必须知道现在看不见内容，别把新消息按「正看着」吞掉。 */
        @JavascriptInterface public boolean collapsed() {
            return XzChatFloat.this.collapsed;
        }
        /* 浮窗页没有 Capacitor 桥（只挂了 XZFloatNative）：收成小球时把已经折好的通知载荷
           直接交给同一个 XzNotifier，与主界面 XZAndroid.notify 同一条通道。 */
        @JavascriptInterface public boolean canNotify() {
            try {
                android.app.NotificationManager nm = (android.app.NotificationManager)
                    ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm == null) return false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) return nm.areNotificationsEnabled();
                return true;
            } catch (Throwable e) { return true; }
        }
        @JavascriptInterface public boolean notify(final String json) {
            if (!canNotify()) return false;
            try {
                final Context c = (hostCtx != null ? hostCtx : ctx);
                postToFloat(() -> { try { XzNotifier.show(c, json); } catch (Throwable ignored) {} });
                return true;
            } catch (Throwable e) { return false; }
        }
        /* 浮窗页里的本机系统朗读（2026-12-31）：与主页面同一枚 XzTts，
           念完回传 xz:tts-done 到浮窗网页。 */
        @JavascriptInterface public boolean ttsAvailable() {
            try { return XzTts.available(ctx); } catch (Throwable e) { return false; }
        }
        @JavascriptInterface public boolean ttsSpeak(final String text, final float rate) {
            try {
                return XzTts.speak(ctx, text, rate, () -> postToFloat(() -> {
                    final WebView w = webView;
                    if (w != null) {
                        try { w.evaluateJavascript("try{document.dispatchEvent(new CustomEvent('xz:tts-done'))}catch(e){}", null); } catch (Throwable ignored) {}
                    }
                }));
            } catch (Throwable e) { return false; }
        }
        @JavascriptInterface public void ttsStop() {
            try { XzTts.stop(); } catch (Throwable ignored) {}
        }
    }

    /** 请键盘：只给浮窗页真正点进输入框时用（网页 focusin → XZFloatNative.showKb）。
        2026-12-04（华为畅享70X）：先把窗口借成可聚焦——`expand()` 出来的窗是
        FLAG_NOT_FOCUSABLE 建的，不再等下一次 apply() 才变；等那一下同步的旧口径
        就是「摊开后点输入框没键盘，换人重载网页后才恢复」。 */
    private void showKbSoft() {
        inputFocused = true;
        setKbFocus(true);
        requestKbSoft(0);
    }

    /** 输入法焦点开关（2026-12-04 华为畅享70X / 「I keep two rules」）：
        常态不可聚焦（不占别的应用的输入法），只在真正打字时临时可聚焦。
        标志没变就不调 updateViewLayout，免得每次消息同步都抖一下焦点。 */
    private void setKbFocus(boolean on) {
        if (lp == null || root == null || wm == null) return;
        int wantFlags = on
            ? WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
            : WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        int wantMode = on
            ? WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
            : WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
        if (lp.flags == wantFlags && lp.softInputMode == wantMode) return;
        lp.flags = wantFlags;
        lp.softInputMode = wantMode;
        try { wm.updateViewLayout(root, lp); } catch (Throwable ignored) {}
    }

    /** 请键盘＋补两拍（2026-12-04，iQOO Neo7 偶尔不弹）：个别 ROM 第一下 showSoftInput
        会被吞掉（窗口刚拿焦点/输入法还没切过来）；160ms、300ms 后若仍看不见键盘再补。
        只在输入框仍聚焦时补（用户点了别处/切走了就停）。 */
    private void requestKbSoft(final int attempt) {
        try {
            InputMethodManager imm = (InputMethodManager) ctx.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm == null) return;
            if (webView != null) {
                webView.requestFocus();
                imm.showSoftInput(webView, InputMethodManager.SHOW_IMPLICIT);
            } else if (input != null) {
                input.requestFocus();
                imm.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT);
            }
        } catch (Throwable ignored) {}
        if (attempt < 2 && root != null) {
            root.postDelayed(() -> {
                if (inputFocused && !kbVisibleSoft()) requestKbSoft(attempt + 1);
            }, 160 + attempt * 140);
        }
    }

    /** 浮层当前能不能看见键盘（可见区底边比屏幕底边高出一截）。 */
    private boolean kbVisibleSoft() {
        try {
            Rect r = new Rect();
            root.getWindowVisibleDisplayFrame(r);
            return (screenBounds().bottom - r.bottom) > dp(100);
        } catch (Throwable e) { return false; }
    }

    /** 收键盘并清焦点：点原生头行、网页失焦、窗口失去焦点、收起浮窗前都走这里。
        收完当场把窗口交回「不可聚焦」（2026-12-04 华为畅享70X）——只要还挂着
        可聚焦的浮层，别的应用点输入框就弹不出键盘。 */
    private void hideKbSoft() {
        inputFocused = false;
        kbShown = false;
        if (kbLifted && lp != null && root != null && wm != null) {
            kbLifted = false;
            lp.y = Math.max(minY, baseY);
            try { wm.updateViewLayout(root, lp); } catch (Throwable ignored) {}
        }
        if (root != null) root.removeCallbacks(kbRelease);
        try {
            InputMethodManager imm = (InputMethodManager) ctx.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm != null) {
                if (webView != null) {
                    imm.hideSoftInputFromWindow(webView.getWindowToken(), 0);
                    webView.clearFocus();
                } else if (input != null) {
                    imm.hideSoftInputFromWindow(input.getWindowToken(), 0);
                    input.clearFocus();
                }
            }
        } catch (Throwable ignored) {}
        setKbFocus(false);
        pushWebKb(0);
    }

    /** 把「键盘还盖着浮窗底部多少像素」推给浮窗页（CSS px）：viewport.js 的 nativeKb 用它收短 .app，
        与主页面 MainActivity 的键盘探针同一口径（2026-12-16）。窗口被整扇抬到键盘上方时传 0。 */
    private void pushWebKb(int coveredPx) {
        if (!webChat || webView == null) return;
        int css;
        try {
            int cov = Math.max(0, coveredPx);
            float d = ctx.getResources().getDisplayMetrics().density;
            if (d <= 0f) d = 1f;
            css = Math.round(cov / d);
        } catch (Throwable e) { return; }
        if (css == webKbCss) return;
        webKbCss = css;
        try {
            webView.evaluateJavascript("window.XZ&&XZ.viewport&&XZ.viewport.nativeKb&&XZ.viewport.nativeKb(" + css + ")", null);
        } catch (Throwable ignored) {}
    }

    /** 设置里改了等比缩小 / 同步尺寸后人不在浮窗上：让浮窗页当场重算一遍布局。 */
    private void evalWebFit() {
        if (!webChat || webView == null) return;
        try { webView.evaluateJavascript("window.XZ&&XZ.floatFit&&XZ.floatFit&&XZ.floatFit()", null); } catch (Throwable ignored) {}
    }

    /** 浮窗首帧/重挂时的重绘兜底（2026-12-20）：个别 ROM 新建的浮层 WebView 第一帧不重合成，
        整块停在纸面底色；onResume + invalidate + 网页侧 body 透明度挪一帧一起逼它重画一次。 */
    private void kickWebRepaint() {
        if (!webChat || webView == null) return;
        final WebView w = webView;
        try { w.onResume(); w.resumeTimers(); } catch (Throwable ignored) {}
        try { w.invalidate(); } catch (Throwable ignored) {}
        try { w.evaluateJavascript("try{if(window.XZ&&XZ.floatKick)XZ.floatKick()}catch(e){}", null); } catch (Throwable ignored) {}
        try {
            w.postDelayed(() -> {
                if (webView != w) return;
                try { w.invalidate(); } catch (Throwable ignored) {}
                try { w.evaluateJavascript("try{if(window.XZ&&XZ.floatKick)XZ.floatKick()}catch(e){}", null); } catch (Throwable ignored) {}
            }, 240);
        } catch (Throwable ignored) {}
    }

    /** 网页还没 ready 时垫在浮窗里的加载层（2026-12-20；2026-12-31 去掉旧消息预览）：
        以前这里把上一条消息或通知正文画成一枚气泡，切人/来电时会露出对不上号的旧话
        （用户：「和通知一样的讯息只剩一个『)』」「来电时却显示『给你寄了一封信』」）。
        现在只留一句「正在打开聊天…」，头栏浮在它上面。 */
    private View buildWebLoadMask() {
        LinearLayout m = new LinearLayout(ctx);
        m.setOrientation(LinearLayout.VERTICAL);
        m.setGravity(Gravity.CENTER);
        m.setPadding(dp(14), dp(56), dp(14), dp(16));
        m.setBackground(paper(night ? 0xFF262626 : 0xFFF8F9F8, dp(18)));
        m.setClickable(true);
        m.setContentDescription("正在打开聊天");
        TextView tip = new TextView(ctx);
        tip.setText("正在打开聊天…");
        tip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        tip.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        tip.setGravity(Gravity.CENTER);
        m.addView(tip);
        return m;
    }

    /** 网页挂不上/超时：当场换成原生简版聊天（可点「重试网页」再试）。 */
    private void fallbackNativeChat() {
        if (!"chat".equals(mode)) return;
        try {
            remove();
            forceNativeChat = true;
            build(lastSafeTop);
            paint();
            if (root != null) {
                root.setAlpha(alpha);
                if (root.getParent() == null) wm.addView(root, lp);
            }
        } catch (Throwable ignored) {}
    }

    private void buildChat() {
        /* 系统浮窗里的真聊天页（2026-12-02）：先试 WebView；不成就退回下面这套原生简版。 */
        if ("chat".equals(mode) && !forceNativeChat && buildChatWeb()) return;
        webChat = false;
        int paper = night ? 0xFF2A2A2A : 0xFFFFFFFF;
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;

        FrameLayout wrapper = new FrameLayout(ctx);
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(12), dp(4), dp(12), dp(8));
        webBox = null;   /* 原生回落路径：通话条直接在 box 流里排，不用调顶部内距 */
        callBar = buildCallBar();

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
        /* 回落简版的头行同样把通话状态摆在名字右边（与网页版胶囊同一口径）。 */
        callHeadText = new TextView(ctx);
        callHeadText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        callHeadText.setTextColor(ink2);
        callHeadText.setSingleLine(true);
        callHeadText.setEllipsize(TextUtils.TruncateAt.END);
        callHeadText.setGravity(Gravity.CENTER_VERTICAL);
        callHeadText.setPadding(dp(4), dp(2), dp(4), dp(2));
        callHeadText.setVisibility(View.GONE);
        callHeadText.setOnClickListener(v -> toggleCallActions());
        LinearLayout.LayoutParams chl = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        chl.gravity = Gravity.CENTER_VERTICAL;
        chl.leftMargin = dp(4);
        head.addView(callHeadText, chl);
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
        headBar = head;
        box.addView(head, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(callBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        /* 网页版没加载起来时的说明（2026-12-16）：别让人对着简版以为字卡/提问/商场全丢了。
           右下「+」里补一枚「重试网页」当场重建；「↗」仍可直接回主界面。 */
        TextView webTip = new TextView(ctx);
        webTip.setText("网页版没加载起来 · 点「+」→「重试网页」");
        webTip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        webTip.setTextColor(ink2);
        webTip.setSingleLine(true);
        webTip.setEllipsize(TextUtils.TruncateAt.END);
        webTip.setPadding(dp(4), 0, dp(4), dp(2));
        box.addView(webTip, new LinearLayout.LayoutParams(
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
        plusRow.addView(plusChip("重试网页", v -> {
            plusRow.setVisibility(View.GONE);
            retryWebChat();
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
        rlp.rightMargin = 0;
        input = new EditText(ctx);
        input.setHint("说点什么…");
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        input.setTextColor(ink);
        input.setHintTextColor(ink2);
        input.setBackground(paper(night ? 0xFF333333 : 0xFFF3F3F3, dp(10)));
        input.setPadding(dp(10), dp(8), dp(10), dp(8));
        /* 2026-12-02：简版输入框改成多行（最多四行）。
           原来 setSingleLine(true)：单行 EditText 会套 SingleLineTransformationMethod，
           粘贴带换行的长文字时换行被压成空格／整段挤成一条横滚——用户报的
           「输入栏无法粘贴有换行的长文字」在这一路也会看到。
           ⚠ 别退回 setSingleLine(true)。回车仍发：软件键盘那颗「发送」走
             IME_ACTION_SEND，硬件回车由下面 OnEditorAction 的 enter 分支吃掉。 */
        input.setSingleLine(false);
        input.setMaxLines(4);
        input.setHorizontallyScrolling(false);
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT
            | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);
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

        /* 右下角缩放角标与发送键重叠，已撤回；原生简版的头行右端保留缩放竖条。 */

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

    /** 原生回落里点「重试网页」：拆掉简版再试一次 WebView 聊天页（2026-12-16）。 */
    private void retryWebChat() {
        if (!"chat".equals(mode)) return;
        try {
            forceNativeChat = false;
            remove();
            forceNativeChat = false;
            build(lastSafeTop);
            paint();
            if (root != null) {
                root.setAlpha(alpha);
                if (root.getParent() == null) wm.addView(root, lp);
            }
        } catch (Throwable ignored) {}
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
            /* 打开选择列表先收输入法（2026-12-04）：在小窗里正打字时点「换」，
               键盘会一直压住列表下半截，得先收一次才看得全。 */
            hideKbSoft();
            paintPicker();
            pickOpen = true;
            pickBox.setVisibility(View.VISIBLE);
            /* 通话条压在列表上还挡点击（2026-12-15 小米 13）：开列表时先藏，收起再按通话态回来。 */
            if (callBar != null) callBar.setVisibility(View.GONE);
            if (callHeadText != null) callHeadText.setVisibility(View.GONE);
            if (plusRow != null) plusRow.setVisibility(View.GONE);
            if (stickerBar != null) stickerBar.setVisibility(View.GONE);
            try { root.setContentDescription("换一位：选择要看的会话"); } catch (Exception ignored) {}
        } else {
            pickOpen = false;
            pickBox.setVisibility(View.GONE);
            paintCallBar();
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

    /** 网页版小窗的胶囊顶栏也跟着窗口等比缩（2026-12-23）：与网页 --fl-z 同一条尺
        （min(宽/320, 高/300)，夹 0.75~1），胶囊、头像、名字、通话状态、未读角标、
        收起/更多两枚按钮一起缩，框小时不再出现「网页缩了、头还是原大」的错位。 */
    private void fitWebHead(float wd, float hd) {
        if (webTop == null || headBar == null) return;
        float z = Math.min(1f, Math.min(wd / 320f, hd / 300f));
        z = Math.max(0.75f, Math.min(1f, z));
        z = Math.round(z * 1000) / 1000f;
        if (Math.abs(z - webHeadZ) < 0.002f) return;
        webHeadZ = z;
        boolean compact = hd <= 380f;
        float baseHead = compact ? 34f : 40f;
        float baseAv = compact ? 22f : 26f;
        float baseName = compact ? 13.5f : 14.5f;
        float baseCall = compact ? 10.5f : 11.5f;
        float baseBtn = compact ? 28f : 32f;
        float baseMinT = compact ? 13.5f : 15f;
        float baseMoreT = compact ? 15f : 17f;
        float baseAvT = compact ? 11f : 12f;
        if (webBox != null) webBox.setPadding(0, dp(Math.round((compact ? 44f : 52f) * z)), 0, dp(4));
        webTop.setPadding(dp(Math.round((compact ? 6f : 8f) * z)), dp(Math.round((compact ? 4f : 6f) * z)),
            dp(Math.round((compact ? 6f : 8f) * z)), 0);
        headBar.setMinimumHeight(dp(Math.round(baseHead * z)));
        headBar.setPadding(dp(Math.round((compact ? 5f : 6f) * z)), 0,
            dp(Math.round((compact ? 3f : 4f) * z)), 0);
        int av = dp(Math.round(baseAv * z));
        if (avatarImg != null) {
            ViewGroup.LayoutParams p = avatarImg.getLayoutParams();
            p.width = av; p.height = av;
            if (p instanceof LinearLayout.LayoutParams) ((LinearLayout.LayoutParams) p).rightMargin = dp(Math.round(8 * z));
            avatarImg.setLayoutParams(p);
        }
        if (avatarText != null) {
            ViewGroup.LayoutParams p = avatarText.getLayoutParams();
            p.width = av; p.height = av;
            avatarText.setLayoutParams(p);
            avatarText.setTextSize(TypedValue.COMPLEX_UNIT_SP, baseAvT * z);
        }
        if (nameText != null) nameText.setTextSize(TypedValue.COMPLEX_UNIT_SP, baseName * z);
        if (callHeadText != null) {
            callHeadText.setTextSize(TypedValue.COMPLEX_UNIT_SP, baseCall * z);
            callHeadText.setPadding(dp(Math.round(4 * z)), dp(Math.round(2 * z)),
                dp(Math.round(4 * z)), dp(Math.round(2 * z)));
        }
        if (chatBadge != null) {
            chatBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f * z);
            chatBadge.setPadding(dp(Math.round(5 * z)), dp(Math.round(1 * z)),
                dp(Math.round(5 * z)), dp(Math.round(1 * z)));
            chatBadge.setMinimumWidth(dp(Math.round(16 * z)));
            chatBadge.setMinimumHeight(dp(Math.round(16 * z)));
            ViewGroup.LayoutParams bl = chatBadge.getLayoutParams();
            if (bl instanceof LinearLayout.LayoutParams) {
                LinearLayout.LayoutParams ll = (LinearLayout.LayoutParams) bl;
                ll.leftMargin = dp(Math.round(6 * z));
                ll.rightMargin = dp(Math.round(2 * z));
                chatBadge.setLayoutParams(ll);
            }
        }
        int btn = dp(Math.round(baseBtn * z));
        if (minText != null) {
            ViewGroup.LayoutParams p = minText.getLayoutParams();
            p.width = btn; p.height = btn;
            minText.setLayoutParams(p);
            minText.setTextSize(TypedValue.COMPLEX_UNIT_SP, baseMinT * z);
            minText.setPadding(dp(Math.round(8 * z)), 0, dp(Math.round(8 * z)), 0);
        }
        if (moreText != null) {
            ViewGroup.LayoutParams p = moreText.getLayoutParams();
            p.width = btn; p.height = btn;
            moreText.setLayoutParams(p);
            moreText.setTextSize(TypedValue.COMPLEX_UNIT_SP, baseMoreT * z);
            moreText.setPadding(dp(Math.round(6 * z)), 0, dp(Math.round(6 * z)), 0);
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
                    if (moved && !posLocked()) {
                        lp.x = startX + dx;
                        lp.y = startY + dy;
                        clampPos();
                        if (!kbLifted && !inputFocused) baseY = lp.y;
                        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    dragging = false;
                    if (moved) { if (!posLocked()) { savePos(); baseY = lp.y; } }
                    else if (e.getActionMasked() == MotionEvent.ACTION_UP) {
                        /* 点原生头行＝离开输入：先把键盘收掉（2026-12-04）。 */
                        hideKbSoft();
                        if (hit(closeText, e)) {
                            /* 通话中也能直接关掉小窗（2026-12-20）：关闭的只是这枚悬浮窗，
                               通话仍在 App 里继续，回主界面还能挂断/接回，不再逼人先挂断。 */
                            remove();
                        }
                        else if (hit(swapText, e)) togglePicker(true);
                        else if (hit(minText, e)) {
                            /* 2026-12-07：通话中也能收了——小球自己会挂计时，
                               点球才摊出接听/拒绝/展开/挂断，不再借「通话中不能收」挡人。 */
                            collapse();
                        }
                        else if (hit(replyText, e)) openReply();
                        /* 三种陪伴样子（2026-12-05）：点窗＝进聊天；它不挂小输入卡——
                           陪伴窗的作用是「在旁边」，要说话就回主界面。 */
                        else if ("watch".equals(mode) || "breathe".equals(mode) || "night".equals(mode)) openMainChat();
                        else if ("chat".equals(mode)) {
                            /* 头像/名字轻点＝回整页聊天（长按照头像仍是换一位）；
                               点胶囊其余空白才落到输入框。 */
                            if (hit(openText, e) || hit(nameText, e)
                                || hit(avatarImg, e) || hit(avatarText, e)) openMainChat();
                            else focusInput();
                        }                        else openReply();
                    }
                    return true;
                default:
                    return false;
            }
        });
    }

    /** 通话条状态文字上的拖动（仍能挪窗）；轻点＝开合那两枚按钮（2026-12-08）。 */
    private void bindCallDrag(final View handle) {
        handle.setOnTouchListener((v, e) -> {
            if (lp == null) return false;
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX(); downY = e.getRawY();
                    startX = lp.x; startY = lp.y;
                    dragging = true; moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (!dragging) return false;
                    int dx = (int) (e.getRawX() - downX);
                    int dy = (int) (e.getRawY() - downY);
                    if (Math.abs(dx) > dp(6) || Math.abs(dy) > dp(6)) moved = true;
                    if (moved && !posLocked()) {
                        lp.x = startX + dx;
                        lp.y = startY + dy;
                        clampPos();
                        if (!kbLifted && !inputFocused) baseY = lp.y;
                        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    dragging = false;
                    if (moved) { if (!posLocked()) { savePos(); baseY = lp.y; } }
                    else if (e.getActionMasked() == MotionEvent.ACTION_UP) toggleCallActions();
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
                    {
                        int ww = lp.width > 0 ? lp.width : (root != null && root.getWidth() > 0 ? root.getWidth() : 0);
                        int hh = lp.height > 0 ? lp.height : (root != null && root.getHeight() > 0 ? root.getHeight() : defaultHeight());
                        if (ww > 0 && hh > 0) saveCustomNative(ww, hh);
                    }
                    return true;
                default:
                    return false;
            }
        });
    }

    /** 原生侧用户拖/菜单改尺寸：写 prefs + 修订时刻，并立刻回写网页 localStorage（2027-01-01）。 */
    private void saveCustomNative(int wPx, int hPx) {
        long rev = System.currentTimeMillis();
        try {
            prefs().edit().putString(KEY_CUSTOM + mode, wPx + "," + hPx)
                .putLong(KEY_CUSTOM_REV + mode, rev).apply();
        } catch (Exception ignored) {}
        try {
            float d = ctx.getResources().getDisplayMetrics().density;
            int wd = Math.round(wPx / d), hd = Math.round(hPx / d);
            String js = "try{if(window.XZ&&XZ.apkFloatAdoptSize)XZ.apkFloatAdoptSize("
                + JSONObject.quote(mode) + "," + wd + "," + hd + "," + rev + ")}catch(e){}";
            XzBridge.eval(js);
            final WebView wv = webView;
            if (wv != null) {
                wv.post(() -> { try { wv.evaluateJavascript(js, null); } catch (Throwable ignored) {} });
            }
        } catch (Throwable ignored) {}
    }

    /** 「⋯」里的放大/缩小窗口（2027-01-01）：一次扩/缩 32×48dp，落成自由尺寸。 */
    private void stepWindowSize(int dw, int dh) {
        if (lp == null || root == null) return;
        int w = clampWidth(lp.width + dw);
        int h = clampHeight(lp.height + dh);
        if (w == lp.width && h == lp.height) return;
        lp.width = w;
        lp.height = h;
        clampPos();
        fitContent();
        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
        saveCustomNative(lp.width, lp.height);
    }

    private boolean posLocked() {
        try { return prefs().getBoolean(KEY_POSLOCK + mode, false); } catch (Exception ignored) { return false; }
    }

    private void togglePosLock() {
        try {
            boolean next = !posLocked();
            prefs().edit().putBoolean(KEY_POSLOCK + mode, next).apply();
            Toast.makeText(ctx, next ? "小窗位置已锁定" : "小窗位置已解锁", Toast.LENGTH_SHORT).show();
        } catch (Exception ignored) {}
    }

    /** 贴边停靠：按窗口左右中线就近吸附到屏幕左/右缘。 */
    private void dockNearestEdge() {
        if (lp == null || root == null) return;
        Rect b = screenBounds();
        int w = lp.width > 0 ? lp.width : (root.getWidth() > 0 ? root.getWidth() : 0);
        if (w <= 0) return;
        int maxX = Math.max(0, b.width() - w);
        lp.x = (lp.x + w / 2 < b.width() / 2) ? 0 : maxX;
        clampPos();
        savePos();
        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
        try { Toast.makeText(ctx, "已贴边停靠", Toast.LENGTH_SHORT).show(); } catch (Throwable ignored) {}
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
            if (webChat) fitWebHead(wd, hd);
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
        /* 陪伴样子的两行（2026-12-05）：标题跟着窗口宽走，副行小半档；
           跟小卡同一把尺，只是多一行。 */
        if (compTitle != null) compTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(12f, Math.min(19f, wd * .046f)));
        if (compMeta != null) compMeta.setTextSize(TypedValue.COMPLEX_UNIT_SP, Math.max(10.5f, Math.min(15f, wd * .039f)));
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

    /* 键盘收掉后的交还（2026-12-04 华为畅享70X）：返回键收键盘不会让网页输入框
       失焦，焦点/输入法连接还挂在这枚窗上。等半秒确认键盘没再弹回来，就主动
       hideKbSoft——把窗口交回不可聚焦。用户再点输入框（pointerdown → showKb）
       随时借回来，不会少一次可打字的入口。 */
    private final Runnable kbRelease = () -> {
        if (root != null && inputFocused && !kbVisibleSoft()) hideKbSoft();
    };

    private final ViewTreeObserver.OnGlobalLayoutListener kbListener = () -> {
        if (lp == null || root == null) return;
        if (!webChat && input == null) return;
        try {
            Rect visible = new Rect();
            root.getWindowVisibleDisplayFrame(visible);
            int keyboard = Math.max(0, screenBounds().bottom - visible.bottom);
            boolean up = keyboard > dp(100);
            if (up) {
                kbShown = true;
                if (!kbLifted) { baseY = lp.y; kbLifted = true; }
                int y = Math.max(minY, baseY - keyboard);
                if (y != lp.y) {
                    lp.y = y;
                    try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                }
            } else if (kbLifted) {
                /* 只有键盘真抬过窗才还原 y；平时别拿旧 baseY 覆写（拖动后的上下乱跳就是它）。 */
                kbLifted = false;
                int y = Math.max(minY, baseY);
                if (y != lp.y) {
                    lp.y = y;
                    try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                }
            }
            if (!up && inputFocused && kbShown) {
                root.removeCallbacks(kbRelease);
                root.postDelayed(kbRelease, 500);
            }
            /* 浮窗页（WebView）的键盘高度上报（2026-12-16）：窗被整扇抬到键盘上方时
               covered=0；窗太高实在放不下（贴顶后底部仍被键盘压住）时把那一截推给网页，
               由 viewport.js 按 nativeKb 收短 .app，面板/半屏写/输入行才不被键盘挡住。 */
            if (webChat) {
                int rh = root.getHeight() > 0 ? root.getHeight()
                    : (lp.height > 0 ? lp.height : defaultHeight());
                int covered = up ? Math.max(0, lp.y + rh - visible.bottom) : 0;
                pushWebKb(covered);
            }
        } catch (Exception ignored) {}
    };

    private void focusInput() {
        if (input == null || lp == null || kbAttached) return;
        kbAttached = true;
        baseY = lp.y;
        kbLifted = false;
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
            if (kbLifted) { lp.y = Math.max(minY, baseY); kbLifted = false; }
            clampPos();
            wm.updateViewLayout(root, lp);
        } catch (Exception ignored) {}
    }

    private int defaultHeight() {
        if ("chat".equals(mode)) return dp("small".equals(size) ? 340 : "large".equals(size) ? 620 : 460);
        if (cardLike(mode)) return dp("card".equals(mode) ? 60 : 84);
        return captionHeight();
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
        /* 2027-01-01：聊天窗最小 320dp（整页按 320 排，320 起 zoom=1 不再缩字；旧 240 会缩成 .75），
           与 js/app.js floatSizeClamp 同步；其它模式不动。 */
        int min = cardLike(mode) ? dp(220) : "chat".equals(mode)
            ? Math.min(dp(320), Math.max(dp(240), screenBounds().width() - dp(12))) : dp(160);
        int max = Math.max(min, screenBounds().width() - dp(12));
        return Math.max(min, Math.min(max, w));
    }

    private int clampHeight(int h) {
        if (h == ViewGroup.LayoutParams.WRAP_CONTENT && cardLike(mode)) return h;
        /* 同上：聊天窗最小高 440（旧 280 只剩半截列表）。 */
        int min = dp(cardLike(mode) ? 52 : "chat".equals(mode) ? 440 : 30);
        int max = Math.max(min, screenBounds().height() - dp(24));
        return Math.max(min, Math.min(max, h));
    }

    private void clampPos() {
        if (lp == null || root == null) return;
        Rect b = screenBounds();
        /* 2027-01-01：缩放时 lp 已先改成新尺寸，root 还是旧宽高；先信 lp，
           否则靠右/靠下放大那一拍会按旧尺寸放行，窗口越出屏幕。 */
        int w = lp.width > 0 ? lp.width : (root.getWidth() > 0 ? root.getWidth() : 0);
        int h = lp.height > 0 ? lp.height : (root.getHeight() > 0 ? root.getHeight() : defaultHeight());
        if (w <= 0) w = root.getWidth();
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
        /* 小球角标跟着文字撑宽（15 / 99+ 不再被 18dp 定宽裁掉半个数字）。 */
        ballBadge.setIncludeFontPadding(false);
        ballBadge.setSingleLine(true);
        ballBadge.setPadding(dp(5), dp(1), dp(5), dp(1));
        ballBadge.setMinWidth(dp(18));
        ballBadge.setMinHeight(dp(18));
        ballBadge.setVisibility(View.GONE);
        FrameLayout.LayoutParams blp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
        blp.topMargin = dp(1);
        blp.rightMargin = dp(1);
        b.addView(ballBadge, blp);
        /* 通话计时小片：贴在小球下沿（2026-12-07）。来电写「来电」、呼叫中写「呼叫中」，
           接通后每秒走 mm:ss；整片压头像底部，不把球撑大。 */
        ballCallChip = new TextView(ctx);
        ballCallChip.setGravity(Gravity.CENTER);
        ballCallChip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9);
        ballCallChip.setTextColor(Color.WHITE);
        ballCallChip.setBackground(pill(0xCC1F1F1F));
        ballCallChip.setPadding(dp(5), 0, dp(5), 0);
        ballCallChip.setVisibility(View.GONE);
        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, dp(15), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        clp.bottomMargin = dp(2);
        b.addView(ballCallChip, clp);
        /* 点球摊开的那张小卡：头像 + 名字 + 状态/计时 + 两枚动作。
           无通话时不建（不占布局），有通话且点开才显示。 */
        ballCallCard = new LinearLayout(ctx);
        ballCallCard.setOrientation(LinearLayout.HORIZONTAL);
        ballCallCard.setGravity(Gravity.CENTER_VERTICAL);
        ballCallCard.setPadding(dp(7), 0, dp(6), 0);
        ballCallCard.setVisibility(View.GONE);
        FrameLayout ava = new FrameLayout(ctx);
        ballCardAvaTxt = new TextView(ctx);
        ballCardAvaTxt.setGravity(Gravity.CENTER);
        ballCardAvaTxt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        ballCardAvaTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        ava.addView(ballCardAvaTxt, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        ballCardAvaImg = new ImageView(ctx);
        ballCardAvaImg.setScaleType(ImageView.ScaleType.CENTER_CROP);
        ballCardAvaImg.setClipToOutline(true);
        ballCardAvaImg.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        ballCardAvaImg.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        ballCardAvaImg.setVisibility(View.GONE);
        ava.addView(ballCardAvaImg, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout.LayoutParams alp = new LinearLayout.LayoutParams(dp(28), dp(28));
        alp.rightMargin = dp(7);
        ballCallCard.addView(ava, alp);
        LinearLayout mid = new LinearLayout(ctx);
        mid.setOrientation(LinearLayout.VERTICAL);
        ballCallName = new TextView(ctx);
        ballCallName.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        ballCallName.setSingleLine(true);
        ballCallName.setEllipsize(TextUtils.TruncateAt.END);
        ballCallTime = new TextView(ctx);
        ballCallTime.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        ballCallTime.setSingleLine(true);
        mid.addView(ballCallName);
        mid.addView(ballCallTime);
        ballCallCard.addView(mid, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        ballCallPri = ballCallBtn(ballCallCard, false);
        ballCallSec = ballCallBtn(ballCallCard, true);
        /* 两枚动作自己也能点（读屏能落到它们上）；父层那套 hit() 仍留着兜底——
           子 View 可点时事件在它那儿就收了，不会与父层重复结算。 */
        ballCallPri.setOnClickListener(v -> {
            if (!ballCallOpen) return;
            if ("incoming".equals(callState)) sendCallBar("answer");
            else openChatFromBall();
        });
        ballCallSec.setOnClickListener(v -> {
            if (!ballCallOpen) return;
            sendCallBar("incoming".equals(callState) ? "reject" : "hangup");
        });
        b.addView(ballCallCard, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        int size = dp(56);
        int x = sx, y = sy;
        /* 从聊天窗收起时按聊天窗的位置落球；只有没有来处（初次挂球）才读上次的 pos_ball，
           避免球总跳回很久以前那一格（2026-12-15：收起后悬浮球不在原来位置）。 */
        if (sx == 0 && sy == 0) {
            try {
                String ps = prefs().getString("pos_ball", "");
                if (ps != null && ps.contains(",")) {
                    String[] q = ps.split(",");
                    x = Integer.parseInt(q[0]);
                    y = Integer.parseInt(q[1]);
                }
            } catch (Exception ignored) {}
        }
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
                        /* 小卡摊着时拖走：收回小球就落在这里，别弹回摊开前那一格。 */
                        if (ballCallOpen) ballXBeforeOpen = lp.x;
                        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    ballDragging = false;
                    if (ballMoved) saveBallPos();
                    else if (e.getActionMasked() == MotionEvent.ACTION_UP) {
                        boolean call = callState != null && !callState.isEmpty();
                        if (ballCallOpen) {
                            /* 小卡摊着：两枚动作归它们，点空白收回小球。 */
                            if (hit(ballCallPri, e)) {
                                if ("incoming".equals(callState)) sendCallBar("answer");
                                else openChatFromBall();
                            } else if (hit(ballCallSec, e)) {
                                sendCallBar("incoming".equals(callState) ? "reject" : "hangup");
                            } else {
                                closeBallCallCard();
                            }
                        } else if (call) {
                            openBallCallCard();
                        } else {
                            expand();
                        }
                    }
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

    /** 小球来新消息时弹一下（2026-12-05）：球只有角标、读不到内容，这一下把眼睛带过去；
        系统通知照旧由 notify.js 弹。⚠ 不改 lp 宽高，只动 scale，球的位置与吸附都不动。 */
    private void pulseBall() {
        if (root == null) return;
        try {
            root.animate().scaleX(1.14f).scaleY(1.14f).setDuration(150)
                .withEndAction(() -> {
                    if (root != null) root.animate().scaleX(1f).scaleY(1f).setDuration(220).start();
                }).start();
        } catch (Throwable ignored) {}
    }

    private void paintBall() {
        if (root == null) return;
        if (avatarData != null && !avatarData.isEmpty()) applyAvatar(avatarData);
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        boolean call = callState != null && !callState.isEmpty();
        /* 通话结束（或重载后没有通话）时，把摊开的小卡收回小球宽度。 */
        if (!call && ballCallOpen) resetBallCallWidth();
        boolean open = call && ballCallOpen;
        if (open) {
            GradientDrawable d = paper(night ? 0xFF2D2D2D : 0xFFFFFFFF, dp(16));
            d.setStroke(dp(1), night ? 0x24FFFFFF : 0x12000000);
            root.setBackground(d);
        } else {
            root.setBackground(ballBg());
        }
        /* ⚠ 首字那块「字球」在 buildBall 里比头像后 add，画在它上面（背景还是不透明的圆），
           只要有头像就必须藏起来——2026-12-08 改成只看 open，结果真头像被字球整个盖住，
           球里只剩一个首字（用户：「圆球不显示联系人的头像了」）。 */
        boolean hasAva = avatarBmp != null;
        if (ballTxt != null) {
            ballTxt.setText(currentName.isEmpty() ? "T" : currentName.substring(0, 1));
            ballTxt.setTextColor(ink);
            ballTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
            ballTxt.setVisibility(open || hasAva ? View.GONE : View.VISIBLE);
        }
        if (ballImg != null && ballTxt != null) {
            if (hasAva) {
                ballImg.setImageBitmap(avatarBmp);
                ballImg.setVisibility(open ? View.GONE : View.VISIBLE);
            } else {
                ballImg.setVisibility(View.GONE);
            }
        }
        if (ballBadge != null) {
            boolean show = !open && unread > 0;
            ballBadge.setVisibility(show ? View.VISIBLE : View.GONE);
            ballBadge.setText(unread > 99 ? "99+" : String.valueOf(unread));
        }
        if (ballCallChip != null) {
            boolean show = call && !open;
            ballCallChip.setVisibility(show ? View.VISIBLE : View.GONE);
            if (show) {
                ballCallChip.setText(ballCallShort());
                ballCallChip.setBackground(pill(night ? 0xCCEDEDED : 0xCC1F1F1F));
                ballCallChip.setTextColor(night ? 0xFF1F1F1F : Color.WHITE);
            }
        }
        if (ballCallCard != null) ballCallCard.setVisibility(open ? View.VISIBLE : View.GONE);
        if (open) paintBallCallCard();
        if (call && "connected".equals(callState)) startBallTicker();
        else stopBallTicker();
        root.setAlpha(alpha);
        if (open) {
            root.setContentDescription("通话小卡，可接听、拒绝、展开或挂断");
        } else if (call) {
            root.setContentDescription("聊天小窗已收起，" + ballCallShort() + "，点按显通话按钮");
        } else {
            root.setContentDescription("聊天小窗已收起" + (unread > 0 ? "，有 " + unread + " 条未读" : "") + "，点按展开");
        }
    }

    /** 球里那一小片字：来电／呼叫中／mm:ss。 */
    private String ballCallShort() {
        if ("incoming".equals(callState)) return lbIncoming;
        if ("calling".equals(callState)) return lbCalling;
        return callClock();
    }

    private String callClock() {
        long ms = callStartAt > 0 ? System.currentTimeMillis() - callStartAt : 0;
        long s = Math.max(0, ms / 1000);
        return (s / 60) + ":" + String.format(Locale.ROOT, "%02d", s % 60);
    }

    private void paintBallCallCard() {
        if (ballCallName != null) {
            ballCallName.setText(currentName);
            ballCallName.setTextColor(night ? 0xFFEDEDED : 0xFF202020);
        }
        if (ballCallTime != null) {
            String t;
            if ("incoming".equals(callState)) t = callVideo ? lbVideo + lbIncoming : lbIncoming;
            else if ("calling".equals(callState)) t = lbCalling;
            else t = (callVideo ? lbVideo : lbVoice) + " · " + callClock();
            ballCallTime.setText(t);
            ballCallTime.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        }
        if (ballCardAvaTxt != null) {
            ballCardAvaTxt.setText(currentName.isEmpty() ? "T" : currentName.substring(0, 1));
            ballCardAvaTxt.setTextColor(night ? 0xFFEDEDED : 0xFF202020);
            ballCardAvaTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        }
        if (ballCardAvaImg != null && ballCardAvaTxt != null) {
            if (avatarBmp != null) {
                ballCardAvaImg.setImageBitmap(avatarBmp);
                ballCardAvaImg.setVisibility(View.VISIBLE);
                ballCardAvaTxt.setVisibility(View.GONE);
            } else {
                ballCardAvaImg.setVisibility(View.GONE);
                ballCardAvaTxt.setVisibility(View.VISIBLE);
            }
        }
        boolean incoming = "incoming".equals(callState);
        if (ballCallPri != null) {
            ballCallPri.setText(incoming ? lbAnswer : lbExpand);
            paintCallBtn(ballCallPri, false);
        }
        if (ballCallSec != null) {
            ballCallSec.setText(incoming ? lbReject : lbHangup);
            paintCallBtn(ballCallSec, true);
        }
    }

    /** 点球摊开：宽度从 56 长到 216（带两枚动作），贴着原位置长——
        靠右缘时改成向左长，收回去再回到原来那一格。 */
    private void openBallCallCard() {
        if (lp == null || wm == null || root == null || ballCallOpen) return;
        ballCallOpen = true;
        ballXBeforeOpen = lp.x;
        int newW = dp(216);
        int sw = screenBounds().width();
        if (lp.x + newW > sw) lp.x = Math.max(0, sw - newW);
        lp.width = newW;
        lp.height = dp(56);
        paintBall();
        try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
    }

    /* 通话中（非来电那一档）点小球主按钮：回到聊天小窗，而不是 App 里的整页通话。
       ⚠ 别改回 sendCallBar("expand")：它走 XzFloatView.sendAction → 拉 MainActivity 到前台，
       onResume 把两套浮窗一起收掉，用户点完看到的是整页通话、聊天小窗再也回不来
       （2026-12-08 用户：「apk 打着电话的悬浮小框，无法进入聊天小窗」）。
       先收回摊开的小卡：lp.width 还停在 216、lp.x 也是向左长出去那一格，
       直接把聊天树放回去会落成一条窄窗。 */
    private void openChatFromBall() {
        closeBallCallCard();
        expand();
    }

    private void closeBallCallCard() {
        if (!ballCallOpen) return;
        resetBallCallWidth();
        paintBall();
    }

    /** 只把窗口宽度收回球、不重画内容（paintBall 在通话结束时也会走这一步）。 */
    private void resetBallCallWidth() {
        ballCallOpen = false;
        if (lp != null) {
            lp.width = dp(56);
            if (ballXBeforeOpen >= 0) lp.x = ballXBeforeOpen;
            clampBallPos();
            try { wm.updateViewLayout(root, lp); } catch (Exception ignored) {}
        }
        ballXBeforeOpen = -1;
    }

    private void startBallTicker() {
        if (ballTicker != null || root == null) return;
        ballTicker = new Runnable() {
            @Override public void run() {
                if (root == null || !"connected".equals(callState)) return;
                if (ballCallChip != null && ballCallChip.getVisibility() == View.VISIBLE) {
                    ballCallChip.setText(callClock());
                }
                if (ballCallTime != null && ballCallOpen) {
                    ballCallTime.setText((callVideo ? lbVideo : lbVoice) + " · " + callClock());
                }
                if (root != null) root.postDelayed(this, 1000);
            }
        };
        root.post(ballTicker);
    }

    private void stopBallTicker() {
        if (ballTicker != null && root != null) {
            try { root.removeCallbacks(ballTicker); } catch (Exception ignored) {}
        }
        ballTicker = null;
    }

    private void collapse() {
        if (collapsed || lp == null) return;
        savePos();
        /* 球落在聊天窗的水平中线上（而不是那份旧的 pos_ball）：收起后球就在你刚看的窗这一格。 */
        int bw = dp(56);
        int cw = root != null && root.getWidth() > 0 ? root.getWidth() : Math.max(lp.width, dp(280));
        int sx = lp.x + Math.max(0, (cw - bw) / 2);
        int sy = lp.y;
        /* 网页聊天树只摘窗、不销毁（2026-12-08）：摊开时放回同一棵树，不重新 loadUrl。
           原生那几档（字幕/小卡/陪伴）重建很便宜，仍走 remove()。
           ⚠ collapsed 要在 remove() 之后才置 true（remove() 现在会把它复位）——
           否则非网页档收球会被自己清成 false，点球摊不开。 */
        if (!keepChatTree()) remove();
        buildBall(sx, sy);
        if (root == null) return;
        collapsed = true;
        saveBallPos();
        paintBall();
        /* 收球这一拍把未读数记成基线：只有之后真的变多才弹一下（2026-12-05）。 */
        lastBallUnread = unread;
        try { if (root.getParent() == null) wm.addView(root, lp); } catch (Exception e) { remove(); }
        notifyCollapsed(true);
    }

    /** 收球时把真聊天页留活：从窗口摘下来，等摊开再放回去。
       返回 false 表示没留下（原生档、没建起来、或树已经坏了）——调用方照旧 remove()。 */
    private boolean keepChatTree() {
        if (!webChat || webView == null || root == null || lp == null) return false;
        /* 键盘与焦点得还回去：树还在内存里，但屏幕上没有它，不能继续占着输入法。
           菜单挂在树上、语音跟着窗走——收球这一拍都收掉（原来 remove() 顺手做了这些）。 */
        hideKbSoft();
        hideMenu();
        stopVoice();
        keptRoot = root;
        keptLp = new WindowManager.LayoutParams();
        keptLp.copyFrom(lp);
        keptMode = mode == null ? "" : mode;
        keptSize = size == null ? "" : size;
        try { if (root.getParent() != null) wm.removeView(root); } catch (Exception ignored) {}
        root = null;
        dragHandle = null;
        return true;
    }

    /** 摊开时取回上一次留着的树；模式/尺寸变了（或 WebView 已经不在了）就丢掉重建。
       成功时把窗口参数（lp）换回聊天窗那一份，并把树交给调用方（此时 root 还是小球）。 */
    private View takeKeptChatTree() {
        View k = keptRoot;
        if (k == null) return null;
        WindowManager.LayoutParams klp = keptLp;
        String km = keptMode, ks = keptSize;
        keptRoot = null; keptLp = null; keptMode = ""; keptSize = "";
        if (webView == null || klp == null
            || !km.equals(mode == null ? "" : mode) || !ks.equals(size == null ? "" : size)) {
            disposeKeptTree(k, klp);
            return null;
        }
        lp = klp;
        return k;
    }

    /** 丢掉没再用的那棵树（含 WebView）：真关闭、或收球期间改过模式/尺寸时走这里。 */
    private void disposeKeptTree(View k, WindowManager.LayoutParams klp) {
        if (k != null) {
            try { if (k.getParent() != null && wm != null) wm.removeView(k); } catch (Exception ignored) {}
        }
        if (webView != null) {
            final WebView w = webView;
            try {
                w.evaluateJavascript(
                    "try{if(window.XZ&&XZ.savePending&&XZ.savePending())XZ.flush()}catch(e){}", null);
            } catch (Throwable ignored) {}
            try { w.stopLoading(); } catch (Throwable ignored) {}
            try { w.postDelayed(w::destroy, 120); } catch (Throwable ignored) {}
            webView = null;
        }
        webChat = false;
        webLoadSeq++;
        webReady = false;
        webLoadMask = null;
        keptRoot = null;
        keptLp = null;
        keptMode = "";
        keptSize = "";
    }

    /** 摊开时把小球那颗树摘掉（字段清空，与 remove() 里球那一段同一副口径）。 */
    private void dropBallOnly() {
        stopBallTicker();
        hideMenu();
        if (root != null) {
            try { if (root.getParent() != null && wm != null) wm.removeView(root); } catch (Exception ignored) {}
        }
        root = null;
        dragHandle = null;
        ballRoot = null;
        ballImg = null;
        ballTxt = null;
        ballBadge = null;
        ballCallCard = null;
        ballCallChip = null;
        ballCallName = null;
        ballCallTime = null;
        ballCallPri = null;
        ballCallSec = null;
        ballCardAvaTxt = null;
        ballCardAvaImg = null;
        ballCallOpen = false;
        ballXBeforeOpen = -1;
        menuBox = null;
        menuScrim = null;
    }

    private void expand() {
        if (!collapsed) return;
        saveBallPos();
        collapsed = false;
        /* 上一次收球留下的那棵树：放回去就完了——不 reload、不白屏（2026-12-08）。 */
        View kept = takeKeptChatTree();
        if (kept != null) {
            dropBallOnly();
            root = kept;
            /* 树从窗口摘走再放回：头行的拖动听挂在 View 上还在，但 dragHandle 字段被清空过，
               重新绑一次确保收球展开后还能拖窗（2026-12-15 Moto G100）。 */
            if (headBar != null) {
                dragHandle = headBar;
                bindDrag(headBar);
            }
            paint();
            /* 新增的消息在网页那半边自己滚；原生这一份仍按旧口径落在最新一句。 */
            scrollToBottom();
            root.setAlpha(alpha);
            if (lp != null) {
                baseY = lp.y;
                /* 树离开过窗口，ViewTreeObserver 可能已经换了一个：重新挂键盘监听。 */
                kbAttached = true;
                try { root.getViewTreeObserver().addOnGlobalLayoutListener(kbListener); } catch (Exception ignored) {}
            }
            try { if (root.getParent() == null) wm.addView(root, lp); } catch (Exception e) { remove(); }
            kickWebRepaint();
            notifyCollapsed(false);
            return;
        }
        remove();
        build(lastSafeTop);
        if (root == null) return;
        paint();
        /* 展开即落在最新一句（2026-12-01）：ScrollView 是新建的，不滚就停在顶上，
           用户看到的是最近 30 条里最旧的；而且下一拍 captureScroll 会把「在顶上」
           当成用户自己的锚点，新消息也不滚。展开这一拍必须主动到底。 */
        scrollToBottom();
        root.setAlpha(alpha);
        /* 从球摊回来的这一拍就把键盘避让挂上（2026-12-04 华为畅享70X）：
           旧口径要等下一次 apply() 才挂，摊开立刻点输入框时键盘起来了、
           窗却不上移，输入行被键盘盖住。baseY 这里记的是落位。 */
        if (webChat && lp != null) {
            baseY = lp.y;
            if (!kbAttached) {
                kbAttached = true;
                try { root.getViewTreeObserver().addOnGlobalLayoutListener(kbListener); } catch (Exception ignored) {}
            }
        }
        try { if (root.getParent() == null) wm.addView(root, lp); } catch (Exception e) { remove(); }
        notifyCollapsed(false);
    }

    /** 收/展状态回报给主页面（2026-12-04 二轮）：小球只有角标，系统通知不该让路。 */
    private static void notifyCollapsed(boolean on) {
        try {
            MainActivity.evalFloatJs("try{if(window.XZ&&XZ.apkFloatCollapsed)XZ.apkFloatCollapsed("
                + (on ? "true" : "false") + ")}catch(e){}");
        } catch (Throwable ignored) {}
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
        /* 回主界面前把浮窗里最后 400ms 的草稿冲掉（2026-12-04）：
           网页的草稿是 400ms 防抖，直接拉 Activity 会丢最后几个字。 */
        if (webChat && webView != null) {
            try {
                webView.evaluateJavascript(
                    "try{if(window.XZ&&XZ.cxDraftFlush)XZ.cxDraftFlush()}catch(e){}", null);
            } catch (Throwable ignored) {}
            if (root != null) { root.postDelayed(this::openMainChatNow, 60); return; }
        }
        openMainChatNow();
    }

    private void openMainChatNow() {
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
                /* 外壳底色跟浮窗页同一个纸色（--bg），四角自己裁齐：
                   以前外壳是纯白、网页是 #f8f9f8，四周留一圈白边，像在框里贴了一张纸。 */
                root.setBackground(paper(night ? 0xFF262626 : (webChat ? 0xFFF8F9F8 : 0xFFFFFFFF), dp(18)));
                root.setElevation(dp(6));
                root.setClipToOutline(true);
            }
            paintHead();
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
            if (!webChat) {
                paintQuote();
                paintChatMessages();
            }
            if (watchLine != null) {
                watchLine.setVisibility(watchText == null || watchText.isEmpty() ? View.GONE : View.VISIBLE);
                watchLine.setText(watchText == null ? "" : watchText);
            }
            if (!webChat) paintStickers();
            if (!webChat && pickOpen) paintPicker();
            paintCallBar();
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
        if ("watch".equals(mode) || "breathe".equals(mode) || "night".equals(mode)) {
            paintCompanion();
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

    /* ---------- 三种陪伴样子（2026-12-05）----------
       与小卡共用 paper/ink，不加新色相；正文只有两行：
         watch   第一行「X 正在翻看／X 全天在看／没人开着监视」，第二行剩几分钟＋最近看到什么；
         breathe 第一行按钟点轮播的短句（本机 9 秒一换），第二行最后一句或「点一下」；
         night   第一行「陪你熬着／夜里见」，第二行今天用了多久。
        tap 由 bindDrag 交给 openMainChat——陪伴窗不抢回话，点开才进聊天。 */
    private void paintCompanion() {
        int paperColor = night ? 0xFF2A2A2A : 0xFFFFFFFF;
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;
        root.setBackground(paper(paperColor, dp(16)));
        root.setElevation(dp(6));
        String title = "", meta = "";
        if ("watch".equals(mode)) {
            title = watchInfo.optString("title", "看着你");
            meta = watchInfo.optString("meta", "");
        } else if ("breathe".equals(mode)) {
            title = (breatheLines.length > 0 && breatheIdx >= 0 && breatheIdx < breatheLines.length)
                ? breatheLines[breatheIdx] : breatheInfo.optString("line", "我在");
            meta = breatheInfo.optString("sub", "");
        } else {
            title = nightInfo.optString("title", "夜间陪你");
            meta = nightInfo.optString("meta", "");
        }
        if (compTitle != null) {
            compTitle.setText(title);
            compTitle.setTextColor(ink);
        }
        if (compMeta != null) {
            compMeta.setText(meta);
            compMeta.setTextColor(ink2);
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
        if ("breathe".equals(mode)) startBreatheHalo(); else stopBreatheHalo();
        root.setContentDescription("陪伴小窗 · " + title + (meta.isEmpty() ? "" : "，" + meta)
            + "，点按打开聊天，拖右下角调大小");
    }

    private void startBreatheHalo() {
        if (compHalo == null) return;
        if (breatheAnim == null) {
            breatheAnim = ObjectAnimator.ofFloat(compHalo, "alpha", 0.05f, 0.16f);
            breatheAnim.setDuration(1900);
            breatheAnim.setRepeatMode(ObjectAnimator.REVERSE);
            breatheAnim.setRepeatCount(ObjectAnimator.INFINITE);
        }
        if (!breatheAnim.isStarted()) { try { breatheAnim.start(); } catch (Throwable ignored) {} }
        if (root != null && breatheLines.length > 0) {
            root.removeCallbacks(breatheTick);
            root.postDelayed(breatheTick, 9000);
        }
    }

    private void stopBreatheHalo() {
        if (breatheAnim != null) {
            try { breatheAnim.cancel(); } catch (Throwable ignored) {}
            breatheAnim = null;
        }
        if (compHalo != null) compHalo.setAlpha(0f);
        if (root != null) root.removeCallbacks(breatheTick);
    }

    /* ---------- 通话条（2026-12-04，与通话小窗合并成一个窗）----------
       一条 34dp 的横条：小圆点 + 状态/计时 + 两枚小按钮。
       颜色跟纸面同一套（白/深灰），主要为三点：
         · 不抢聊天正文的视线，也不新增色相；
         · 来电（incoming）强制摊开，接听/拒绝必须一眼能按到；
         · 按钮只把动作送回 MainActivity.dispatchFloatAction → XZ.callFloatAction，
           判定与账本仍由网页那一份收口。 */
    private LinearLayout buildCallBar() {
        LinearLayout bar = new LinearLayout(ctx);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(10), 0, dp(6), 0);
        bar.setVisibility(View.GONE);
        bar.setMinimumHeight(dp(26));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(night ? 0xFF2D2D2D : 0xFFFFFFFF);
        bg.setStroke(dp(1), night ? 0x24FFFFFF : 0x12000000);
        bar.setBackground(bg);
        bar.setElevation(dp(4));
        /* 条子空白处点一下也开合按钮（按钮自己会吃掉那一片的点击）。 */
        bar.setOnClickListener(v -> toggleCallActions());

        FrameLayout ava = new FrameLayout(ctx);
        LinearLayout.LayoutParams alp = new LinearLayout.LayoutParams(dp(20), dp(20));
        alp.rightMargin = dp(6);
        bar.addView(ava, alp);
        /* 头行一直露着（头像/名字都在上面），通话条里不再重复一枚头像；状态一行就够。 */
        ava.setVisibility(View.GONE);
        callAvaTxt = new TextView(ctx);
        callAvaTxt.setGravity(Gravity.CENTER);
        callAvaTxt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        callAvaTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        ava.addView(callAvaTxt, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        callAvaImg = new ImageView(ctx);
        callAvaImg.setScaleType(ImageView.ScaleType.CENTER_CROP);
        callAvaImg.setClipToOutline(true);
        callAvaImg.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        callAvaImg.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        callAvaImg.setVisibility(View.GONE);
        ava.addView(callAvaImg, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        callText = new TextView(ctx);
        callText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        callText.setTextColor(night ? 0xFFEDEDED : 0xFF202020);
        callText.setSingleLine(true);
        callText.setEllipsize(TextUtils.TruncateAt.END);
        bar.addView(callText, new LinearLayout.LayoutParams(
            0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        /* 通话时头行收起，拖动改由状态文字接管（按钮那两枚仍点得动）。 */
        bindCallDrag(callText);

        callPriText = callBarBtn(bar, false);
        callSecText = callBarBtn(bar, true);
        callPriText.setOnClickListener(v -> sendCallBar(callPriAction));
        callSecText.setOnClickListener(v -> sendCallBar(callSecAction));
        paintCallBtn(callPriText, false);
        paintCallBtn(callSecText, true);
        /* 默认收着：条子只有一行状态＋▾，点一下才露出这两枚。 */
        callPriText.setVisibility(View.GONE);
        callSecText.setVisibility(View.GONE);
        /* 条尾那枚小折角：▾＝点开按钮，▴＝收起。按钮默认不摆，条子只有一行高。 */
        callMore = new TextView(ctx);
        callMore.setText("▾");
        callMore.setGravity(Gravity.CENTER);
        callMore.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        callMore.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        callMore.setPadding(dp(5), 0, dp(2), 0);
        callMore.setOnClickListener(v -> toggleCallActions());
        bar.addView(callMore, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return bar;
    }

    /* 通话条按钮（2026-12-04 二轮）：接听/拒绝/挂断先在后台主 WebView 里就地判定，
       不把用户拽进 App；主 WebView 不在（进程被杀/主界面没起来）才退回 Intent 那条老路。
       「展开」不是就地动作，仍走 Intent 把 App 拉到前台。
       ⚠ 别把所有按钮都改成只调 callAction：主界面 JS 真被冻结时，挂断会等到
       用户下次打开 App 才落账——退回 Intent 是那条兜底。 */
    private void sendCallBar(String action) {
        hideKbSoft();
        if ("expand".equals(action)) { XzFloatView.sendAction(ctx, "expand"); return; }
        boolean done = false;
        try { done = XzBridge.callAction(ctx, cid, action); } catch (Throwable ignored) {}
        if (!done) XzFloatView.sendAction(ctx, action);
    }

    /** 小球摊开后的两枚动作：比顶部通话条那两枚再小一档，但要跟它同一套纸面。 */
    private TextView ballCallBtn(LinearLayout parent, boolean secondary) {
        TextView t = new TextView(ctx);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        if (secondary) p.leftMargin = dp(5);
        t.setLayoutParams(p);
        t.setMinWidth(dp(40));
        t.setMinHeight(dp(26));
        t.setPadding(dp(7), 0, dp(7), 0);
        t.setGravity(Gravity.CENTER);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(13));
        t.setBackground(d);
        parent.addView(t);
        return t;
    }

    private TextView callBarBtn(LinearLayout parent, boolean secondary) {        TextView t = new TextView(ctx);
        /* 大字库/系统字号放大时不再把「接听/拒绝」裁掉：宽高都按内容长，38×26 是最小档。 */
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.leftMargin = dp(6);
        t.setLayoutParams(p);
        t.setMinWidth(dp(38));
        t.setMinHeight(dp(26));
        t.setPadding(dp(8), 0, dp(8), 0);
        t.setGravity(Gravity.CENTER);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(13));
        t.setBackground(d);
        parent.addView(t);
        return t;
    }

    private void paintCallBtn(TextView t, boolean secondary) {
        if (t == null) return;
        GradientDrawable d = (GradientDrawable) t.getBackground();
        if (d == null) return;
        if (secondary) {
            d.setColor(Color.TRANSPARENT);
            d.setStroke(dp(1), night ? 0xFF5A5A5A : 0xFFCFCFCF);
            t.setTextColor(night ? 0xFFE0E0E0 : 0xFF333333);
        } else {
            d.setColor(night ? 0xFFE8E8E8 : 0xFF1F1F1F);
            d.setStroke(dp(1), night ? 0xFFE8E8E8 : 0xFF1F1F1F);
            t.setTextColor(night ? 0xFF222222 : 0xFFFFFFFF);
        }
    }

    private void paintCallTheme() {
        if (callBar != null) {
            GradientDrawable bg = (GradientDrawable) callBar.getBackground();
            if (bg != null) {
                bg.setColor(night ? 0xFF2D2D2D : 0xFFFFFFFF);
                bg.setStroke(dp(1), night ? 0x24FFFFFF : 0x12000000);
            }
        }
        if (callText != null) callText.setTextColor(night ? 0xFFEDEDED : 0xFF202020);
        if (callHeadText != null) callHeadText.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        if (callMore != null) callMore.setTextColor(night ? 0xFFA8A8A8 : 0xFF6B6B6B);
    }

    /** 通话状态写两处：顶栏胶囊里常驻那一枚，和摊开的通话条里那行字。 */
    private void setCallStatusText(String txt) {
        if (txt == null) return;
        if (callText != null && !txt.equals(String.valueOf(callText.getText()))) callText.setText(txt);
        if (callHeadText != null && !txt.equals(String.valueOf(callHeadText.getText()))) callHeadText.setText(txt);
    }

    /** 按当前通话态画/收（2026-12-23 改）：
        状态（来电 / 呼叫中 / 语音 · 3:24）直接写在顶栏胶囊名字右边那一格；
        下面那条通话条只在 callActionsOpen 时才摊出来放「接听/拒绝」或「展开/挂断」，
        平时 GONE——既不压住聊天内容，也不改小框的高矮形状。
        点顶栏状态字（或摊开后的条子/▾）开合按钮，状态一换 apply() 折回收起。 */
    private void paintCallBar() {
        boolean on = "chat".equals(mode) && callState != null && !callState.isEmpty() && !pickOpen;
        boolean open = callActionsOpen;
        if (callHeadText != null) callHeadText.setVisibility(on ? View.VISIBLE : View.GONE);
        if (callBar != null) callBar.setVisibility(on && open ? View.VISIBLE : View.GONE);
        placeCallBar();
        if (!on) { stopCallTicker(); return; }
        paintCallTheme();
        if (callAvaTxt != null) {
            callAvaTxt.setText(currentName.isEmpty() ? "T" : currentName.substring(0, 1));
            callAvaTxt.setTextColor(night ? 0xFFEDEDED : 0xFF202020);
            callAvaTxt.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        }
        if (callAvaImg != null && callAvaTxt != null) {
            if (avatarBmp != null) {
                callAvaImg.setImageBitmap(avatarBmp);
                callAvaImg.setVisibility(View.VISIBLE);
                callAvaTxt.setVisibility(View.GONE);
            } else {
                callAvaImg.setVisibility(View.GONE);
                callAvaTxt.setVisibility(View.VISIBLE);
            }
        }
        boolean incoming = "incoming".equals(callState);
        if (incoming) {
            setCallStatusText(callVideo ? lbVideo + lbIncoming : lbIncoming);
            callPriText.setText(lbAnswer); callPriAction = "answer";
            callSecText.setText(lbReject); callSecAction = "reject";
            stopCallTicker();
        } else if ("calling".equals(callState)) {
            setCallStatusText((callVideo ? lbVideo + " · " : "") + lbCalling);
            callPriText.setText(lbExpand); callPriAction = "expand";
            callSecText.setText(lbHangup); callSecAction = "hangup";
            stopCallTicker();
        } else {
            setCallStatusText((callVideo ? lbVideo : lbVoice) + " · " + callClock());
            callPriText.setText(lbExpand); callPriAction = "expand";
            callSecText.setText(lbHangup); callSecAction = "hangup";
            startCallTicker();
        }
        if (callPriText != null) callPriText.setVisibility(open ? View.VISIBLE : View.GONE);
        if (callSecText != null) callSecText.setVisibility(open ? View.VISIBLE : View.GONE);
        if (callMore != null) {
            callMore.setText(open ? "▴" : "▾");
            callMore.setVisibility(View.VISIBLE);
        }
        if (callBar != null) callBar.setMinimumHeight(dp(open ? 34 : 26));
        paintCallBtn(callPriText, false);
        paintCallBtn(callSecText, true);
    }

    /** 点顶栏状态字/条子/▾：就地开合按钮。状态一换 apply() 会把它折回默认（callActionsOpen=false）。 */
    private void toggleCallActions() {
        callActionsOpen = !callActionsOpen;
        paintCallBar();
    }

    /** 通话条浮在顶栏下面（不是顶栏排版流的一部分）；顶栏长高时跟着下移。 */
    private void placeCallBar() {
        if (callBar == null) return;
        ViewGroup.LayoutParams raw = callBar.getLayoutParams();
        if (!(raw instanceof FrameLayout.LayoutParams)) return;
        FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) raw;
        int top = (webTop != null && webTop.getHeight() > 0 ? webTop.getHeight() : dp(46)) + dp(6);
        p.topMargin = top;
        p.leftMargin = dp(8);
        p.rightMargin = dp(8);
        p.gravity = Gravity.TOP;
        callBar.setLayoutParams(p);
    }

    /** WebView 顶部内距＝顶栏（胶囊）的实际高度＋2dp。通话条浮在上面，不算进来。 */
    private void syncWebTopPad() {
        if (webBox == null || webTop == null) return;
        int h = webTop.getHeight();
        if (h <= 0) return;
        int top = h + dp(2);
        if (webBox.getPaddingTop() != top) webBox.setPadding(0, top, 0, dp(4));
    }

    /* ---------- 悬浮胶囊顶栏（2026-12-07）----------
       用户：「顶栏挤、像标题栏」。旧版把「换 / − / ↗ / ×」四枚字钮并排通栏摆着，
       读起来就是浏览器标题栏。现在：
         · 头像 + 名字 + 未读，收在一枚浮在纸面上的胶囊里（左右各让 8dp、有淡描边与轻影）；
         · 场上只留「▾ 收起」与「⋯ 更多」两枚；
         · 换一位 / 打开聊天 / 关闭小窗 收进「⋯」，点空白就收。 */
    private void paintHead() {
        if (headBar == null) return;
        GradientDrawable d = paper(night ? 0xFF2D2D2D : 0xFFFFFFFF, dp(20));
        d.setStroke(dp(1), night ? 0x24FFFFFF : 0x12000000);
        headBar.setBackground(d);
        headBar.setElevation(dp(4));
        int ink = night ? 0xFFEDEDED : 0xFF202020;
        int ink2 = night ? 0xFFA8A8A8 : 0xFF6B6B6B;
        if (nameText != null) nameText.setTextColor(ink);
        if (minText != null) minText.setTextColor(ink2);
        if (moreText != null) moreText.setTextColor(ink2);
        if (headGrip != null) { headGrip.setColor(ink2); headGrip.invalidate(); }
        if (avatarText != null) {
            avatarText.setTextColor(ink);
            avatarText.setBackground(circle(night ? 0xFF3A3A3A : 0xFFEDEDED));
        }
        if (chatBadge != null) chatBadge.setBackground(pill(night ? 0xFF6A6A6A : 0xFF4A4A4A));
    }

    private void toggleMenu() {
        if (menuBox != null && menuBox.getParent() != null) hideMenu();
        else showMenu();
    }

    private void hideMenu() {
        try {
            ViewGroup g = (root instanceof ViewGroup) ? (ViewGroup) root : null;
            if (g != null) {
                if (menuScrim != null) g.removeView(menuScrim);
                if (menuBox != null) g.removeView(menuBox);
            }
        } catch (Throwable ignored) {}
        menuScrim = null;
        menuBox = null;
    }

    private void showMenu() {
        if (!(root instanceof ViewGroup)) return;
        hideMenu();
        final ViewGroup host = (ViewGroup) root;
        menuScrim = new View(ctx);
        menuScrim.setBackgroundColor(0x1A000000);
        menuScrim.setOnClickListener(v -> hideMenu());
        host.addView(menuScrim, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable d = paper(night ? 0xFF2D2D2D : 0xFFFFFFFF, dp(14));
        d.setStroke(dp(1), night ? 0x24FFFFFF : 0x12000000);
        box.setBackground(d);
        box.setElevation(dp(10));
        box.setPadding(dp(4), dp(4), dp(4), dp(4));
        final String[] labels = { "换一位", "打开聊天", "放大窗口", "缩小窗口", "贴边停靠",
            posLocked() ? "解锁位置" : "锁定位置", "关闭小窗" };
        for (int i = 0; i < labels.length; i++) {
            final int idx = i;
            TextView row = new TextView(ctx);
            row.setText(labels[i]);
            row.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            row.setTextColor(i == labels.length - 1
                ? (night ? 0xFFD0D0D0 : 0xFF4A4A4A) : (night ? 0xFFEDEDED : 0xFF202020));
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(14), 0, dp(14), 0);
            row.setOnClickListener(v -> {
                hideMenu();
                if (idx == 0) togglePicker(true);
                else if (idx == 1) openMainChat();
                else if (idx == 2) stepWindowSize(dp(32), dp(48));
                else if (idx == 3) stepWindowSize(-dp(32), -dp(48));
                else if (idx == 4) dockNearestEdge();
                else if (idx == 5) togglePosLock();
                /* 通话中也能关闭小窗：只收悬浮窗，通话留在 App 里继续（同头行 ×）。 */
                else remove();
            });
            box.addView(row, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(44)));
        }
        menuBox = box;
        FrameLayout.LayoutParams mlp = new FrameLayout.LayoutParams(
            dp(164), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
        mlp.topMargin = (headBar != null && headBar.getHeight() > 0 ? headBar.getHeight() : dp(40))
            + dp(12);
        mlp.rightMargin = dp(8);
        host.addView(box, mlp);
    }

    private void startCallTicker() {
        stopCallTicker();
        if (callText == null && callHeadText == null) return;
        final View host = root != null ? root : (callHeadText != null ? callHeadText : callText);
        if (host == null) return;
        callTicker = new Runnable() {
            @Override public void run() {
                if (callText == null && callHeadText == null) return;
                if (!"connected".equals(callState)) return;
                /* 走秒同时写顶栏状态字与摊开条子那行字。 */
                setCallStatusText((callVideo ? lbVideo : lbVoice) + " · " + callClock());
                host.postDelayed(this, 1000);
            }
        };
        host.post(callTicker);
    }

    private void stopCallTicker() {
        if (callTicker != null) {
            if (root != null) root.removeCallbacks(callTicker);
            if (callText != null) callText.removeCallbacks(callTicker);
            if (callHeadText != null) callHeadText.removeCallbacks(callTicker);
        }
        callTicker = null;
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
            if ("chat".equals(mode) || cardLike(mode)) {
                int w = lp.width > 0 ? lp.width : (root != null && root.getWidth() > 0 ? root.getWidth() : 0);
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
        parked = false;
        /* 关窗/被内存回收后不再是小球（2027-01-02）：旧码只清 root 不清 collapsed，
           下次切后台 apply() 看到残留的 true 会直接 buildBall 造出一颗「没有浮窗网页
           WebView 的光球」——回话钟随已销毁的浮窗页一起没了，后台消息与通知都不弹。 */
        collapsed = false;
        /* 收球时留活的那棵树（2026-12-08）：真关闭/换模式时一起清掉——窗口外的 WebView
           会继续跑网页的钟、也占着内存，不能就这么丢掉引用。 */
        if (keptRoot != null || keptLp != null) disposeKeptTree(keptRoot, keptLp);
        stopCallTicker();
        stopBallTicker();
        hideMenu();
        stopBreatheHalo();
        hideKbSoft();
        draft = false;
        if (webView != null) {
            final WebView w = webView;
            /* 收起/切回 App 时浮窗 WebView 会被销毁：先把 120ms 防抖里那句冲掉，
               再晚 300ms destroy，别让「发完立刻回 App」丢掉最后一条。 */
            try {
                w.evaluateJavascript(
                    "try{if(window.XZ&&XZ.savePending&&XZ.savePending())XZ.flush()}catch(e){}", null);
            } catch (Throwable ignored) {}
            try { w.stopLoading(); } catch (Throwable ignored) {}
            try { w.postDelayed(w::destroy, 300); } catch (Throwable ignored) {}
            webView = null;
        }
        webChat = false;
        webLoadSeq++;
        webReady = false;
        webLoadMask = null;
        forceNativeChat = false;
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
        compTitle = null;
        compMeta = null;
        compHalo = null;
        captionText = null;
        captionDot = null;
        replyText = null;
        closeText = null;
        openText = null;
        minText = null;
        moreText = null;
        plusText = null;
        swapText = null;
        plusRow = null;
        if (seenTask != null && root != null) { try { root.removeCallbacks(seenTask); } catch (Exception ignored) {} }
        seenTask = null;
        seenSig = "";
        stopVoice();
        ballRoot = null;
        ballImg = null;
        ballTxt = null;
        ballBadge = null;
        ballCallCard = null;
        ballCallChip = null;
        ballCallName = null;
        ballCallTime = null;
        ballCallPri = null;
        ballCallSec = null;
        ballCardAvaTxt = null;
        ballCardAvaImg = null;
        ballCallOpen = false;
        ballXBeforeOpen = -1;
        menuBox = null;
        menuScrim = null;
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
        headGrip = null;
        callBar = null;
        webBox = null;
        webTop = null;
        headBar = null;
        callText = null;
        callHeadText = null;
        callAvaImg = null;
        callAvaTxt = null;
        callPriText = null;
        callSecText = null;
        kbAttached = false;
        kbShown = false;
        /* avatarData 故意不清（2026-12-01）：它和 currentName/currentBubbles 一样是
           「这一位的状态」，不是 View 状态。清掉的话，collapse/expand 那两步
           remove() → paint()/paintBall() 会拿空串 applyAvatar，把 avatarBmp 也打成
           null——小球和聊天窗的头像就「莫名其妙」变成了首字占位，直到下一条
           消息同步才恢复。每次 apply() 都会用载荷里的 avatar 覆盖，不存在旧档残留。 */
    }

    private SharedPreferences prefs() {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private int dp(int v) {
        return Math.round(v * ctx.getResources().getDisplayMetrics().density);
    }

    /** 顶栏斜箭头缩放把手（2027-01-01）：32dp 命中区，画一支左下—右上的双头斜箭头。 */
    private static final class ResizeHandle extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private int color = 0xFF6B6B6B;

        ResizeHandle(Context context, int color) {
            super(context);
            this.color = color;
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(1.55f));
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeJoin(Paint.Join.ROUND);
        }

        void setColor(int color) { this.color = color; }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float cx = getWidth() / 2f, cy = getHeight() / 2f;
            float s = dp(5.4f), a = dp(4.2f);
            paint.setColor(color);
            canvas.drawLine(cx - s, cy + s, cx + s, cy - s, paint);
            canvas.drawLine(cx + s, cy - s, cx + s - a, cy - s, paint);
            canvas.drawLine(cx + s, cy - s, cx + s, cy - s + a, paint);
            canvas.drawLine(cx - s, cy + s, cx - s + a, cy + s, paint);
            canvas.drawLine(cx - s, cy + s, cx - s, cy + s - a, paint);
        }

        private int dp(float v) {
            return Math.round(v * getResources().getDisplayMetrics().density);
        }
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
            /* 2026-12-07：三道斜线读起来像浏览器右下角的缩放纹；
               改成墙角的两笔短线，只在需要掰大小时给个暗示。 */
            float r = getWidth() - dp(4);
            float b = getHeight() - dp(4);
            float len = dp(9);
            canvas.drawLine(r - len, b, r, b, paint);
            canvas.drawLine(r, b - len, r, b, paint);
        }

        private int dp(float v) {
            return Math.round(v * getResources().getDisplayMetrics().density);
        }
    }
}

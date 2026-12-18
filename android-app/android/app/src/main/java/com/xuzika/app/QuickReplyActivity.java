package com.xuzika.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;

/**
 * 一张很小的「回一句」输入卡。
 *
 * 为什么不是悬浮窗里直接放 EditText：TYPE_APPLICATION_OVERLAY 上挂输入法，
 * 各家 ROM 的软键盘都会盖住半张卡（浮层不参加 Activity 的 resize）。
 * 这里用一个透明 Activity —— 背景压暗、底部一张白纸小卡，系统自动把卡顶到键盘上方，
 * 发完就 finish，主界面（MainActivity）不出现在前台。
 *
 * 入口两处：
 *   - 悬浮聊天小窗点「回一句」
 *   - 长按桌面图标 →「回一句」（MainActivity 转发）
 * 文案只走网页那一条发送链路（XzBridge → XZ.notify.quickSay），不在这里抄第二套。
 */
public class QuickReplyActivity extends Activity {

    static final String EXTRA_CID = "xzk_qr_cid";
    static final String EXTRA_NAME = "xzk_qr_name";
    static final String EXTRA_LAST = "xzk_qr_last";
    static final String EXTRA_NIGHT = "xzk_qr_night";
    /* 2026-11-30：小窗「+」里的「语音」直接开这张卡并开始录。
       ⚠ 为什么不就在浮层里录：Android 11+ 对后台应用收麦克风（"使用时"授权只算
       前台的 Activity）；浮窗出现时 App 一定在后台，录出来会是静音或被系统拦。
       这张卡是 Activity，在前台，录音与权限都走它。 */
    static final String EXTRA_VOICE = "xzk_qr_voice";
    /* 同理：小窗「+」里的「图片」直接开这张卡并把相册摊开（相册也归 Activity）。 */
    static final String EXTRA_IMAGE = "xzk_qr_image";

    private static final int INK = 0xFF202020;
    private static final int INK_2 = 0xFF6B6B6B;
    private static final int PAPER = 0xFFFFFFFF;
    private static final int TINT = 0xFFE9E9E9;

    private int ink = INK, ink2 = INK_2, paper = PAPER, tint = TINT, field = 0xFFF4F4F4;

    private String cid = "";
    private EditText input;
    private TextView send;
    private static final int REQ_IMAGE = 11;
    private static final int REQ_MIC = 12;
    private MediaRecorder recorder;
    private File voiceFile;
    private long voiceStart;
    private TextView voiceBtn;

    static void open(Context ctx, String cid, String name, String last) {
        open(ctx, cid, name, last, systemNight(ctx));
    }

    static void open(Context ctx, String cid, String name, String last, boolean night) {
        open(ctx, cid, name, last, night, false);
    }

    /** voiceFirst＝这张卡是「从小窗的语音键」来的：开卡就把录音起起来。 */
    static void open(Context ctx, String cid, String name, String last, boolean night, boolean voiceFirst) {
        open(ctx, cid, name, last, night, voiceFirst, false);
    }

    /** 小窗的「图片」键：开卡就把相册摊开（相册也归 Activity，浮层里起不了）。 */
    static void openImage(Context ctx, String cid, String name, String last, boolean night) {
        open(ctx, cid, name, last, night, false, true);
    }

    static void open(Context ctx, String cid, String name, String last, boolean night,
                     boolean voiceFirst, boolean imageFirst) {
        try {
            Intent i = new Intent(ctx, QuickReplyActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            i.putExtra(EXTRA_CID, cid == null ? "" : cid);
            i.putExtra(EXTRA_NAME, name == null ? "" : name);
            i.putExtra(EXTRA_LAST, last == null ? "" : last);
            i.putExtra(EXTRA_NIGHT, night);
            i.putExtra(EXTRA_VOICE, voiceFirst);
            i.putExtra(EXTRA_IMAGE, imageFirst);
            ctx.startActivity(i);
        } catch (Exception ignored) {}
    }

    private void pickImage() {
        try {
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.setType("image/*");
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(Intent.createChooser(pick, "选一张"), REQ_IMAGE);
        } catch (Exception e) { Toast.makeText(this, "这台机器上打不开相册", Toast.LENGTH_SHORT).show(); }
    }

    private static boolean systemNight(Context ctx) {
        try {
            int mode = ctx.getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK;
            return mode == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        } catch (Exception e) { return false; }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        cid = getIntent().getStringExtra(EXTRA_CID);
        if (cid == null) cid = "";
        String name = getIntent().getStringExtra(EXTRA_NAME);
        String last = getIntent().getStringExtra(EXTRA_LAST);
        boolean night = getIntent().getBooleanExtra(EXTRA_NIGHT, systemNight(this));
        final boolean voiceFirst = getIntent().getBooleanExtra(EXTRA_VOICE, false);
        final boolean imageFirst = getIntent().getBooleanExtra(EXTRA_IMAGE, false);
        if (night) {
            ink = 0xFFEDEDED; ink2 = 0xFFA8A8A8; paper = 0xFF2A2A2A;
            tint = 0xFF3A3A3A; field = 0xFF333333;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            Window w = getWindow();
            w.setStatusBarColor(Color.TRANSPARENT);
            w.setNavigationBarColor(Color.TRANSPARENT);
        }
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE |
            ((voiceFirst || imageFirst) ? WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN
                : WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE));

        setContentView(build(name == null ? "" : name, last == null ? "" : last));
        if (imageFirst) {
            /* 图片卡：不弹键盘，直接把相册摊开（取消回来还在这张卡上）。 */
            input.postDelayed(() -> { try { pickImage(); } catch (Exception ignored) {} }, 220);
        } else if (voiceFirst) {
            /* 语音卡：不弹键盘，直接开录（没授权时 toggleRecord 会自己弹权限框）。 */
            if (voiceBtn != null) voiceBtn.postDelayed(() -> {
                try { toggleRecord(); } catch (Exception ignored) {}
            }, 180);
        } else {
            input.postDelayed(() -> {
                if (input == null) return;
                input.requestFocus();
                try {
                    InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) imm.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT);
                } catch (Exception ignored) {}
            }, 120);
        }
    }

    private View build(String name, String last) {
        FrameLayout root = new FrameLayout(this);
        /* 相册/麦克风必须归前台 Activity（Android 11+ 后台限制），这张卡就是小窗发图/语音的
           原生出口；遮罩压淡一档（0x66→0x33），退出来时背后的悬浮小窗仍看得见（2026-12-16）。 */
        root.setBackgroundColor(0x33000000);
        root.setOnClickListener(v -> finish());

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        card.setPadding(pad, dp(14), pad, dp(14));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(paper);
        bg.setCornerRadius(dp(18));
        card.setBackground(bg);

        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.gravity = Gravity.BOTTOM;
        clp.leftMargin = dp(12);
        clp.rightMargin = dp(12);
        clp.bottomMargin = dp(12);
        card.setLayoutParams(clp);
        card.setOnClickListener(v -> { });   /* 点在卡上不关 */

        /* 抬头：名字（空则「回一句」）＋ 关闭 */
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = new TextView(this);
        title.setText(name.isEmpty() ? "回一句" : name);
        title.setTextColor(ink);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        title.setSingleLine(true);
        head.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView close = new TextView(this);
        close.setText("关闭");
        close.setTextColor(ink2);
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        close.setPadding(dp(10), dp(4), dp(2), dp(4));
        close.setOnClickListener(v -> finish());
        head.addView(close);
        card.addView(head);

        if (!last.isEmpty()) {
            TextView sub = new TextView(this);
            sub.setText(last);
            sub.setTextColor(ink2);
            sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            sub.setSingleLine(true);
            sub.setEllipsize(android.text.TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            slp.topMargin = dp(4);
            card.addView(sub, slp);
        }

        /* 输入行：一张浅纸格 ＋ 发送 */
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.BOTTOM);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlp.topMargin = dp(10);

        input = new EditText(this);
        input.setHint("说点什么…");
        input.setTextColor(ink);
        input.setHintTextColor(ink2);
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        input.setMaxLines(4);
        input.setInputType(EditorInfo.TYPE_CLASS_TEXT | EditorInfo.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setImeOptions(EditorInfo.IME_ACTION_SEND);
        GradientDrawable ibg = new GradientDrawable();
        ibg.setColor(field);
        ibg.setCornerRadius(dp(12));
        input.setBackground(ibg);
        input.setPadding(dp(12), dp(10), dp(12), dp(10));
        row.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        send = new TextView(this);
        send.setText("发送");
        send.setTextColor(ink2);
        send.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        send.setGravity(Gravity.CENTER);
        send.setPadding(dp(14), dp(10), dp(14), dp(10));
        GradientDrawable sbg = new GradientDrawable();
        sbg.setColor(tint);
        sbg.setCornerRadius(dp(12));
        send.setBackground(sbg);
        send.setEnabled(false);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        blp.leftMargin = dp(8);
        row.addView(send, blp);

        card.addView(row, rlp);

        /* 附件一行（2026-11-28）：拍一拍 / 发张图 / 发段语音。
           不往通知上再加 Action——三枚已经在折叠态满了；都收在这张小框里。 */
        LinearLayout tools = new LinearLayout(this);
        tools.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tlp.topMargin = dp(8);
        tools.addView(toolButton("拍一拍", v -> {
            boolean ok = XzBridge.sendOp(this, cid, XzBridge.OP_POKE, "", 0);
            Toast.makeText(this, ok ? "正在发送…" : "已记下，打开序字卡就拍", Toast.LENGTH_SHORT).show();
            finish();
        }), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        tools.addView(toolButton("发张图", v -> pickImage()), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        voiceBtn = toolButton("发段语音", v -> toggleRecord());
        tools.addView(voiceBtn, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        card.addView(tools, tlp);

        root.addView(card);

        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable e) {
                boolean on = e != null && e.toString().trim().length() > 0;
                send.setEnabled(on);
                send.setTextColor(on ? ink : ink2);
                send.setAlpha(on ? 1f : 0.6f);
            }
        });
        send.setOnClickListener(v -> submit());
        input.setOnEditorActionListener((v, actionId, ev) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND) { submit(); return true; }
            return false;
        });
        return root;
    }

    private void submit() {
        if (input == null) return;
        String t = input.getText() == null ? "" : input.getText().toString().trim();
        if (t.isEmpty()) return;
        boolean ok = XzBridge.sendOp(this, cid, XzBridge.OP_REPLY, t, 0);
        Toast.makeText(this, ok ? "正在发送…" : "已记下，打开序字卡就发", Toast.LENGTH_SHORT).show();
        input.setText("");
        finish();
    }

    /* ---------------- 附件三件：拍一拍 / 选图 / 录音 ---------------- */

    private TextView toolButton(String label, View.OnClickListener click) {
        TextView b = new TextView(this);
        b.setText(label);
        b.setGravity(Gravity.CENTER);
        b.setTextColor(ink2);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        b.setPadding(dp(4), dp(7), dp(4), dp(7));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(field);
        bg.setCornerRadius(dp(10));
        b.setBackground(bg);
        b.setOnClickListener(click);
        return b;
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != REQ_IMAGE || res != RESULT_OK || data == null || data.getData() == null) return;
        String dataUrl = readDataUrl(data.getData());
        if (dataUrl == null) { Toast.makeText(this, "这张图读不出来", Toast.LENGTH_SHORT).show(); return; }
        boolean ok = XzBridge.enqueueAttachment(this, cid, XzBridge.OP_IMAGE, dataUrl);
        if (!ok) { Toast.makeText(this, "图没存进待发，请再选一次", Toast.LENGTH_SHORT).show(); return; }
        Toast.makeText(this, XzBridge.hasWeb() ? "正在发送…" : "已放进待发，打开序字卡就发", Toast.LENGTH_SHORT).show();
        finish();
    }

    private void toggleRecord() {
        if (recorder != null) { stopRecord(); return; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        try {
            voiceFile = new File(getCacheDir(), "qr-" + System.currentTimeMillis() + ".m4a");
            recorder = new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setOutputFile(voiceFile.getAbsolutePath());
            recorder.prepare();
            recorder.start();
            voiceStart = System.currentTimeMillis();
            if (voiceBtn != null) voiceBtn.setText("停 · 发语音");
        } catch (Exception e) {
            recorder = null;
            Toast.makeText(this, "这台机器录不了音", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] granted) {
        super.onRequestPermissionsResult(req, perms, granted);
        if (req == REQ_MIC && granted.length > 0 && granted[0] == PackageManager.PERMISSION_GRANTED) toggleRecord();
    }

    private void stopRecord() {
        MediaRecorder r = recorder;
        recorder = null;
        if (voiceBtn != null) voiceBtn.setText("发段语音");
        if (r == null) return;
        try { r.stop(); } catch (Exception ignored) {}
        try { r.release(); } catch (Exception ignored) {}
        long dur = Math.max(1L, Math.round((System.currentTimeMillis() - voiceStart) / 1000.0));
        String dataUrl = readFileDataUrl(voiceFile);
        if (dataUrl == null) { Toast.makeText(this, "语音没录成", Toast.LENGTH_SHORT).show(); return; }
        try {
            JSONObject o = new JSONObject();
            o.put("data", dataUrl);
            o.put("dur", dur);
            boolean ok = XzBridge.enqueueAttachment(this, cid, XzBridge.OP_VOICE, o.toString());
            if (!ok) { Toast.makeText(this, "语音没存进待发，请再录一次", Toast.LENGTH_SHORT).show(); return; }
            if (voiceFile != null) { try { voiceFile.delete(); } catch (Exception ignored) {} }
            Toast.makeText(this, XzBridge.hasWeb() ? "正在发送…" : "已放进待发，打开序字卡就发", Toast.LENGTH_SHORT).show();
        } catch (Exception ignored) {}
        finish();
    }

    private String readDataUrl(Uri uri) {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n, total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > 6 * 1024 * 1024) return null;
                bo.write(buf, 0, n);
            }
            String mime = getContentResolver().getType(uri);
            if (mime == null || !mime.startsWith("image/")) mime = "image/png";
            return "data:" + mime + ";base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) { return null; }
    }

    private String readFileDataUrl(File f) {
        if (f == null) return null;
        try (InputStream in = new java.io.FileInputStream(f)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return "data:audio/mp4;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) { return null; }
    }

    /**
     * 去掉 noHistory 之后，这张卡可能还活着（例如从相册回来后没发、按了 Home）。
     * singleInstance 的实例会被复用，若换了一位再点「回一句」，必须换掉内容——
     * 否则会把 B 的话发进 A 的会话里。直接 recreate()：onCreate 会重读新 Intent。
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String next = intent == null ? null : intent.getStringExtra(EXTRA_CID);
        if (next != null && !next.equals(cid)) {
            setIntent(intent);
            recreate();
        }
    }

    @Override
    protected void onDestroy() {
        if (recorder != null) { try { recorder.stop(); } catch (Exception ignored) {} }
        if (recorder != null) { try { recorder.release(); } catch (Exception ignored) {} }
        recorder = null;
        super.onDestroy();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}

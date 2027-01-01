package com.xuzika.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 原生 → 网页的窄口子。
 *
 * 文本操作只有网页 quickAck(true) 才算真的落库；图片/语音先写 filesDir/quick-outbox，
 * WebView 不在时保留文件与元数据，下次 attach/onResume 串行补发。SharedPreferences
 * 只存小元数据，绝不把几 MB 的 dataURL 塞进去。
 */
public final class XzBridge {

    static final String OP_REPLY = "reply";
    static final String OP_REPLY_QUOTE = "reply_quote";
    static final String OP_POKE = "poke";
    static final String OP_IMAGE = "image";
    static final String OP_VOICE = "voice";
    /* 表情条（2026-11-30）：载荷是**本机 media 钥匙**（几十字节），不是图片字节——
       所以能像文字一样排队、断网/网页没起来也不丢。 */
    static final String OP_STICKER = "sticker";

    private static final String TAG = "XzBridge";
    private static final String PREFS = "xzk_ops";
    private static final String KEY_QUEUE = "queue";
    private static final String KEY_ATTACH = "attach_queue";
    private static final String ATTACH_DIR = "quick-outbox";
    private static final int MAX_QUEUE = 20;
    private static final long ACK_TIMEOUT = 15000;

    private static volatile WebView sWeb;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final AtomicBoolean FLUSHING = new AtomicBoolean(false);
    private static final AtomicBoolean ATTACH_FLUSHING = new AtomicBoolean(false);
    private static final Map<String, Pending> PENDING = new ConcurrentHashMap<>();
    private static final Set<String> ATTACH_INFLIGHT = Collections.synchronizedSet(new HashSet<>());

    private static final class Pending {
        final String cid, op, text;
        final int nid;
        Pending(String cid, String op, int nid, String text) {
            this.cid = cid; this.op = op; this.nid = nid;
            this.text = OP_REPLY.equals(op) || OP_REPLY_QUOTE.equals(op) || OP_POKE.equals(op)
                || OP_STICKER.equals(op) ? text : null;
        }
    }

    private XzBridge() {}

    static void attach(WebView wv) {
        sWeb = wv;
        if (wv != null) MAIN.post(() -> {
            flush(wv.getContext());
            flushAttachments(wv.getContext());
        });
    }

    static void detach() { sWeb = null; }
    static boolean hasWeb() { return sWeb != null; }

    /** 直接执行一段 JS；没有 WebView 返回 false（不排队）。 */
    static boolean eval(String js) {
        WebView wv = sWeb;
        if (wv == null) return false;
        wv.post(() -> {
            try { wv.evaluateJavascript(js, null); } catch (Exception e) { Log.w(TAG, "eval: " + e.getMessage()); }
        });
        return true;
    }

    /** 文本操作：返回 true 只表示已交给网页，真正成功等 quickAck。 */
    static boolean sendOp(Context ctx, String cid, String op, String text) {
        return sendOp(ctx, cid, op, text, 0);
    }

    static boolean sendOp(Context ctx, String cid, String op, String text, int nid) {
        String id = UUID.randomUUID().toString();
        WebView wv = sWeb;
        if (wv == null) {
            if (queued(op)) queue(ctx, cid, op, text, id, nid);
            return false;
        }
        PENDING.put(id, new Pending(cid == null ? "" : cid, op, nid, text));
        String js = buildJs(cid, op, text, id);
        wv.post(() -> {
            try {
                wv.evaluateJavascript(js, value -> {
                    if (!"true".equals(value)) {
                        PENDING.remove(id);
                        if (queued(op)) queue(ctx, cid, op, text, id, nid);
                        MAIN.post(() -> Toast.makeText(ctx, "网页还没就绪，已记下稍后发", Toast.LENGTH_SHORT).show());
                    }
                });
            } catch (Exception e) {
                PENDING.remove(id);
                if (queued(op)) queue(ctx, cid, op, text, id, nid);
            }
        });
        watchText(ctx, id);
        return true;
    }

    /** 图片/语音先原子写文件，再登记元数据；只有两步都成才返回 true。 */
    static boolean enqueueAttachment(Context ctx, String cid, String op, String text) {
        if (!OP_IMAGE.equals(op) && !OP_VOICE.equals(op)) return false;
        if (text == null || text.isEmpty()) return false;
        /* 与 readSmall 的上限对齐：超过 8MB 的 dataURL 发的时候读不出来，
           落进队列就是一条永远发不出去的死信（以前会在 1.5s 重试里空转）。 */
        if (text.length() > 8 * 1024 * 1024) return false;
        String id = UUID.randomUUID().toString();
        File dir = new File(ctx.getFilesDir(), ATTACH_DIR);
        File tmp = new File(dir, id + ".tmp");
        File dat = new File(dir, id + ".dat");
        try {
            if (!dir.exists() && !dir.mkdirs()) return false;
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(text.getBytes("UTF-8"));
                out.getFD().sync();
            }
            if (!tmp.renameTo(dat)) return false;
            JSONArray arr = readAttachQueue(ctx);
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("cid", cid == null ? "" : cid);
            o.put("op", op);
            o.put("file", dat.getName());
            o.put("at", System.currentTimeMillis());
            arr.put(o);
            writeAttachQueue(ctx, arr);
            flushAttachments(ctx);
            return true;
        } catch (Exception e) {
            try { tmp.delete(); } catch (Exception ignored) {}
            try { dat.delete(); } catch (Exception ignored) {}
            Log.w(TAG, "enqueueAttachment: " + e.getMessage());
            return false;
        }
    }

    /** 网页落库后的唯一回执。 */
    static void ack(Context ctx, String id, boolean ok) {
        Pending p = PENDING.remove(id);
        MAIN.post(() -> {
            boolean attach = removeAttachment(ctx, id);
            if (ok) {
                removeFromQueue(ctx, id);
                if (p != null && p.nid > 0) XzNotifier.cancelGroup(ctx, p.cid);
                String msg = p == null ? "已经替你说了"
                    : OP_IMAGE.equals(p.op) ? "图发出去了"
                    : OP_VOICE.equals(p.op) ? "语音发出去了"
                    : OP_STICKER.equals(p.op) ? "表情发出去了"
                    : OP_POKE.equals(p.op) ? "拍了一下" : "已经替你说了";
                Toast.makeText(ctx, msg, Toast.LENGTH_SHORT).show();
            } else {
                if (p != null && queued(p.op)) queue(ctx, p.cid, p.op, p.text == null ? "" : p.text, id, p.nid);
                Toast.makeText(ctx, "没发出去，已保留待发送", Toast.LENGTH_SHORT).show();
            }
            if (attach || p != null) {
                ATTACH_FLUSHING.set(false);
                MAIN.postDelayed(() -> flushAttachments(ctx), 300);
            }
        });
    }

    private static void watchText(Context ctx, String id) {
        MAIN.postDelayed(() -> {
            Pending p = PENDING.remove(id);
            if (p == null) return;
            if (queued(p.op)) queue(ctx, p.cid, p.op, p.text == null ? "" : p.text, id, p.nid);
            Toast.makeText(ctx, "没等到落库确认，已保留待发送", Toast.LENGTH_SHORT).show();
        }, ACK_TIMEOUT);
    }

    private static boolean queued(String op) {
        return OP_REPLY.equals(op) || OP_REPLY_QUOTE.equals(op) || OP_POKE.equals(op)
            || OP_STICKER.equals(op);
    }

    /** 来电通知的接听/拒绝：WebView 在就交给会话闭包；不在就返回 false，由 receiver 拉主界面。 */
    static boolean callAction(Context ctx, String cid, String action) {
        WebView wv = sWeb;
        if (wv == null) return false;
        final String quoted;
        try { quoted = JSONObject.quote(action); }
        catch (Exception e) { return false; }
        String js = "(function(){try{if(window.XZ&&XZ.callFloatAction){" +
            "XZ.callFloatAction(" + quoted + ");return true;}}catch(e){}return false;})()";
        final long until = System.currentTimeMillis() + 5000;
        wv.post(() -> retryCall(wv, js, until));
        return true;
    }

    private static void retryCall(WebView wv, String js, long until) {
        if (System.currentTimeMillis() > until) return;
        try {
            wv.evaluateJavascript(js, value -> {
                if (!"true".equals(value)) wv.postDelayed(() -> retryCall(wv, js, until), 300);
            });
        } catch (Exception ignored) {}
    }

    /** 系统闹钟到点：进程活着就直接跑网页那一笔；不在就返回 false，由 receiver 留一条可点提醒。 */
    static boolean wake(Context ctx, String kind, String cid) {
        WebView wv = sWeb;
        if (wv == null) return false;
        final String k, c;
        try { k = JSONObject.quote(kind == null ? "" : kind); c = JSONObject.quote(cid == null ? "" : cid); }
        catch (Exception e) { return false; }
        String js = "(function(){try{if(window.XZ&&XZ.apkWakeFire){" +
            "XZ.apkWakeFire(" + k + "," + c + ");return true;}}catch(e){}return false;})()";
        final long until = System.currentTimeMillis() + 5000;
        wv.post(() -> retryCall(wv, js, until));
        return true;
    }

    /** 网页侧那四口是唯一实现（XZ.notify.quickSay/quickPoke/quickImage/quickVoice）。 */
    static String buildJs(String cid, String op, String text, String id) {
        String c, t, i;
        try {
            c = JSONObject.quote(cid == null ? "" : cid);
            t = JSONObject.quote(text == null ? "" : text);
            i = JSONObject.quote(id == null ? "" : id);
        } catch (Exception e) { return "false"; }
        String fn = OP_POKE.equals(op) ? "quickPoke" : OP_IMAGE.equals(op) ? "quickImage"
            : OP_VOICE.equals(op) ? "quickVoice" : OP_STICKER.equals(op) ? "quickSticker"
            : OP_REPLY_QUOTE.equals(op) ? "quickSayQuote" : "quickSay";
        String extra = OP_POKE.equals(op) ? "" : "," + t;
        return "(function(){try{if(window.XZ&&XZ.data&&XZ.notify&&XZ.notify." + fn + "){" +
            "XZ.notify." + fn + "(" + c + extra + "," + i + ");return true;}}catch(e){}return false;})()";
    }

    /** 把盘里的文本待办逐条送到；只有 quickAck 才删，不拿 JS 可调用当成功。 */
    static void flush(Context ctx) {
        WebView wv = sWeb;
        if (wv == null || !FLUSHING.compareAndSet(false, true)) return;
        JSONArray arr = readQueue(ctx);
        if (arr.length() == 0) { FLUSHING.set(false); return; }
        boolean changed = false;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && o.optString("id", "").isEmpty()) {
                try { o.put("id", UUID.randomUUID().toString()); changed = true; }
                catch (Exception ignored) {}
            }
        }
        if (changed) writeQueue(ctx, arr);
        drain(ctx, wv, arr, 0);
    }

    private static void drain(Context ctx, WebView wv, JSONArray arr, int index) {
        if (index >= arr.length()) { FLUSHING.set(false); return; }
        JSONObject o = arr.optJSONObject(index);
        if (o == null) { drain(ctx, wv, arr, index + 1); return; }
        String id = o.optString("id", "");
        String cid = o.optString("cid", "");
        String op = o.optString("op", OP_REPLY);
        int nid = o.optInt("nid", 0);
        /* 上一拍已交给网页、还在等 quickAck 的同一 id 不重发。 */
        if (!id.isEmpty() && PENDING.containsKey(id)) { drain(ctx, wv, arr, index + 1); return; }
        PENDING.put(id, new Pending(cid, op, nid, o.optString("text", "")));
        String js = buildJs(cid, op, o.optString("text", ""), id);
        final AtomicBoolean stepped = new AtomicBoolean(false);
        final Runnable next = () -> {
            if (stepped.compareAndSet(false, true)) drain(ctx, wv, arr, index + 1);
        };
        wv.post(() -> {
            try {
                wv.evaluateJavascript(js, value -> {
                    if (!"true".equals(value)) PENDING.remove(id);
                    next.run();
                });
            } catch (Exception e) {
                PENDING.remove(id);
                next.run();
            }
        });
        /* WebView 回调偶尔不回来：这一拍也要放行下一条，别把整条队列卡死。 */
        MAIN.postDelayed(() -> {
            if (stepped.compareAndSet(false, true)) {
                PENDING.remove(id);
                drain(ctx, wv, arr, index + 1);
            }
        }, ACK_TIMEOUT);
        watchText(ctx, id);
    }

    /* ---------------- 文本待办队列 ---------------- */

    private static JSONArray readQueue(Context ctx) {
        try {
            String s = prefs(ctx).getString(KEY_QUEUE, "");
            return s == null || s.isEmpty() ? new JSONArray() : new JSONArray(s);
        } catch (Exception e) { return new JSONArray(); }
    }

    private static void writeQueue(Context ctx, JSONArray arr) {
        try { prefs(ctx).edit().putString(KEY_QUEUE, arr.toString()).apply(); } catch (Exception ignored) {}
    }

    private static void queue(Context ctx, String cid, String op, String text, String id, int nid) {
        try {
            JSONArray arr = readQueue(ctx);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject old = arr.optJSONObject(i);
                if (old != null && id.equals(old.optString("id", ""))) return;
            }
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("cid", cid == null ? "" : cid);
            o.put("op", OP_POKE.equals(op) ? OP_POKE
                : OP_REPLY_QUOTE.equals(op) ? OP_REPLY_QUOTE
                : OP_STICKER.equals(op) ? OP_STICKER : OP_REPLY);
            o.put("text", text == null ? "" : text);
            o.put("nid", nid);
            o.put("at", System.currentTimeMillis());
            arr.put(o);
            while (arr.length() > MAX_QUEUE) arr.remove(0);
            writeQueue(ctx, arr);
        } catch (Exception e) { Log.w(TAG, "queue: " + e.getMessage()); }
    }

    private static void removeFromQueue(Context ctx, String id) {
        if (id == null || id.isEmpty()) return;
        try {
            JSONArray arr = readQueue(ctx), next = new JSONArray();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null || !id.equals(o.optString("id", ""))) next.put(o);
            }
            writeQueue(ctx, next);
        } catch (Exception ignored) {}
    }

    /* ---------------- 附件文件队列 ---------------- */

    private static JSONArray readAttachQueue(Context ctx) {
        try {
            String s = prefs(ctx).getString(KEY_ATTACH, "");
            return s == null || s.isEmpty() ? new JSONArray() : new JSONArray(s);
        } catch (Exception e) { return new JSONArray(); }
    }

    private static void writeAttachQueue(Context ctx, JSONArray arr) {
        /* 2027-01-01：原来 commit() 同步写盘，而 ack() 在 MAIN 线程上跑——一条大图的
           队列 JSON 会把 UI 线程卡几毫秒。正文文件已经 fsync，元数据交给 apply() 异步落盘即可。 */
        prefs(ctx).edit().putString(KEY_ATTACH, arr.toString()).apply();
    }

    private static boolean removeAttachment(Context ctx, String id) {
        JSONArray arr = readAttachQueue(ctx), next = new JSONArray();
        boolean found = false;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o == null) continue;
            if (id.equals(o.optString("id", ""))) {
                found = true;
                File f = new File(new File(ctx.getFilesDir(), ATTACH_DIR), o.optString("file", ""));
                try { f.delete(); } catch (Exception ignored) {}
            } else next.put(o);
        }
        if (found) writeAttachQueue(ctx, next);
        return found;
    }

    /* 包内可见（2026-11-29）：MainActivity.onResume 回前台时也要补一次待办附件，
       私有会让 release 编译报「flushAttachments 在 XzBridge 中是 private」。 */
    static void flushAttachments(Context ctx) {
        WebView wv = sWeb;
        if (wv == null || !ATTACH_FLUSHING.compareAndSet(false, true)) return;
        JSONArray arr = readAttachQueue(ctx);
        JSONObject pick = null;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && !ATTACH_INFLIGHT.contains(o.optString("id", ""))) { pick = o; break; }
        }
        if (pick == null) { ATTACH_FLUSHING.set(false); return; }
        final String id = pick.optString("id", "");
        final String cid = pick.optString("cid", "");
        final String op = pick.optString("op", OP_IMAGE);
        final File file = new File(new File(ctx.getFilesDir(), ATTACH_DIR), pick.optString("file", ""));
        ATTACH_INFLIGHT.add(id);
        PENDING.put(id, new Pending(cid, op, 0, null));
        new Thread(() -> {
            String text = readSmall(file);
            MAIN.post(() -> {
                if (text == null) {
                    PENDING.remove(id); ATTACH_INFLIGHT.remove(id);
                    /* 文件读不出来（超 8MB / 被清掉 / 写坏）：重试一万次也读不出来，
                       留在队列里只会每 1.5 秒空转一次。丢掉这一条并告诉用户。 */
                    try { removeAttachment(ctx, id); } catch (Throwable ignored) {}
                    ATTACH_FLUSHING.set(false);
                    try {
                        Toast.makeText(ctx, "有一条图或语音读不出来，已跳过", Toast.LENGTH_SHORT).show();
                    } catch (Throwable ignored) {}
                    MAIN.postDelayed(() -> flushAttachments(ctx), 1500);
                    return;
                }
                String js = buildJs(cid, op, text, id);
                try {
                    wv.evaluateJavascript(js, value -> {
                        if (!"true".equals(value)) {
                            PENDING.remove(id); ATTACH_INFLIGHT.remove(id); ATTACH_FLUSHING.set(false);
                            MAIN.postDelayed(() -> flushAttachments(ctx), 1500);
                        }
                    });
                } catch (Exception e) {
                    PENDING.remove(id); ATTACH_INFLIGHT.remove(id); ATTACH_FLUSHING.set(false);
                }
                MAIN.postDelayed(() -> {
                    if (PENDING.containsKey(id)) {
                        PENDING.remove(id); ATTACH_INFLIGHT.remove(id); ATTACH_FLUSHING.set(false);
                        MAIN.postDelayed(() -> flushAttachments(ctx), 1500);
                    }
                }, ACK_TIMEOUT);
            });
        }, "xz-quick-outbox").start();
    }

    private static String readSmall(File f) {
        if (f == null || !f.isFile() || f.length() > 8 * 1024 * 1024) return null;
        try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } catch (Exception e) { return null; }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}

package com.xuzika.app;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.Set;
import java.util.Locale;

/**
 * 本机系统朗读（2026-12-31，APK 专属）。
 *
 * WebView 里没有可靠的 speechSynthesis；MiniMax 又需要 Key / 音色 / 联网。
 * 这一份直接用 Android 自带 TextToSpeech：离线、免配置，给通话自动念、
 * 聊天小喇叭、电台朗读当兜底。一次只念一条，新的一句顶掉上一句；
 * 念完（或出错）回调页面的 xz:tts-done，由网页结束这一单。
 */
public final class XzTts {

    private static TextToSpeech engine;
    private static boolean ready = false;
    private static boolean failed = false;
    private static int seq = 0;
    private static Pending pending = null;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private static final String PREFS = "xzk_tts";
    private static Context appCtx;
    private static String pendingVoice = "";

    private static String prefVoice(Context ctx) {
        try { return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("voice", ""); }
        catch (Throwable e) { return ""; }
    }

    private static void applyVoice(String id) {
        if (engine == null || !ready) return;
        try {
            if (id == null || id.isEmpty()) {
                int r = engine.setLanguage(Locale.CHINA);
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) engine.setLanguage(Locale.getDefault());
                return;
            }
            Set<Voice> vs = engine.getVoices();
            if (vs != null) {
                for (Voice v : vs) {
                    if (v != null && id.equals(v.getName())) { engine.setVoice(v); return; }
                }
            }
            engine.setLanguage(Locale.CHINA);
        } catch (Throwable ignored) {}
    }

    /** 系统给出的可用音色（给设置面板下拉）；未就绪/无引擎返回 []。 */
    static String voices(Context ctx) {
        synchronized (XzTts.class) {
            init(ctx);
            if (!ready || engine == null) return "[]";
            try {
                Set<Voice> vs = engine.getVoices();
                JSONArray arr = new JSONArray();
                if (vs != null) {
                    int n = 0;
                    for (Voice v : vs) {
                        if (v == null || n >= 40) continue;
                        try {
                            JSONObject o = new JSONObject();
                            o.put("id", v.getName());
                            o.put("name", v.getName());
                            Locale l = v.getLocale();
                            o.put("lang", l == null ? "" : l.getDisplayName());
                            arr.put(o);
                            n++;
                        } catch (Throwable ignored) {}
                    }
                }
                return arr.toString();
            } catch (Throwable e) { return "[]"; }
        }
    }

    static void setVoice(Context ctx, String id) {
        final String v = id == null ? "" : id;
        if (ctx != null) {
            appCtx = ctx.getApplicationContext();
            try { appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("voice", v).apply(); } catch (Throwable ignored) {}
        }
        synchronized (XzTts.class) {
            pendingVoice = v;
            if (ready) MAIN.post(() -> applyVoice(v));
        }
    }

    private static final class Pending {
        final String text;
        final float rate;
        final Runnable done;
        final int id;
        Pending(String text, float rate, Runnable done, int id) {
            this.text = text; this.rate = rate; this.done = done; this.id = id;
        }
    }

    private XzTts() {}

    private static void init(Context ctx) {
        if (engine != null) return;
        try {
            Context app = ctx.getApplicationContext();
            appCtx = app;
            if (pendingVoice.isEmpty()) pendingVoice = prefVoice(app);
            engine = new TextToSpeech(app, status -> {
                synchronized (XzTts.class) {
                    ready = status == TextToSpeech.SUCCESS;
                    failed = !ready;
                    if (ready && engine != null) {
                        try {
                            int r = engine.setLanguage(Locale.CHINA);
                            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
                                engine.setLanguage(Locale.getDefault());
                            }
                            applyVoice(pendingVoice);
                            engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                                @Override public void onStart(String utteranceId) {}
                                @Override public void onDone(String utteranceId) { finish(utteranceId); }
                                @Override public void onError(String utteranceId) { finish(utteranceId); }
                                @Override public void onError(String utteranceId, int errorCode) { finish(utteranceId); }
                                /* 系统/其他 App 抢走音频焦点等外部停止：也要收尾，别让网页小喇叭一直停在「在念」 */
                                @Override public void onStop(String utteranceId, boolean interrupted) { finish(utteranceId); }
                            });
                            flushPending();
                            return;
                        } catch (Throwable ignored) {}
                    }
                    Pending p = pending;
                    pending = null;
                    if (p != null && p.done != null) {
                        try { MAIN.post(p.done); } catch (Throwable ignored2) {}
                    }
                }
            });
        } catch (Throwable e) {
            engine = null;
            ready = false;
            failed = true;
        }
    }

    /** 本机是否有可用的系统朗读引擎（TextToSpeech 构造失败时为 false）。 */
    static boolean available(Context ctx) {
        synchronized (XzTts.class) {
            init(ctx);
            return engine != null && !failed;
        }
    }

    /** 念一句；还没初始化好先记下，引擎起来后自动念。返回 false 表示空文本或引擎不存在。 */
    static boolean speak(Context ctx, String text, float rate, Runnable done) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty()) return false;
        synchronized (XzTts.class) {
            init(ctx);
            if (engine == null || failed) return false;
            float r = Math.max(0.5f, Math.min(2f, rate <= 0f ? 1f : rate));
            pending = new Pending(t, r, done, ++seq);
            if (ready) MAIN.post(XzTts::flushPending);
            return true;
        }
    }

    static void stop() {
        synchronized (XzTts.class) {
            seq++;
            pending = null;
            if (engine != null) {
                MAIN.post(() -> {
                    try { engine.stop(); } catch (Throwable ignored) {}
                });
            }
        }
    }

    private static void flushPending() {
        Pending p;
        TextToSpeech e;
        synchronized (XzTts.class) {
            p = pending;
            e = engine;
            if (p == null || e == null || !ready) return;
        }
        int r;
        try {
            e.setSpeechRate(p.rate);
            r = e.speak(p.text, TextToSpeech.QUEUE_FLUSH, null, "xz-" + p.id);
        } catch (Throwable ex) {
            r = TextToSpeech.ERROR;
        }
        if (r == TextToSpeech.ERROR) {
            Pending failed = null;
            synchronized (XzTts.class) {
                if (pending == p) { pending = null; failed = p; }
            }
            if (failed != null && failed.done != null) {
                try { failed.done.run(); } catch (Throwable ignored) {}
            }
        }
    }

    private static void finish(String utteranceId) {
        final Pending p;
        synchronized (XzTts.class) {
            Pending cur = pending;
            if (cur == null || utteranceId == null || !("xz-" + cur.id).equals(utteranceId)) return;
            pending = null;
            p = cur;
        }
        if (p.done != null) {
            try { MAIN.post(p.done); } catch (Throwable ignored) {}
        }
    }
}

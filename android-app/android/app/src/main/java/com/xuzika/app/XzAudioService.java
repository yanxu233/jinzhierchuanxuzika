package com.xuzika.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;


import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;

/**
 * 电台/环境音的后台原生播放 + 媒体会话（2026-12-31；2027-01-01 声景/朗读搬原生）。
 *
 * 网页电台只做调度：原生层负责真正的声景噪声（AudioTrack 实时合成）与朗读音频
 * （dataURL → 临时文件 → MediaPlayer），所以锁屏/切后台/熄屏时声音由前台媒体服务
 * 拿着 WakeLock 继续播，不再依赖 WebView 的 WebAudio 是否被系统冻住。
 * 通知/锁屏/系统媒体键仍走 MediaSession，回调网页 XZ.radioMediaCmd。
 */
public class XzAudioService extends Service {

    public static final String CHANNEL_ID = "xuzika_radio_media";
    static final int NOTIF_ID = 20261232;
    private static volatile XzAudioService inst;

    private String title = "电台";
    private String sub = "";
    private MediaSession session;
    private PowerManager.WakeLock wakeLock;

    /* 声景：原生噪声合成线程（单声道 44.1kHz） */
    private volatile boolean bedOn = false;
    private volatile String bedCh = "night";
    private volatile float bedLevel = 0.05f;
    private RadioSynth bedSynth = null;

    /* 朗读：dataURL 写缓存临时文件 → MediaPlayer（原生 TTS 仍走 XzTts，不在这里） */
    private MediaPlayer voicePlayer = null;
    private File voiceFile = null;

    /* ---------- 对网页暴露的入口 ---------- */

    static void update(Context ctx, String title, String sub) {
        try {
            Intent i = new Intent(ctx, XzAudioService.class);
            i.putExtra("title", title == null || title.isEmpty() ? "电台" : title);
            i.putExtra("sub", sub == null ? "" : sub);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Throwable ignored) {}
    }

    static void bedStart(Context ctx, String ch, float level) {
        try {
            Intent i = new Intent(ctx, XzAudioService.class);
            i.putExtra("bedCh", ch == null || ch.isEmpty() ? "night" : ch);
            i.putExtra("bedLevel", Math.max(0f, Math.min(0.5f, level)));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Throwable ignored) {}
    }

    static void bedLevel(Context ctx, float level) {
        try {
            Intent i = new Intent(ctx, XzAudioService.class);
            i.putExtra("bedLv", Math.max(0f, Math.min(0.5f, level)));
            ctx.startService(i);
        } catch (Throwable ignored) {}
    }

    static void bedStop(Context ctx) {
        try { ctx.startService(new Intent(ctx, XzAudioService.class).putExtra("bedStop", true)); }
        catch (Throwable ignored) {}
    }

    static void voicePlay(Context ctx, String dataUrl) {
        try {
            Intent i = new Intent(ctx, XzAudioService.class);
            i.putExtra("voiceUrl", dataUrl == null ? "" : dataUrl);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Throwable ignored) {}
    }

    static void voiceStop(Context ctx) {
        try { ctx.startService(new Intent(ctx, XzAudioService.class).putExtra("voiceStop", true)); }
        catch (Throwable ignored) {}
    }

    static void stop(Context ctx) {
        try { ctx.stopService(new Intent(ctx, XzAudioService.class)); } catch (Throwable ignored) {}
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(NOTIF_ID);
        } catch (Throwable ignored) {}
    }

    /* ---------- 通知 / 媒体会话 ---------- */

    private static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "电台播放", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("电台/环境音在后台播放时的控制条");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        } catch (Throwable ignored) {}
    }

    private PendingIntent cmdPi(String cmd, int code) {
        Intent i = new Intent(this, XzAudioService.class);
        i.putExtra("cmd", cmd);
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, code, i, f);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.setData(android.net.Uri.parse("xuzika://shortcut?route=radio"));
        int f = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 0, open, f);

        /* 平台 Notification.Builder 带 MediaStyle（项目没引 androidx.media，别用不存在的
           NotificationCompat.MediaStyle；2027-01-01 编译修复）。 */
        Notification.Builder b = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(title)
            .setContentText(sub.isEmpty() ? "正在播放" : sub)
            .setContentIntent(content)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(Notification.PRIORITY_LOW)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "上一句", cmdPi("prev", 940001)).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause, "暂停", cmdPi("pause", 940002)).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "下一句", cmdPi("next", 940003)).build());
        if (session != null) {
            b.setStyle(new Notification.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        }
        return b.build();
    }

    private boolean startFgCompat(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, n, 0);
            } else {
                startForeground(NOTIF_ID, n);
            }
            return true;
        } catch (Throwable e) {
            try { stopSelf(); } catch (Throwable ignored) {}
            return false;
        }
    }

    private void dispatch(String cmd) {
        try {
            String q = JSONObject.quote(cmd);
            XzBridge.eval("try{if(window.XZ&&XZ.radioMediaCmd)XZ.radioMediaCmd(" + q + ")}catch(e){}");
        } catch (Throwable ignored) {}
    }

    private void dispatchVoiceDone() {
        try { XzBridge.eval("try{document.dispatchEvent(new Event('xz:radio-voice-done'))}catch(e){}"); }
        catch (Throwable ignored) {}
    }

    @Override
    public void onCreate() {
        super.onCreate();
        inst = this;
        createChannel(this);
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "xuzika:radio");
        } catch (Throwable ignored) {}
        try {
            session = new MediaSession(this, "xuzika-radio");
            session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
            session.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { dispatch("play"); }
                @Override public void onPause() { dispatch("pause"); }
                @Override public void onStop() { dispatch("stop"); }
                @Override public void onSkipToNext() { dispatch("next"); }
                @Override public void onSkipToPrevious() { dispatch("prev"); }
            });
        } catch (Throwable ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String cmd = intent.getStringExtra("cmd");
            if (cmd != null && !cmd.isEmpty()) {
                dispatch(cmd);
                return START_NOT_STICKY;
            }
            String t = intent.getStringExtra("title");
            String s = intent.getStringExtra("sub");
            if (t != null && !t.isEmpty()) title = t;
            if (s != null) sub = s;
            if (intent.hasExtra("bedCh")) {
                bedCh = intent.getStringExtra("bedCh");
                bedLevel = intent.getFloatExtra("bedLevel", 0.05f);
                startBedSynth();
            }
            if (intent.hasExtra("bedLv")) {
                bedLevel = intent.getFloatExtra("bedLv", bedLevel);
                if (bedSynth != null) bedSynth.setGain(bedLevel);
            }
            if (intent.getBooleanExtra("bedStop", false)) stopBedSynth();
            if (intent.hasExtra("voiceUrl")) playVoiceUrl(intent.getStringExtra("voiceUrl"));
            if (intent.getBooleanExtra("voiceStop", false)) stopVoice();
        }
        boolean live = bedOn || voicePlayer != null || (intent != null &&
            (intent.hasExtra("title") || intent.hasExtra("sub") || intent.hasExtra("bedLv")));
        if (!live) { stopSelf(); return START_NOT_STICKY; }
        updateSessionState();
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!startFgCompat(n)) return START_NOT_STICKY;
        } else {
            try { startForeground(NOTIF_ID, n); } catch (Throwable ignored) {}
        }
        return START_STICKY;
    }

    private void updateSessionState() {
        try {
            if (session == null) return;
            MediaMetadata md = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, "序字卡电台")
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, sub)
                .build();
            session.setMetadata(md);
            session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .setState(PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
                .build());
            session.setActive(true);
        } catch (Throwable ignored) {}
    }

    private void refreshNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, buildNotification());
        } catch (Throwable ignored) {}
    }

    /* ---------- 原生声景合成 ---------- */

    private synchronized void startBedSynth() {
        stopBedSynth();
        bedOn = true;
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(10 * 60 * 1000L);
            }
        } catch (Throwable ignored) {}
        bedSynth = new RadioSynth(bedCh, bedLevel);
        bedSynth.start();
        refreshNotification();
    }

    private synchronized void stopBedSynth() {
        bedOn = false;
        RadioSynth s = bedSynth;
        bedSynth = null;
        if (s != null) {
            try { s.haltSynth(); } catch (Throwable ignored) {}
        }
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Throwable ignored) {}
    }

    /* 一页内层 Biquad（RBJ），与网页 WebAudio 那几条滤镜同参近似 */
    private static final class Biquad {
        private double b0, b1, b2, a1, a2;
        private double x1, x2, y1, y2;

        Biquad(int type, double fc, double q, double sr) {
            double w0 = 2 * Math.PI * fc / sr;
            double cw = Math.cos(w0), sw = Math.sin(w0);
            double alpha = sw / (2 * Math.max(0.01, q));
            double a0;
            if (type == 0) {
                b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2;
            } else if (type == 1) {
                b0 = alpha; b1 = 0; b2 = -alpha;
            } else {
                b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2;
            }
            a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
            b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
        }

        double process(double x) {
            double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            return y;
        }
    }

    private final class RadioSynth extends Thread {
        private final String ch;
        private volatile float targetGain;
        private volatile boolean run = true;
        private AudioTrack track;

        RadioSynth(String ch, float gain) { this.ch = ch == null ? "night" : ch; this.targetGain = gain; }

        void setGain(float g) { targetGain = Math.max(0f, Math.min(0.5f, g)); }

        void haltSynth() {
            run = false;
            try { interrupt(); } catch (Throwable ignored) {}
            try { if (track != null) { track.pause(); track.flush(); track.release(); } } catch (Throwable ignored) {}
            track = null;
        }

        @Override public void run() {
            final int sr = 44100;
            final int bufSamples = 1024;
            int minBuf = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
            int bufBytes = Math.max(minBuf, bufSamples * 4);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    track = new AudioTrack.Builder()
                        .setAudioAttributes(new android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build())
                        .setAudioFormat(new AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sr)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build())
                        .setBufferSizeInBytes(bufBytes)
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .build();
                } else {
                    track = new AudioTrack(AudioManager.STREAM_MUSIC, sr, AudioFormat.CHANNEL_OUT_MONO,
                        AudioFormat.ENCODING_PCM_16BIT, bufBytes, AudioTrack.MODE_STREAM);
                }
            } catch (Throwable e) { return; }
            if (track == null) return;
            try { track.play(); } catch (Throwable e) { return; }

            double[] layerG = new double[4];
            Biquad[] layerF = new Biquad[4];
            int nLayer = 0;
            double lfoFreq = 0, lfoDepth = 0;
            try {
                if ("rain".equals(ch)) {
                    layerF[0] = new Biquad(1, 1500, 0.6, sr); layerG[0] = 0.55;
                    layerF[1] = new Biquad(0, 520, 0.7, sr); layerG[1] = 0.35; nLayer = 2;
                } else if ("fire".equals(ch)) {
                    layerF[0] = new Biquad(0, 380, 0.8, sr); layerG[0] = 0.7;
                    layerF[1] = new Biquad(1, 1100, 1.5, sr); layerG[1] = 0.16; nLayer = 2;
                } else if ("sea".equals(ch)) {
                    layerF[0] = new Biquad(0, 620, 0.5, sr); layerG[0] = 0.62;
                    layerF[1] = new Biquad(1, 1800, 0.8, sr); layerG[1] = 0.06; nLayer = 2;
                    lfoFreq = 0.085; lfoDepth = 0.38;
                } else if ("dawn".equals(ch)) {
                    layerF[0] = new Biquad(1, 950, 0.7, sr); layerG[0] = 0.32;
                    layerF[1] = new Biquad(2, 2400, 0.6, sr); layerG[1] = 0.06; nLayer = 2;
                } else if ("whisper".equals(ch)) {
                    layerF[0] = new Biquad(0, 300, 0.7, sr); layerG[0] = 0.55; nLayer = 1;
                    lfoFreq = 0.07; lfoDepth = 0.14;
                } else {
                    layerF[0] = new Biquad(0, 250, 0.7, sr); layerG[0] = 0.7; nLayer = 1;
                    lfoFreq = 0.05; lfoDepth = 0.14;
                }
            } catch (Throwable e) { nLayer = 0; }

            short[] pcm = new short[bufSamples];
            double lastLp = 0;
            double t = 0;
            double dt = 1.0 / sr;
            java.util.Random rnd = new java.util.Random();
            while (run) {
                for (int i = 0; i < bufSamples; i++) {
                    double w = rnd.nextDouble() * 2 - 1;
                    lastLp = (lastLp + 0.03 * w) / 1.03;
                    double src = lastLp * 2.6;
                    double mix = 0;
                    for (int l = 0; l < nLayer; l++) {
                        mix += layerF[l].process(src) * layerG[l];
                    }
                    double mod = 1 + (lfoDepth > 0 ? lfoDepth * Math.sin(2 * Math.PI * lfoFreq * t) : 0);
                    /* 网页 master gain 是 WebAudio 增益（bedTarget 约 0.05），这里换算到 PCM 振幅量级 */
                    double v = mix * mod * targetGain * 18.0;
                    if (v > 1.0) v = 1.0;
                    if (v < -1.0) v = -1.0;
                    pcm[i] = (short) (v * 32767.0);
                    t += dt;
                }
                try {
                    int wrote = track.write(pcm, 0, bufSamples);
                    if (wrote < 0) break;
                } catch (Throwable e) { break; }
            }
            try { if (track != null) { track.stop(); track.release(); } } catch (Throwable ignored) {}
            track = null;
        }
    }

    /* ---------- 朗读音频（原生 MediaPlayer） ---------- */

    private synchronized void playVoiceUrl(String url) {
        stopVoice();
        if (url == null || url.isEmpty()) { dispatchVoiceDone(); return; }
        try {
            if (!url.startsWith("data:audio")) {
                /* 非 dataURL（极少）：交回网页放，这里立刻报完成。 */
                dispatchVoiceDone();
                return;
            }
            int comma = url.indexOf(',');
            if (comma < 0) { dispatchVoiceDone(); return; }
            String meta = url.substring(5, comma);
            String b64 = url.substring(comma + 1);
            byte[] bytes = meta.contains("base64")
                ? Base64.decode(b64, Base64.DEFAULT)
                : b64.getBytes("UTF-8");
            File dir = new File(getCacheDir(), "radio-voice");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, "v_" + System.currentTimeMillis() + ".dat");
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(bytes); }
            voiceFile = f;
            final MediaPlayer mp = new MediaPlayer();
            voicePlayer = mp;
            mp.setAudioStreamType(AudioManager.STREAM_MUSIC);
            mp.setDataSource(f.getAbsolutePath());
            mp.setOnCompletionListener(p -> {
                synchronized (XzAudioService.this) { stopVoice(); }
                dispatchVoiceDone();
            });
            mp.setOnErrorListener((p, what, extra) -> {
                synchronized (XzAudioService.this) { stopVoice(); }
                dispatchVoiceDone();
                return true;
            });
            mp.prepare();
            mp.start();
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            } catch (Throwable ignored) {}
        } catch (Throwable e) {
            stopVoice();
            dispatchVoiceDone();
        }
    }

    private synchronized void stopVoice() {
        MediaPlayer mp = voicePlayer;
        voicePlayer = null;
        if (mp != null) {
            try { if (mp.isPlaying()) mp.stop(); } catch (Throwable ignored) {}
            try { mp.release(); } catch (Throwable ignored) {}
        }
        if (voiceFile != null) {
            try { //noinspection ResultOfMethodCallIgnored
                voiceFile.delete();
            } catch (Throwable ignored) {}
            voiceFile = null;
        }
    }

    @Override
    public void onDestroy() {
        inst = null;
        stopBedSynth();
        stopVoice();
        try { if (session != null) { session.setActive(false); session.release(); } } catch (Throwable ignored) {}
        session = null;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(NOTIF_ID);
        } catch (Throwable ignored) {}
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}

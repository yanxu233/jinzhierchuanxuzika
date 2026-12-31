package com.xuzika.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 桌面小组件：固定一位联系人，显示 TA 最近一句 + 未读徽标 + 「回」。
 * 网页按 cid 推 payload；绑定关系记 bind_<widgetId>，不随当前聊天变化。
 */
public class XzWidgetProvider extends AppWidgetProvider {

    private static final String PREFS = "xzk_widget";
    private static final String KEY_PAYLOAD = "payload";
    private static final String KEY_CONTACTS = "contacts";
    private static final String BIND_PREFIX = "bind_";
    private static final String PAYLOAD_PREFIX = "payload_";
    private static final int BIG_MIN_DP = 250;

    static void save(Context ctx, String json) {
        SharedPreferences p = prefs(ctx);
        String cid = "";
        String contacts = "[]";
        try {
            JSONObject o = new JSONObject(json);
            cid = o.optString("cid", "");
            JSONArray arr = o.optJSONArray("contacts");
            if (arr != null) contacts = arr.toString();
        } catch (Exception ignored) {}
        SharedPreferences.Editor e = p.edit().putString(KEY_PAYLOAD, json).putString(KEY_CONTACTS, contacts);
        if (!cid.isEmpty()) e.putString(PAYLOAD_PREFIX + cid, json);
        e.apply();
        push(ctx);
    }

    static void push(Context ctx) {
        Context app = ctx.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(app);
        if (mgr == null) return;
        int[] ids = mgr.getAppWidgetIds(new ComponentName(app, XzWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        SharedPreferences p = prefs(app);
        String legacy = p.getString(KEY_PAYLOAD, "");
        for (int id : ids) {
            /* 一个小组件在推送途中被删掉时，updateAppWidget 会抛 IllegalArgumentException；
               这是系统回调（onUpdate/onEnabled）里跑的，抛出去就是整个 App 崩。
               按 id 逐个兜住，坏一个不影响别的。 */
            try {
                String cid = p.getString(BIND_PREFIX + id, "");
                if (cid.isEmpty()) cid = payloadCid(legacy);
                String payload = cid.isEmpty() ? legacy : p.getString(PAYLOAD_PREFIX + cid, legacy);
                boolean big = false;
                try {
                    Bundle opts = mgr.getAppWidgetOptions(id);
                    if (opts != null) big = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) >= BIG_MIN_DP;
                } catch (Exception ignored) {}
                RemoteViews rv = build(app, payload, big, id, cid);
                if (rv != null) mgr.updateAppWidget(id, rv);
            } catch (Throwable e) {
                XzLog.mark("widget.push id=" + id + " 异常: " + e);
            }
        }
    }

    private static RemoteViews build(Context ctx, String json, boolean big, int widgetId, String boundCid) {
        String name = "序字卡", last = "TA 回话时会通知你", cid = boundCid == null ? "" : boundCid, avatar = "";
        String[] lines = new String[0];
        int unread = 0;
        boolean night = false;
        try {
            JSONObject o = new JSONObject(json == null ? "" : json);
            name = o.optString("name", name);
            last = o.optString("last", last);
            unread = o.optInt("unread", 0);
            night = o.optBoolean("night", false);
            String payloadCid = o.optString("cid", "");
            if (!payloadCid.isEmpty()) cid = payloadCid;
            avatar = o.optString("avatar", "");
            JSONArray arr = o.optJSONArray("lines");
            if (arr != null) {
                lines = new String[Math.min(3, arr.length())];
                for (int i = 0; i < lines.length; i++) lines[i] = arr.optString(i, "");
            }
        } catch (Exception ignored) {}
        if (name == null || name.isEmpty()) name = "序字卡";
        if (last == null || last.isEmpty()) last = "TA 回话时会通知你";

        RemoteViews rv = new RemoteViews(ctx.getPackageName(), big ? R.layout.widget_chat_big : R.layout.widget_chat);
        rv.setTextViewText(R.id.widget_name, name);
        rv.setTextViewText(R.id.widget_last, last);
        rv.setInt(R.id.widget_root, "setBackgroundResource", night ? R.drawable.widget_bg_night : R.drawable.widget_bg_day);
        rv.setTextColor(R.id.widget_name, night ? 0xFFEDEDED : 0xFF202020);
        rv.setTextColor(R.id.widget_last, night ? 0xFFA8A8A8 : 0xFF6B6B6B);
        setAvatar(rv, name, avatar, night);
        if (unread > 0) {
            rv.setViewVisibility(R.id.widget_badge, View.VISIBLE);
            rv.setTextViewText(R.id.widget_badge, unread > 99 ? "99+" : String.valueOf(unread));
        } else rv.setViewVisibility(R.id.widget_badge, View.GONE);
        if (big) {
            setLine(rv, R.id.widget_line2, lines.length > 0 ? lines[0] : "", night);
            setLine(rv, R.id.widget_line3, lines.length > 1 ? lines[1] : "", night);
        }

        int code = 700000 + widgetId * 37 + (cid == null ? 0 : (cid.hashCode() & 0x7fffffff) % 90000);
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (cid != null && !cid.isEmpty()) open.putExtra(XzNotifier.EXTRA_CID, cid);
        rv.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(ctx, code, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        Intent reply = new Intent(ctx, QuickReplyActivity.class);
        reply.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        reply.putExtra(QuickReplyActivity.EXTRA_CID, cid == null ? "" : cid);
        reply.putExtra(QuickReplyActivity.EXTRA_NAME, name);
        reply.putExtra(QuickReplyActivity.EXTRA_LAST, last);
        reply.putExtra(QuickReplyActivity.EXTRA_NIGHT, night);
        rv.setOnClickPendingIntent(R.id.widget_reply, PendingIntent.getActivity(ctx, code + 1, reply,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        /* 2026-12-31：小组件再加「窗」（不开主界面直接起悬浮小窗）与「拍」（拍一拍）。 */
        boolean hasCid = cid != null && !cid.isEmpty();
        rv.setViewVisibility(R.id.widget_float, hasCid ? View.VISIBLE : View.GONE);
        rv.setViewVisibility(R.id.widget_poke, hasCid ? View.VISIBLE : View.GONE);
        if (hasCid) {
            int brFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) brFlags |= PendingIntent.FLAG_IMMUTABLE;
            Intent fl = new Intent(ctx, XzQuickActionReceiver.class);
            fl.setAction("com.xuzika.app.QUICK_ACTION");
            fl.putExtra(XzNotifier.EXTRA_CID, cid);
            fl.putExtra(XzNotifier.EXTRA_NID, 0);
            fl.putExtra(XzNotifier.EXTRA_OP, XzNotifier.OP_FLOAT);
            rv.setOnClickPendingIntent(R.id.widget_float, PendingIntent.getBroadcast(ctx, code + 2, fl, brFlags));
            Intent pk = new Intent(ctx, XzQuickActionReceiver.class);
            pk.setAction("com.xuzika.app.QUICK_ACTION");
            pk.putExtra(XzNotifier.EXTRA_CID, cid);
            pk.putExtra(XzNotifier.EXTRA_NID, 0);
            pk.putExtra(XzNotifier.EXTRA_OP, XzNotifier.OP_POKE);
            rv.setOnClickPendingIntent(R.id.widget_poke, PendingIntent.getBroadcast(ctx, code + 3, pk, brFlags));
        }
        return rv;
    }

    static String contactIndex(Context ctx) { return prefs(ctx).getString(KEY_CONTACTS, "[]"); }

    /** 清除全部数据（2026-12-24 红米 K70）：把原生 prefs 里缓存的旧联系人头像、
        最后一句与联系人索引一起擦掉，并刷新桌面小组件回到默认占位。 */
    static void clear(Context ctx) {
        try {
            SharedPreferences p = prefs(ctx);
            SharedPreferences.Editor e = p.edit();
            e.remove(KEY_PAYLOAD).remove(KEY_CONTACTS);
            for (String k : new java.util.HashSet<>(p.getAll().keySet())) {
                if (k.startsWith(PAYLOAD_PREFIX)) e.remove(k);
            }
            e.apply();
        } catch (Throwable ignored) {}
        try { push(ctx); } catch (Throwable ignored) {}
    }
    /* 2026-12-01：删掉没人调的 payloadFor(ctx, cid)。小组件的正文由 push() 自己读
       PAYLOAD_PREFIX，外面没有第二个读口；留着容易被当成「小组件可以按 cid 取正文」的 API。 */
    static void bind(Context ctx, int widgetId, String cid) {
        prefs(ctx).edit().putString(BIND_PREFIX + widgetId, cid == null ? "" : cid).apply();
        push(ctx);
    }

    private static String payloadCid(String json) {
        try { return new JSONObject(json).optString("cid", ""); } catch (Exception e) { return ""; }
    }

    private static void setAvatar(RemoteViews rv, String name, String data, boolean night) {
        /* 头像可能是相册原图（几千万像素），小组件只显示 36dp，统一按 144px 采样解。 */
        Bitmap bmp = XzBitmap.decodeDataUrl(data, 144);
        if (bmp != null) {
            rv.setViewVisibility(R.id.widget_avatar_txt, View.GONE);
            rv.setViewVisibility(R.id.widget_avatar_img, View.VISIBLE);
            rv.setImageViewBitmap(R.id.widget_avatar_img, circle(bmp));
            return;
        }
        rv.setViewVisibility(R.id.widget_avatar_img, View.GONE);
        rv.setViewVisibility(R.id.widget_avatar_txt, View.VISIBLE);
        rv.setTextViewText(R.id.widget_avatar_txt, name == null || name.isEmpty() ? "序" : name.substring(0, 1));
        rv.setTextColor(R.id.widget_avatar_txt, night ? 0xFFEDEDED : 0xFF202020);
    }

    private static Bitmap circle(Bitmap src) {
        int size = Math.max(1, Math.min(src.getWidth(), src.getHeight()));
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint);
        paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
        Bitmap scaled = Bitmap.createScaledBitmap(src, size, size, true);
        canvas.drawBitmap(scaled, null, new Rect(0, 0, size, size), paint);
        if (scaled != src) scaled.recycle();
        return out;
    }

    private static void setLine(RemoteViews rv, int id, String text, boolean night) {
        if (text == null || text.isEmpty()) { rv.setViewVisibility(id, View.GONE); return; }
        rv.setViewVisibility(id, View.VISIBLE);
        rv.setTextViewText(id, text);
        rv.setTextColor(id, night ? 0xFF9A9A9A : 0xFF8A8A8A);
    }

    @Override public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) { push(context); }
    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager mgr, int id, Bundle opts) { push(context); }
    @Override public void onEnabled(Context context) { push(context); }
    @Override public void onDeleted(Context context, int[] ids) {
        SharedPreferences p = prefs(context);
        SharedPreferences.Editor e = p.edit();
        for (int id : ids) e.remove(BIND_PREFIX + id);
        e.apply();
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}

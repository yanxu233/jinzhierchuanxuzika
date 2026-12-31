package com.xuzika.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/**
 * 下拉控制中心的「序字卡 · 回一句」磁贴（2026-12-31，APK 专属）。
 *
 * 点一下直接开 QuickReplyActivity 的半透明回话卡，回给最近推上来的那一位
 * （XzKeepAliveService 的 bar 信息由网页 apkKeepBarSync 推；没有就退回主界面）。
 * 不打开整页 App，也不依赖网页还在前台。
 */
public class XzQuickTileService extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        paint();
    }

    @Override
    public void onTileAdded() {
        super.onTileAdded();
        paint();
    }

    private void paint() {
        try {
            Tile tile = getQsTile();
            if (tile == null) return;
            String name = XzKeepAliveService.barName(this);
            tile.setLabel(name == null || name.isEmpty() ? "回一句" : "回给 " + name);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.setSubtitle("序字卡");
            }
            tile.setState(Tile.STATE_INACTIVE);
            tile.updateTile();
        } catch (Throwable ignored) {}
    }

    @Override
    public void onClick() {
        super.onClick();
        try {
            String cid = XzKeepAliveService.barCid(this);
            String name = XzKeepAliveService.barName(this);
            String last = XzKeepAliveService.barLast(this);
            boolean night = XzKeepAliveService.barNight(this);
            Intent i;
            if (cid != null && !cid.isEmpty()) {
                i = new Intent(this, QuickReplyActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                i.putExtra(QuickReplyActivity.EXTRA_CID, cid);
                i.putExtra(QuickReplyActivity.EXTRA_NAME, name == null ? "" : name);
                i.putExtra(QuickReplyActivity.EXTRA_LAST, last == null ? "" : last);
                i.putExtra(QuickReplyActivity.EXTRA_NIGHT, night);
            } else {
                i = new Intent(this, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                PendingIntent pi = PendingIntent.getActivity(this, 930001, i,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                startActivityAndCollapse(pi);
            } else {
                startActivityAndCollapse(i);
            }
        } catch (Throwable ignored) {}
    }
}

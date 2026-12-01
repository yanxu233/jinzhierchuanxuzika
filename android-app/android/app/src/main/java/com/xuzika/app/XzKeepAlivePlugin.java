package com.xuzika.app;

import android.content.Context;

import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * JS 侧用的保活开关：XZ.native.keepStart() / keepStop() / keepState()。
 * 只做三件事——记意图、起/停 Service、报真实状态；通知内容不经过这里。
 *
 * 2026-11-30：插件方法跑在 CapacitorPlugins 线程，起服务与读状态都挪到主线程；
 * 且不再无条件回 {running:true}——startForegroundService 是异步的，真实值以
 * isRunning() 事后回读为准（网页 native.js 会再探一次）。
 */
@CapacitorPlugin(name = "XzKeepAlive")
public class XzKeepAlivePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        main(() -> {
            try {
                Context ctx = ctx();
                if (ctx != null) {
                    XzKeepAliveService.setWanted(ctx, true);
                    XzKeepAliveService.start(ctx);
                }
            } catch (Exception ignored) {}
            resolve(call, Boolean.TRUE);
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main(() -> {
            try {
                Context ctx = ctx();
                if (ctx != null) {
                    XzKeepAliveService.setWanted(ctx, false);
                    XzKeepAliveService.stop(ctx);
                }
            } catch (Exception ignored) {}
            resolve(call, Boolean.FALSE);
        });
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        main(() -> resolve(call, null));
    }

    private Context ctx() {
        Context c = getContext();
        if (c == null && getActivity() != null) c = getActivity();
        return c;
    }

    private void main(Runnable r) {
        Bridge b = getBridge();
        if (b != null) b.executeOnMainThread(r);
        else if (getActivity() != null) getActivity().runOnUiThread(r);
        else r.run();
    }

    private void resolve(PluginCall call, Boolean wanted) {
        JSObject o = new JSObject();
        o.put("running", XzKeepAliveService.running);
        Context ctx = ctx();
        o.put("wanted", wanted != null ? wanted.booleanValue()
                : (ctx != null && XzKeepAliveService.isWanted(ctx)));
        call.resolve(o);
    }
}

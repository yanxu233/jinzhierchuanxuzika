package com.xuzika.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * JS 侧用的保活开关：XZ.native.keepStart() / keepStop() / keepState()。
 * 只做三件事——起 Service、停 Service、报状态；通知内容不经过这里。
 */
@CapacitorPlugin(name = "XzKeepAlive")
public class XzKeepAlivePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        XzKeepAliveService.start(getContext());
        call.resolve(new JSObject().put("running", true));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        XzKeepAliveService.stop(getContext());
        call.resolve(new JSObject().put("running", false));
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        call.resolve(new JSObject().put("running", XzKeepAliveService.running));
    }
}

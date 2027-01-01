# 序字卡 R8 keep 规则（2027-01-01 开 minifyEnabled / shrinkResources 时补）
#
# 三类反射口必须原样保住，其余 Capacitor/AndroidX 里用不到的类交给 R8 裁：
#   1. 网页侧按名字调的 @JavascriptInterface 方法（XZAndroid / XZFloatNative / XZBack）；
#   2. capacitor.plugins.json 里按类名反射加载的本地通知插件（Class.forName）；
#   3. Capacitor 按 @PluginMethod 注解反射调用的插件方法（含本仓自写的 XzKeepAlivePlugin）。
# 报错/诊断栈也要能看懂：保留源文件名与行号。

-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault

# 本仓壳代码（含 MainActivity / 浮窗 / 保活 / 通知 / 桥）整体不裁不改名：
# 入口多由系统或 WebView 按名字找，裁省不了多少，误裁代价大。
-keep class com.xuzika.app.** { *; }

# Capacitor 本体与插件：插件清单是字符串类名，方法多按注解反射。
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep class com.cordova.** { *; }

# WebView 的 JS 桥方法（框架按名反射调用，缺一个就静默失效）。
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Capacitor 插件方法注解（运行时按注解找方法）。
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}

# Capacitor 插件清单对应的插件类（字符串类名，Class.forName 找不到会静默跳过）。
-keep class * extends com.getcapacitor.Plugin { *; }

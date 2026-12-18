package com.xuzika.app;

import android.content.Context;
import android.util.AttributeSet;
import android.view.KeyEvent;
import android.webkit.WebView;

import com.getcapacitor.CapacitorWebView;

import org.json.JSONObject;

/* ---------- 主 WebView：拆掉 Capacitor 那条「字往末尾追」的注入（2026-12-04） ----------
   用户（第六轮，APK 与手机网页都报过）：「输入栏里输入文字会强制显示到最末」
   ＋「无法自由粘贴文字，只能粘贴一行的内容，多的字都无法粘贴」。

   先记两条并排的事实（先量后改，别混为一谈）：
   ① 输入法管线被顶掉。capacitor.config.json 里 `android.captureInput: true` 让
      CapacitorWebView.onCreateInputConnection() 返回一枚
      `new BaseInputConnection(this, false)`——`this` 是 WebView（不是 TextView，
      getEditable() 恒 null），Chromium 自己的 ImeAdapter 与「光标在哪」的回报
      整个不在场。输入法拿不到插入点，只能把字往它以为的末尾送。
      ⇒ 修在**配置**上：captureInput 改 false（仓里两份都改了：android-app/capacitor.config.json
        与 android/app/src/main/assets/capacitor.config.json）。⚠ 别把它改回 true：
        Capacitor 自己的注释写着「This enables a simpler keyboard which may have some
        limitations」——对聊天站来说那条「简化键盘」就是把编辑管线的账全丢了。
   ② 多字符输入被本仓外的 Java 追加到末尾。CapacitorWebView.dispatchKeyEvent() 对
      ACTION_MULTIPLE（硬件键盘 / 扫码枪 / 部分输入法与 `adb shell input text` 发多字符
      就是这一种）直接执行一段拼出来的 JS：
          document.activeElement.value = document.activeElement.value + '…';
      · 它**不看光标**，永远是「旧串 ＋ 新串」——插在中间也落到最末；
      · 拼进 JS 的字符串**没有转义**：粘进来的那段只要带换行、单引号、反斜杠，
        整句 JS 当场语法错误 ⇒ 一个字都进不去。这正是「只能粘一行的内容，
        多的字都无法粘贴」——多行剪贴板必带 \n。
      又因为 value 的 setter 在 contenteditable 那只 .ce-box 上是整串替换
      （js/input-ce.js 的 setText → textContent），12-03 那次 ce 化也照样落在末尾。

   所以这一层只做一件事：ACTION_MULTIPLE 不再交给父类做「value 拼接」，
   换成一次**按光标插入**的 JS —— 走网页已经验过的 XZ.pasteInto（input/textarea
   与 .ce-box 两支都认，换行原样、尊重 maxlength、落完把光标放到插入段之后），
   文本用 JSONObject.quote 转义，换行/引号/反斜杠都不再是语法问题。
   ⚠ 换行与引号**必须**走 quote：手拼字符串就是上面那条老病。
   ⚠ 页面还没起来（XZ 未挂）时返回 0，这段字就丢了——这只发生在冷启动前的硬件
    键盘/扫码枪上，比把错字塞进去强。
   ⚠ 这个类靠 res/layout/capacitor_bridge_layout_main.xml（本仓覆盖库里的同名布局）
    才挂得上；布局里那枚 id 必须仍叫 webview（Bridge 按 id 找它）。 */
public class XzWebView extends CapacitorWebView {

    public XzWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    /* ---------- 长按不再让 WebView 抢去起「选择态」（2026-12-09） ----------
       用户（小米 13 / 红米 K80 Pro APK）：「长按气泡没有引用，浏览器里可以」。
       真因：网页给 `.msg` 写了 -webkit-user-select:none / -webkit-touch-callout:none，
       Chrome 认；**Android WebView 的长按选择态不看这两条**——按住 500ms 先起
       系统选词/复制条，还会派 pointercancel 把站内那条「复制 / 引用 / 撤回 / 删除」
       菜单当场掐断（view-chuanxun 的 holdPress 在 pointercancel 时回滚）。
       于是 APK 里只剩系统菜单，没有「引用」。

       这里只吞**非编辑区**的原生长按：EDIT_TEXT_TYPE 交回系统（输入框长按粘贴条
       照旧），图片/链接/普通文字一律返回 true 吞掉系统选择态。网页自己的 500ms
       长按菜单走 pointer 事件，不受影响；编辑框另有全站长按「粘贴」兜底
       （core.js 的 XZ.holdPress）。
       ⚠ 别改成「全部返回 true」：那会把输入框的原生粘贴条一起关掉。 */
    public static void tameLongPress(WebView wv) {
        if (wv == null) return;
        wv.setOnLongClickListener(v -> {
            if (!(v instanceof WebView)) return true;
            WebView.HitTestResult hit = ((WebView) v).getHitTestResult();
            int type = hit == null ? WebView.HitTestResult.UNKNOWN_TYPE : hit.getType();
            return type != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null && event.getAction() == KeyEvent.ACTION_MULTIPLE) {
            String chars = event.getCharacters();
            if (chars != null && chars.length() > 0) {
                enterTextAtCaret(chars);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    /* 把一段纯文本落到页面上「当前聚焦的那只可编辑框」的光标处。
       用网页自己的 XZ.pasteInto（core.js）：它认得 INPUT/TEXTAREA，
       也认得 contenteditable 的 .ce-box（js/input-ce.js 的 XZ.ceInsert）。 */
    private void enterTextAtCaret(String text) {
        String js = "(function(){try{"
            + "var a=document.activeElement;"
            + "if(!a||!window.XZ||typeof XZ.pasteInto!=='function')return 0;"
            + "return XZ.pasteInto(a," + JSONObject.quote(text) + ")?1:0;"
            + "}catch(e){return 0}})()";
        try {
            evaluateJavascript(js, null);
        } catch (Throwable ignored) {
            /* WebView 正在销毁（切页/退出）时个别 ROM 会抛：这一笔就算了。 */
        }
    }
}

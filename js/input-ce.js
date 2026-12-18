/* ===========================================================
   序字卡 · 聊天输入框 contenteditable 化（Android）
   ------------------------------------------------------------
   用户（2026-12-03 第七轮）：「输入栏里还是无法粘贴消息，并且文字强制显示
   在最末，无法自由输入」——「帮我参考言字卡的输入栏输入文字修复」。

   言字卡那边（js/input-ce.js，BUGS #418/#596）在 Android 上把文本类输入框
   整个换成 .ce-box（contenteditable div），原 input 退成 1px 幽灵，value／
   选区三件／事件全由代理打通 ⇒ 业务代码零改动。那边真机验过：**屏上这只框
   的编辑与光标由内核自己管**，没有「value 被我们改写 → 平台把插入点甩到末尾」
   这条病。

   序字卡为什么也走这条：`#cxInput` 是 textarea，我们在 core.js 里叠了
   keepCaret / fixAppend / beforeinput 纠位 / composeStartPos 一整套「猜平台
   把光标甩到哪」的兜底（2026-11-28 ～ 12-03，用户报过五轮）。这套在部分 ROM
   上互相打架——纠位把字搬回来了、输入法记的插入点还在末尾；下一次落字又追加，
   读作「怎么点中间，字都跑到最末」。contenteditable 里没有 value 这条可被
   整串替换的账，选区就是 DOM 里的真账，那些兜底对它一律不进场（core.js 的
   field() 只认 INPUT/TEXTAREA）。

   本文件只做四件事（**不**是全站换血，只给聊天底栏与半屏写作两只框用）：
     ① XZ.ceify(el, cls)：textarea/input → 可见的 .ce-box ＋ 幽灵锚点；
        幽灵的 value／placeholder／selectionStart／selectionEnd／
        setSelectionRange／select／focus／blur 全部代理到框上；
     ② XZ.ceBoxOf(el)：幽灵 → 可见框（没转过返回 null）；XZ.ceInsert(box, text)
        把一段纯文本插到当前光标处（换行原样保留，粘贴的唯一下游）；
     ③ 框上的 paste 事件：clipboardData 里有 text/plain 就 preventDefault，
        自己插（避免粘进一堆 HTML）；没有就放原生那条路；
     ④ Enter 的换行统一落成文本 \n（beforeinput 的 insertParagraph /
        insertLineBreak），这样 value 的取法与真 textarea 完全一致。
   ⚠ 桌面**不转**（原生 textarea 的撤销/占位/输入法更稳）。
   ⚠ 2026-12-04：**iOS 也转**（用户 iPhone 15 Pro Max · Edge 加到主屏：
    「键盘上方有浏览器自带的密码白条没有隐藏」）。那条白条是 WebKit 的 AutoFill
    配件条，只挂在 input/textarea 这类**表单控件**上；`autocomplete=off` 在 iOS 上
    压不住它（v251 在安卓 Chrome 上验过 type=search，iOS 不吃这一套），
    contenteditable 不是表单控件，AutoFill 不会跟上来——这是网页侧唯一能收掉它的路。
    转换后 `#cxInput` 仍是 1px 幽灵，value／选区／focus 全代理，业务代码零改动。
    ⚠ 真机上要退回原生框：地址后加 `?ceoff=1`（本页有效，不改存档）。
   ⚠ 事件不往幽灵上转发：聊天页的监听器全部挂「可见框」，由 view-chuanxun 那边
     取 XZ.ceify 的返回值。别在别处再给 #cxInput 挂 input/keydown 监听——不会响。
   ⚠ 不要试图在框上再调 el.value = ... 来「修光标」：赋值就是整串替换，
     正是这本文件要消掉的那条病。
   ⚠ 2026-12-04（第八轮 · iQOO Neo7「输入栏里输入文字不显示，一片空白」）：转换之后还有
     一头没管——**焦点被内核留在 1px 幽灵上**。幽灵是货真价实的原生 textarea，输入法
     照样对它开，字全打进它自己那一本原生 value（代理口读不到、屏上看不见）⇒ 框里一片空白。
     补的三件（nativeValOf/nativeValSet、handover、rescue）与四道入口（代理的 inp.focus、
     模块末尾的 document focusin、幽灵的 input/compositionend/blur）见下方「幽灵持焦」段。
   =========================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var XZ = window.XZ || (window.XZ = {});

  /* 没转也能问：桌面/iOS 上恒 null，调用点不必分平台写两支。 */
  XZ.ceBoxOf = function (el) { return (el && el.__ceBox) || null; };

  var FORCE = /[?&]ceon=1(&|$)/.test(String(location.search || ''));
  /* 2026-12-04：真机上要退回原生框的出口（iOS 转换后万一起见）。 */
  var OFF = /[?&]ceoff=1(&|$)/.test(String(location.search || ''));
  var UA = navigator.userAgent || '';
  var ANDROID = /Android/i.test(UA);
  /* iOS / iPadOS 15+：iPhone/iPad 直说，iPadOS 的桌面版 UA 靠「Mac + 多点触控」认。
     ⚠ 别用 /Macintosh/ 就当 iOS——桌上那台 Mac 的 Safari 不该转。 */
  var IOS = /iPhone|iPad|iPod/i.test(UA) ||
    (/Macintosh/i.test(UA) && Number(navigator.maxTouchPoints) > 1);
  if ((!ANDROID && !IOS && !FORCE) || OFF) {
    XZ.ceify = function () { return null; };
    return;
  }
  if (typeof HTMLInputElement === 'undefined' || typeof HTMLTextAreaElement === 'undefined') {
    XZ.ceify = function () { return null; };
    return;
  }

  XZ.ceOn = true;

  /* ===================== 幽灵持焦：字打进了一只看不见的框（2026-12-04 第八轮） =====================
     用户（iQOO Neo7 · APK）：「输入栏里输入文字不显示，一片空白」＋「其他设备型号也有出现」。
     先认形状：键盘起来了、屏上那只框一个字都不出。这正是参考项目（言字卡 BUGS #596，
     红米 K70E · Edge 那一例）报过的同一形——**焦点被内核留在了 1px 幽灵上**。
     幽灵是货真价实的原生 textarea（只是 opacity:0、1px、移出视野），输入法照样对它开：
     字全打进**它自己那一本原生 value**。而 value 已经被我们代理成「读可见框的文本」，
     那一本从代理口永远读不到 ⇒ 屏上就是一片空白（不是「跑到末尾」，是压根没进可见框）。
     什么路径会把焦点落上去：Activity/页面重载后内核恢复焦点、label 点击、系统输入法重新
     接管这类「不是我们调 focus()」的聚焦。三条措施，全部只作用于**我们转换过的那两枚**：
       · nativeValOf / nativeValSet：绕过代理读写幽灵那一本（描述符要在装代理之前抓）；
       · handover：把焦点交到可见框，**并复核落点**（有的内核把「focusin 里再 focus」
         整发吞掉，按了不等于送到了）；没落上就把幽灵原生摘下来再交一次，上限三发；
       · rescue：真落不回去时，把已经打进幽灵的字捞回可见框——字不丢比谁持焦重要。
     ⚠ 正常链路一次都不会进：幽灵那一本平时恒空（转换那一刻、每次写 value、每次搬完都清零），
       rescue 的第一道闸就是「那一本有没有字」。
     ⚠ 别把这几条改成「全局扫描／把站里所有输入框都转一遍」：桌面、iOS 与别的页面的原生框
       本来就是好的，一次覆盖式改动就是「修一处、别的机型冒另一处」的来路。 */
  var VAL_DESC = {};
  try { VAL_DESC.INPUT = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); } catch (e) {}
  try { VAL_DESC.TEXTAREA = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value'); } catch (e) {}
  function nativeValOf(el) {
    var d = el && VAL_DESC[el.tagName];
    try { return d && d.get ? String(d.get.call(el) || '') : ''; } catch (e) { return ''; }
  }
  function nativeValSet(el, v) {
    var d = el && VAL_DESC[el.tagName];
    try { if (d && d.set) d.set.call(el, v); } catch (e) {}
  }
  /* 幽灵的原生失焦：**不能**写 inp.blur()——那条已被代理成 box.blur，摘的是可见那一枚，
     方向正好相反（焦点会从幽灵掉到 body，再也没人接）。 */
  function nativeBlur(el) {
    try {
      (el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype).blur.call(el);
    } catch (e) {}
  }
  /* 诊断口（信息诊断页「输入框接管」那一行读它）：两格都是 0＝走的是正常链路，
     问题不在「幽灵持焦」这一支，别照这一条回滚。 */
  XZ.ceStat = { handover: 0, rescued: 0 };

  /* 焦点移交（复核落点版）。depth 只用来防「跟真抢焦点的东西死磕」：三发还没落上就收手，
     那段字由 rescue 接住——两条各管一头，不会互相等。 */
  function handover(inp, box, depth) {
    if (!inp || !box) return false;
    if (!box.parentNode || box.style.display === 'none') return false;
    try { box.focus({ preventScroll: true }); } catch (e) { try { box.focus(); } catch (e2) {} }
    if (document.activeElement === box) return true;
    if ((depth || 0) >= 3) return false;
    var selfBlur = false;
    if (document.activeElement === inp) { nativeBlur(inp); selfBlur = true; }
    try { XZ.ceStat.handover++; } catch (e) {}
    setTimeout(function () {
      var now = document.activeElement;
      /* 重试只补「焦点还停在那枚幽灵上」这一种病：这几帧里人已经点到别处去了
         （另一只框／一个钮／遮罩）就撒手——拿一发延时重试把焦点抢回来，等于新造一发
         「打着字跳了框」，比不修更坏。selfBlur 那一支必须放行：焦点变 body 是**我们自己**
         摘幽灵造成的，把它当成「人走开了」＝正好把唯一需要重试的那一发拦死。 */
      if (!selfBlur && now !== box && now !== inp) return;
      handover(inp, box, (depth || 0) + 1);
    }, depth ? 60 : 0);
    return false;
  }

  var TEXT_TAGS = { INPUT: 1, TEXTAREA: 1 };
  var SKIP_TYPES = /^(password|email|tel|url|search|number|date|time|datetime-local|month|week|color|file|checkbox|radio|range|button|submit|reset|hidden|image)$/i;
  var BLOCK = /^(DIV|P|LI|PRE|BLOCKQUOTE)$/;

  /* 取正文：以文本节点 + <br> + 块边界三种换行还原成与 textarea 同形的一串。
     ⚠ 不要用 innerText 单打：部分国产内核会把文本节点里的 \n 吃掉，
       而按 DOM 走一遍不会（两面取换行多的那份，同言字卡 ceMultiText）。 */
  function walkText(box) {
    var out = '';
    (function visit(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i];
        if (c.nodeType === 3) { out += (c.nodeValue || ''); continue; }
        if (c.nodeType !== 1) continue;
        if (c.tagName === 'BR') { out += '\n'; continue; }
        if (BLOCK.test(c.tagName)) {
          if (out && out.slice(-1) !== '\n') out += '\n';
          visit(c);
          if (out && out.slice(-1) !== '\n') out += '\n';
        } else visit(c);
      }
    })(box);
    var it = '';
    try { it = box.innerText || ''; } catch (e) { it = ''; }
    var ni = (it.match(/\n/g) || []).length;
    var nw = (out.match(/\n/g) || []).length;
    return nw > ni ? out : (it || out || box.textContent || '');
  }

  /* 光标在正文里的偏移。走法与 walkText 同一套（BR 算 1、块边界算换行），
     这样 selectionStart 与 value.length 永远同一本账。 */
  function caretOffset(box) {
    var total = walkText(box).length;
    var sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount) return total;
    var r = sel.getRangeAt(0);
    if (r.startContainer !== box && !box.contains(r.startContainer)) return total;
    var out = '', done = false;
    function visit(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i];
        if (c === r.startContainer) {
          if (c.nodeType === 3) {
            out += (c.nodeValue || '').slice(0, Math.min(r.startOffset, (c.nodeValue || '').length));
            done = true;
            return true;
          }
          /* 容器是元素（很少见）：把它前 offset 个子节点的长度算上 */
          for (var k = 0; k < r.startOffset && k < c.childNodes.length; k++) {
            out += nodeTextLen(c.childNodes[k]);
          }
          done = true;
          return true;
        }
        if (c.nodeType === 3) { out += (c.nodeValue || ''); continue; }
        if (c.nodeType !== 1) continue;
        if (c.tagName === 'BR') { out += '\n'; continue; }
        if (BLOCK.test(c.tagName)) {
          if (out && out.slice(-1) !== '\n') out += '\n';
          if (visit(c)) return true;
          if (out && out.slice(-1) !== '\n') out += '\n';
        } else if (visit(c)) return true;
      }
      return false;
    }
    visit(box);
    return done ? out.length : total;
  }
  function nodeTextLen(n) {
    if (!n) return 0;
    if (n.nodeType === 3) return (n.nodeValue || '').length;
    if (n.nodeType !== 1) return 0;
    if (n.tagName === 'BR') return 1;
    return walkText(n).length;
  }

  /* 偏移 → DOM 位置（文本节点 + 节点内偏移） */
  function locAt(box, pos) {
    var left = Math.max(0, Math.floor(pos) || 0), found = null;
    (function visit(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i];
        if (c.nodeType === 3) {
          var len = (c.nodeValue || '').length;
          if (left <= len) { found = { node: c, off: left }; return true; }
          left -= len;
        } else if (c.nodeType === 1) {
          if (c.tagName === 'BR') {
            if (left <= 0) { found = { node: c.parentNode || box, off: i }; return true; }
            left -= 1;
          } else if (visit(c)) return true;
        }
      }
      return false;
    })(box);
    return found || { node: box, off: box.childNodes.length };
  }
  function placeCaret(box, pos) {
    var p = locAt(box, pos);
    try {
      var r = document.createRange();
      r.setStart(p.node, p.off);
      r.collapse(true);
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } catch (e) {}
  }
  function selectRange(box, a, b) {
    var p = locAt(box, a);
    var q = locAt(box, Math.max(a, b));
    try {
      var r = document.createRange();
      r.setStart(p.node, p.off);
      r.setEnd(q.node, q.off);
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } catch (e) {}
  }
  function selectAll(box) {
    try {
      var r = document.createRange();
      r.selectNodeContents(box);
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    } catch (e) {}
  }

  function fireInput(box, data, type) {
    var ev;
    try {
      ev = new InputEvent('input', {
        bubbles: true, cancelable: false,
        inputType: type || 'insertText', data: data == null ? null : String(data)
      });
    } catch (e) {
      try { ev = new Event('input', { bubbles: true }); } catch (e2) { return; }
    }
    try { box.dispatchEvent(ev); } catch (e) {}
  }

  function syncEmpty(box) {
    var empty = !walkText(box).length;
    try { box.classList.toggle('ce-empty', empty); } catch (e) {}
  }

  /* 把一段纯文本插到当前光标处（有选中就替换选中）。换行原样保留成 \n
     文本节点——框是 white-space:pre-wrap，屏幕上看就是换行。
     返回 true＝真落了字。 */
  function insertPlain(box, text) {
    if (!box) return false;
    var t = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    if (!t) return false;
    try { box.focus({ preventScroll: true }); } catch (e) { try { box.focus(); } catch (e2) {} }
    var sel = window.getSelection && window.getSelection();
    var r = null;
    if (sel && sel.rangeCount) {
      try {
        r = sel.getRangeAt(0);
        if (r.startContainer !== box && !box.contains(r.startContainer)) r = null;
      } catch (e) { r = null; }
    }
    if (!r) {
      r = document.createRange();
      try { r.selectNodeContents(box); r.collapse(false); } catch (e) { return false; }
    }
    try { r.deleteContents(); } catch (e) {}
    var node = document.createTextNode(t);
    try { r.insertNode(node); } catch (e) { return false; }
    try {
      var after = document.createRange();
      after.setStart(node, t.length);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    } catch (e) {}
    syncEmpty(box);
    fireInput(box, t, 'insertFromPaste');
    return true;
  }
  XZ.ceInsert = function (el, text) {
    if (!el) return false;
    var box = el.__ceBox || (el.isContentEditable ? el : null);
    if (!box) return false;
    return insertPlain(box, text);
  };

  function setText(box, v) {
    var t = String(v == null ? '' : v);
    try { box.textContent = t; } catch (e) { return; }
    syncEmpty(box);
  }

  function ceify(inp, cls) {
    if (!inp || inp.nodeType !== 1) return null;
    if (inp.__ceBox) return inp.__ceBox;
    if (!TEXT_TAGS[inp.tagName]) return null;
    if (inp.readOnly || inp.disabled) return null;
    if (inp.tagName === 'INPUT' && SKIP_TYPES.test(String(inp.type || 'text'))) return null;
    if (inp.hasAttribute('data-ce-off')) return null;

    var isMulti = inp.tagName === 'TEXTAREA';
    var box = document.createElement('div');
    box.className = 'ce-box ' + (isMulti ? 'ce-multi' : 'ce-one') + (cls ? ' ' + cls : '');
    box.setAttribute('contenteditable', 'true');
    box.setAttribute('spellcheck', 'false');
    /* iOS 的自动更正／首字母大写／词典查询条也一起关掉：这条框是聊天，
       不需要系统替我们改词（Android 一直只关 spellcheck，多这两条无副作用）。 */
    box.setAttribute('autocorrect', 'off');
    box.setAttribute('autocapitalize', 'off');
    box.setAttribute('role', 'textbox');
    if (isMulti) box.setAttribute('aria-multiline', 'true');
    box.dataset.ceFor = inp.id || '';
    box.style.display = 'block';
    box.style.boxSizing = 'border-box';
    if (!isMulti) box.style.minHeight = '24px';

    /* 原生值要在装 value 代理**之前**抓——装好之后再读 .value 读到的就是
       空框的文本了（言字卡 input-ce 同一处坑）。 */
    var pre = '';
    try { pre = String(inp.value == null ? '' : inp.value); } catch (e) { pre = ''; }

    var ph = inp.getAttribute('placeholder') || '';
    if (ph) box.setAttribute('data-ph', ph);
    var hint = inp.getAttribute('enterkeyhint');
    if (hint) box.setAttribute('enterkeyhint', hint);
    var im = inp.getAttribute('inputmode');
    if (im) box.setAttribute('inputmode', im);

    /* 幽灵锚点在文档里留一个可被 querySelector('#cxInput') 找到的地址；
       可见框插在它**前面**（接住原来那个 flex 槽位）。 */
    try { inp.parentNode.insertBefore(box, inp); } catch (e) { return null; }
    inp.__ceBox = box;
    box.__ceInp = inp;
    inp.dataset.ceDone = '1';
    inp.classList.add('ce-ghost');
    inp.setAttribute('aria-hidden', 'true');
    inp.tabIndex = -1;
    inp.setAttribute('data-ce-off', '1');

    /* ---- 代理：老代码怎么写还怎么读 ---- */
    try {
      Object.defineProperty(inp, 'value', {
        get: function () { return walkText(box); },
        /* ⚠ 整串写盘时顺手把幽灵那一本原生值清掉：留着它就是给 rescue 留了一笔
           「同一串字再搬一遍」的旧账（转换前抓到的 pre 已经搬进可见框了）。 */
        set: function (v) { setText(box, v); nativeValSet(inp, ''); },
        configurable: true
      });
    } catch (e) {}
    try {
      Object.defineProperty(box, 'value', {
        get: function () { return walkText(box); },
        set: function (v) { setText(box, v); },
        configurable: true
      });
    } catch (e) {}
    try {
      Object.defineProperty(inp, 'placeholder', {
        get: function () { return box.getAttribute('data-ph') || ''; },
        set: function (v) {
          if (v) box.setAttribute('data-ph', v);
          else box.removeAttribute('data-ph');
        },
        configurable: true
      });
    } catch (e) {}
    try {
      ['selectionStart', 'selectionEnd'].forEach(function (k) {
        Object.defineProperty(inp, k, {
          get: function () { return caretOffset(box); },
          set: function (v) { placeCaret(box, +v || 0); },
          configurable: true
        });
        Object.defineProperty(box, k, {
          get: function () { return caretOffset(box); },
          set: function (v) { placeCaret(box, +v || 0); },
          configurable: true
        });
      });
    } catch (e) {}
    inp.setSelectionRange = function (a, b) {
      if (b === undefined || b === a) placeCaret(box, a);
      else selectRange(box, +a || 0, +b || 0);
    };
    box.setSelectionRange = inp.setSelectionRange;
    inp.select = function () { selectAll(box); };
    box.select = inp.select;
    /* 聚焦：任何代码路径调 .focus() 都落在可见框上（幽灵一次都不该持焦）。
       ⚠ 走 handover 而不是裸 box.focus()：有内核把「这里再 focus 另一个元素」当成
         「焦点没变」整发吞掉，activeElement 还停在幽灵上——键盘对着隐形的文字域弹起来，
         屏上那只框一片空白（就是本轮用户报的那一形）。 */
    inp.focus = function () { handover(inp, box, 0); };
    inp.blur = function () { try { box.blur(); } catch (e) {} };

    /* ---- 事件：paste 自己插纯文本；Enter 落成 \n ---- */
    box.addEventListener('paste', function (e) {
      var cd = e.clipboardData;
      var t = '';
      try { t = cd ? cd.getData('text/plain') : ''; } catch (err) { t = ''; }
      if (!t) return;             /* 原生那条路（有的 ROM 只在那里给字） */
      e.preventDefault();
      insertPlain(box, t);
    }, true);

    box.addEventListener('beforeinput', function (e) {
      if (!e.inputType) return;
      /* 粘贴的第二道口（2026-12-04）：有的 WebView/ROM 粘贴**不派 paste 事件**
         （输入法走 InputConnection 的 commitText 时就是这样），只派这一支
         beforeinput(insertFromPaste)——那时它是唯一能拦到系统剪贴板的地方。
         拦下来自己插纯文本：换行原样保留，也不会被原生按行拆成 <div>/<br>。
         ⚠ paste 事件先到且被上面那支 preventDefault 时这里根本不会触发，
           两边不会各插一次；拿不到 text/plain 就原样放行（走原生那条路）。 */
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromPasteAsQuotation') {
        var dt = e.dataTransfer, pt = '';
        try { pt = dt ? dt.getData('text/plain') : ''; } catch (err) { pt = ''; }
        if (pt) { e.preventDefault(); insertPlain(box, pt); }
        return;
      }
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
        /* 发送档 + 普通回车（insertParagraph）：有的内核（Safari 某些版本、
           部分 ROM）不派 keydown，只派这一支。这里补一发合成 keydown，
           让聊天页那条「回车＝发送」的原判据接住；Shift+回车是
           insertLineBreak，仍落成换行。 */
        if (e.inputType === 'insertParagraph' &&
            document.documentElement.getAttribute('data-enter-send') === '1') {
          e.preventDefault();
          var fired = false;
          try {
            box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            fired = true;
          } catch (err) { fired = false; }
          if (!fired) insertPlain(box, '\n');
          return;
        }
        /* 换行统一成文本 \n：value 的取法就与真 textarea 一样，
           也免了 Chrome 一会儿落 <div>、一会儿落 <br>。 */
        e.preventDefault();
        insertPlain(box, '\n');
      }
    });
    box.addEventListener('input', function () { syncEmpty(box); });
    box.addEventListener('compositionend', function () { syncEmpty(box); });

    /* 幽灵上的属性变化（app.js 会改 enterkeyhint／placeholder）跟着镜像过去 */
    try {
      new MutationObserver(function () {
        var h = inp.getAttribute('enterkeyhint');
        if (h) box.setAttribute('enterkeyhint', h); else box.removeAttribute('enterkeyhint');
        var p = inp.getAttribute('placeholder') || '';
        if (p) box.setAttribute('data-ph', p); else box.removeAttribute('data-ph');
        var im2 = inp.getAttribute('inputmode');
        if (im2) box.setAttribute('inputmode', im2);
      }).observe(inp, { attributes: true, attributeFilter: ['enterkeyhint', 'placeholder', 'inputmode'] });
    } catch (e) {}

    /* ---- 幽灵侧兜底镜像：焦点真被内核留在幽灵上时，把已经打进那一本的字捞回来 ----
       幽灵的插入点人看不见，字永远是「接着打」——所以并到尾部，不整替
       （框里已有的草稿／已打的一段一个字都不能丢）。
       ⚠ 正在组词那一段不动手：这会替用户把候选词缴了械，等到 compositionend 再补。
       ⚠ 搬完立刻把幽灵那一本清零：同一串字不搬两遍（也顺便把插入点收回框里）。 */
    var ghostComposing = false;
    function mergeGhost() {
      var v = nativeValOf(inp);
      if (!v) return false;
      var t = v.replace(/\r\n?/g, '\n');
      if (walkText(box).indexOf(t) < 0) {
        var node = document.createTextNode(t);
        try { box.appendChild(node); } catch (e) { return false; }
        /* ⚠ 只有「人正对着这只框」时才动光标：在 contenteditable 里改选区会把它顺手
           聚焦（实测：人已经点去别的钮了，搬一次字又把焦点和键盘拽回输入框）。
           焦点不在这两只上＝人已经走了，字照搬、选区一个字都不碰。 */
        if (document.activeElement === box || document.activeElement === inp) {
          try {
            var after = document.createRange();
            after.setStart(node, t.length);
            after.collapse(true);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(after);
          } catch (e) {}
        }
        syncEmpty(box);
        /* 让聊天页那一套照常跑：亮发送、按内容量高、存草稿、光标贴底（都是 box 上的 input）。 */
        fireInput(box, t, 'insertText');
        try { XZ.ceStat.rescued++; } catch (e) {}
      }
      nativeValSet(inp, '');
      return true;
    }
    function rescue(force) {
      if (ghostComposing) return;
      if (!mergeGhost()) return;
      /* force＝只捞字、不抢焦（失焦那一刻／还没开始打字时用）；否则捞完顺手把人交回可见框。 */
      if (!force) handover(inp, box, 1);
    }
    /* 给 document 的 focusin 兜底用（模块末尾那一支）。 */
    box.__ceRescue = rescue;
    inp.addEventListener('input', function (e) {
      if (e && e.isComposing) return;
      rescue(false);
    });
    inp.addEventListener('compositionstart', function () { ghostComposing = true; });
    inp.addEventListener('compositionend', function () { ghostComposing = false; rescue(false); });
    inp.addEventListener('blur', function () { rescue(true); });

    if (pre) setText(box, pre);
    /* 转换那一刻幽灵正持着焦（页面/Activity 重载恢复焦点、业务代码先 focus 后转换）：
       当场交出来，别让人对着隐形的框继续打。 */
    if (document.activeElement === inp) handover(inp, box, 0);
    /* 清空幽灵自己的原生值：它不再承担显示与输入，留着只会被原生聚焦误读。
       ⚠ 这里**不能**写 `inp.value = ''`——上面的 value 代理已经装好，那一句会走
       setter 反过来把可见框清空（转化前本来有草稿时就整段没了）。要动原生那份
       只能借原型上的 setter；原型取不到就放着不清（幽灵 1px，不影响显示）。 */
    try {
      var proto = inp.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var vd = Object.getOwnPropertyDescriptor(proto, 'value');
      if (vd && vd.set) vd.set.call(inp, '');
    } catch (e) {}
    syncEmpty(box);
    return box;
  }

  XZ.ceify = ceify;

  /* 内核自己发起的聚焦（Activity/页面重载后恢复焦点、label 点击、系统输入法重新接管）
     绕过我们代理的 inp.focus()：这里当场把人拉回可见框，并先把已经落进幽灵的字捞出来。
     ⚠ 只认**已经转换过**的那两枚（t.__ceBox）；不在全局扫描/转换任何别的输入框——
       站里其余输入框与桌面端一个字都不动。 */
  try {
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (!t || !t.__ceBox) return;
      var box = t.__ceBox;
      if (box.__ceRescue) box.__ceRescue(true);
      handover(t, box, 0);
    }, true);
  } catch (e) {}
})();

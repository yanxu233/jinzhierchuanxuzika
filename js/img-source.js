/* ===========================================================
   序字卡 · 选图来源（js/img-source.js）
   ------------------------------------------------------------
   本因（2026-12-02，用户 Redmi K80 Pro）：
     「表情包选择来源的时候直接就是相册，没法浏览文件」（APK／Chrome 加到桌面／via 都一样）。
     这不是本站写错：`<input type=file accept="image/*">` 在手机上被系统读成
     「只要图片」这个**意图**，ROM 于是直接把相册 App 的「所有照片／最近项目」聚合网格
     端出来；文件管理是**另一个 App**，只有系统给 chooser 时才出现。
     相册里用户自建的相簿也是相册 App 的私有分组，系统选择器按设计不暴露，
     Web 侧没有任何 API 能读到它。网页能改的只有自己那枚 input 的属性。

   做法（2026-12-24 收窄：只在字卡库批量添图时弹菜单）：
     ① document 捕获层只拦带 `data-srcmenu` 标记的图片文件框（字卡库分组详情
        「＋ 选图片（可多选）」经 XZ.media.pickImages(..., { srcMenu: true }) 打上）；
        聊天「添加图片」、头像/背景等其余选图入口一律不拦——手机上直接就是系统
        相册，少一步中转。桌面保持原样零变化；
     ② 弹一层站内菜单：系统相册／浏览文件。**只在触屏设备拦**；
     ③ 「系统相册」＝放行，让原 input 照常开（老路径一个字节没动）；
        「浏览文件」＝新起一枚**不写 accept** 也不写 capture 的 input——类型限制一撤，
        Android 才会给出带「浏览／内部存储／下载」的标准选择器，iOS 才给出含
        「浏览」＝「文件」App 的那张来源菜单。选完只留图片，用 DataTransfer 写回
        原 input.files 再派发 change ＝ 全站原有 onchange／addEventListener 一个字不改。

   ⚠ 不自建第二套「弹层动画」：形制直接吃 .ov／.sheet 那副（css/muse-views.css v276
     只补 .imgsrc-row 这几行），层栈走 XZ.pushLayer／dropLayer，所以 Android 返回键、
     Esc、点遮罩、左上返回键四处关闭口都与别处一致。
   ⚠ 不用 XZ.sheet：它开头就 XZ.closeSheet()，会把用户正开着的组详情／装扮面板一起收掉，
     而那几枚 input 就在那个面板里——面板一摘，input 离了文档，再 click() 唤不出选择器。
   ⚠ 不按机型／内核分叉：这里只看是不是触屏（能力），不认 UA、不认浏览器牌子。
   ⚠ 带 capture 的那枚（拍照专用）一律放行，别把「按一下拍照」改成选图菜单。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var IMG_EXT = /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|apng|svg|tiff?)$/i;
  var ovEl = null, sheetEl = null, pending = null, passOnce = null, lastFocus = null;

  function isCoarse() {
    try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true; } catch (e) {}
    return (navigator.maxTouchPoints || 0) > 0;
  }
  function isImgInput(el) {
    if (!el || el.tagName !== 'INPUT' || el.getAttribute('type') !== 'file') return false;
    if (el.disabled) return false;
    /* 拍照专用（capture）不拦：系统那张「按一下直接开相机」是用户自己选的意图。 */
    if (el.hasAttribute('capture')) return false;
    return (el.getAttribute('accept') || '').trim().toLowerCase().indexOf('image/') === 0;
  }
  /* 只给显式点名要菜单的入口看（字卡库批量添图）；聊天加图等其余入口直接走系统相册。 */
  function wantsMenu(el) { return isImgInput(el) && el.hasAttribute('data-srcmenu'); }
  /* 文件管理给出来的文件常常没有 type（尤其 HEIC／一堆网盘下载件）：按扩展名再认一次。 */
  function isImage(f) {
    if (!f) return false;
    if ((f.type || '').toLowerCase().indexOf('image/') === 0) return true;
    return IMG_EXT.test(f.name || '');
  }
  function say(msg) { try { if (typeof XZ.toast === 'function') XZ.toast(msg); } catch (e) {} }
  function mkEvent(type) {
    try { return new Event(type, { bubbles: true }); } catch (e) {
      var ev = document.createEvent('Event'); ev.initEvent(type, true, true); return ev;
    }
  }

  /* 把「浏览文件」挑到的图交回原入口：优先写回 files 再派发真 change（onchange 与
     addEventListener 都接得到）；写不进去的内核（老 WebView／部分 Safari）退化为
     直接调 onchange。两条都不成才说一句话，别静默吞掉用户挑好的图。 */
  function deliver(target, files) {
    if (!target) return;
    var list = [], skipped = 0, i;
    for (i = 0; i < files.length; i++) { if (isImage(files[i])) list.push(files[i]); else skipped++; }
    if (!target.multiple && list.length > 1) list = list.slice(0, 1);
    if (!list.length) { say('这个文件不是图片，挑 jpg / png / webp 这类'); return; }
    var ok = false;
    try {
      var dt = new DataTransfer();
      for (i = 0; i < list.length; i++) dt.items.add(list[i]);
      target.files = dt.files;
      if (target.files && target.files.length) { target.dispatchEvent(mkEvent('change')); ok = true; }
    } catch (e) {}
    if (!ok && typeof target.onchange === 'function') {
      try { target.onchange.call(target, { type: 'change', target: { files: list, value: '' } }); ok = true; } catch (e) {}
    }
    if (!ok) { say('这台设备没法把文件管理里挑的图交回来，改成「系统相册」再试'); return; }
    if (skipped) say('只收了 ' + list.length + ' 张图，另外 ' + skipped + ' 个不是图片');
  }

  /* ---------- 菜单本体（懒建：不大开的时候 body 里不多一个节点） ---------- */
  function ensureUI() {
    if (ovEl) return;
    ovEl = document.createElement('div');
    ovEl.className = 'ov ov-imgsrc';
    ovEl.innerHTML =
      '<div class="sheet sheet-imgsrc" role="dialog" aria-modal="true" tabindex="-1">' +
        '<div class="sheet-hd">' +
          '<button class="sheet-back" type="button" aria-label="关闭">' +
            ((XZ.icon && XZ.icon.back) || '') + '</button>' +
          '<b>选 择 图 片 来 源</b>' +
        '</div>' +
        '<div class="sheet-bd">' +
          '<button class="imgsrc-row" type="button" data-src="album">' +
            '<b>系统相册</b><small>照片、最近项目（原来的选法）</small></button>' +
          '<button class="imgsrc-row" type="button" data-src="files">' +
            '<b>浏览文件</b><small>文件管理、内部存储、下载目录</small></button>' +
          '<p class="imgsrc-tip">相册里的相簿分类是系统相册自己的分组，网页看不到；' +
            '把图片放进「下载」等文件夹，用「浏览文件」就能按目录挑。</p>' +
        '</div>' +
      '</div>';
    sheetEl = ovEl.querySelector('.sheet');
    ovEl.addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-src]') : null;
      if (row) { e.preventDefault(); (row.getAttribute('data-src') === 'files') ? fromFiles() : fromAlbum(); return; }
      if (e.target === ovEl) { e.stopPropagation(); close(); return; }
      var back = e.target && e.target.closest ? e.target.closest('.sheet-back') : null;
      if (back) { e.stopPropagation(); close(); }
    });
  }

  function open(target) {
    if (!target) return;
    ensureUI();
    pending = target;
    lastFocus = document.activeElement;
    if (!ovEl.parentNode) (document.getElementById('app') || document.body).appendChild(ovEl);
    /* 层栈：Esc／安卓返回键都按「最上面那一层先撤」走，关闭口与别处同一套。 */
    try { if (XZ.pushLayer) XZ.pushLayer(close, sheetEl); } catch (e) {}
    try { sheetEl.focus({ preventScroll: true }); } catch (e) {}
  }

  /* 关闭必须幂等（手点 ＋ Esc ＋ 返回键可能挤在同一拍），且当场摘节点——
     弹层关得干脆，别在接下来说明「要开系统选择器」时还挂着动画。 */
  function close() {
    if (!ovEl) return;
    var node = ovEl;
    ovEl = null; sheetEl = null; pending = null;
    if (node.parentNode) node.parentNode.removeChild(node);
    try { if (XZ.dropLayer) XZ.dropLayer(close); } catch (e) {}
    var p = lastFocus;
    lastFocus = null;
    if (p && p.isConnected) { try { p.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* 「系统相册」＝放行原 input：这一发要过自己那层捕获，passOnce 只放一次。 */
  function fromAlbum() {
    var t = pending;
    close();
    if (!t) return;
    if (!t.isConnected) { say('这个选图入口已经不在了，回到那一页再点一次'); return; }
    passOnce = t;
    try { t.click(); } catch (e) { passOnce = null; }
    setTimeout(function () { if (passOnce === t) passOnce = null; }, 0);
  }

  /* 「浏览文件」＝新起一枚没有 accept／capture 的 input：类型限制一撤，系统才把
     文件管理（Android）／「浏览」（iOS 文件 App）摆出来。选完只把图片交回原入口。 */
  function fromFiles() {
    var t = pending;
    close();
    if (!t) return;
    if (!t.isConnected) { say('这个选图入口已经不在了，回到那一页再点一次'); return; }
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.multiple = !!t.multiple;
    inp.style.display = 'none';
    inp.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(inp.files || []);
      try { inp.remove(); } catch (e) {}
      deliver(t, fs);
    });
    document.body.appendChild(inp);
    try { inp.click(); } catch (e) {
      try { inp.remove(); } catch (e2) {}
      say('这台设备没打开文件选择器，换成「系统相册」再试');
    }
  }

  function onClick(e) {
    /* 放行那一发排在最前面：「系统相册」是我们自己点原 input 的，必须让它落地。 */
    if (passOnce && passOnce === e.target) { passOnce = null; return; }
    if (!isCoarse()) return;
    if (!wantsMenu(e.target)) return;
    if (!e.cancelable) return;      /* 合成事件／非可信点击不拦，交给浏览器 */
    e.preventDefault();
    open(e.target);
  }

  function init() {
    if (!document.body) { document.addEventListener('DOMContentLoaded', init, { once: true }); return; }
    document.addEventListener('click', onClick, true);
    /* 公开给量具：直接开菜单、直接量过滤与转发，不必依赖真机触屏判定。 */
    XZ.imgSource = {
      open: open, close: close, isImage: isImage, deliver: deliver,
      isCoarse: isCoarse, isImgInput: isImgInput, wantsMenu: wantsMenu
    };
  }
  init();
})();

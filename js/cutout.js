/* ===========================================================
   序字卡 · 抠图去背（js/cutout.js，2026-11-20）
   -----------------------------------------------------------
   抽周边上传的辅助抠图：全离线 canvas，无依赖、无网络、无 AI——
   纯色/渐变底效果好，复杂底靠「点哪抹哪」＋橡皮慢慢补。

   两个口：
   · XZ.cutAuto(src, opts, cb)      一键智能去背（批量上架整批用）。
                                    cb(png, skipped)：skipped＝背景太满没敢下剪。
   · XZ.openCutout(src, opts, cb)   编辑器：智能去背＋点哪抹哪＋橡皮/还原
                                    ＋容差三档＋笔粗三档＋撤一步/重置。cb(透明 PNG)。

   编辑器是**自建 overlay 叠在当前 sheet 之上**（XZ.confirm 同一条路：
   append #app ＋ pushLayer）——不走 XZ.sheet，那会先把批量上架层关掉、
   选好的图全丢。编码必须 PNG：canvas 的 webp 在 Safari 编不出、
   JPEG 没有 alpha，透明区一张都保不住。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ;

  var MAX_PX = 640;      /* 工作画布长边：抹得动、编出来也不至于超重 */
  var TOL = { low: 24, mid: 48, high: 80 };
  var BRUSH = { s: 12, m: 24, l: 40 };
  var UNDO_MAX = 5;
  var PNG_MAX = 1.6e6;   /* dataURL 字符上限，超了缩一档重编 */

  /* ---------- 载入工作画布：等比压到 MAX_PX，取一份 ImageData ---------- */
  function loadWork(src, cb, onErr) {
    var img = new Image();
    img.onload = function () {
      try {
        var k = Math.min(1, MAX_PX / Math.max(img.width || 1, img.height || 1));
        var W = Math.max(1, Math.round((img.width || 1) * k));
        var H = Math.max(1, Math.round((img.height || 1) * k));
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var g = cv.getContext('2d');
        try { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; } catch (e) {}
        g.drawImage(img, 0, 0, W, H);
        cb(g.getImageData(0, 0, W, H), W, H);
      } catch (e) {
        if (onErr) onErr(e);
      }
    };
    img.onerror = function () { if (onErr) onErr(new Error('这张图打不开')); };
    img.src = src;
  }

  /* ---------- 泛洪：从 (sx,sy) 起，把种子色容差内的连通区标进 mask ----------
     对照**种子色**而不是邻居——对照邻居会把主体也吃进去；
     渐变底靠边缘多点种子各洪各的，一段一段接住。距离含 alpha：
     重抠透明 PNG 时，透明区跟主体靠 alpha 一档就分得开。 */
  function floodFill(data, W, H, sx, sy, tol2, mask) {
    var si = (sy * W + sx) * 4;
    var sr = data[si], sg = data[si + 1], sb = data[si + 2], sa = data[si + 3];
    var stack = [sx, sy];
    while (stack.length) {
      var y = stack.pop(), x0 = stack.pop();
      var l = x0, r = x0;
      while (l > 0 && !mask[y * W + l - 1] && near(y * W + l - 1)) l--;
      while (r < W - 1 && !mask[y * W + r + 1] && near(y * W + r + 1)) r++;
      for (var xi = l; xi <= r; xi++) mask[y * W + xi] = 1;
      for (var x2 = l; x2 <= r; x2++) {
        if (y > 0 && !mask[(y - 1) * W + x2] && near((y - 1) * W + x2)) stack.push(x2, y - 1);
        if (y < H - 1 && !mask[(y + 1) * W + x2] && near((y + 1) * W + x2)) stack.push(x2, y + 1);
      }
    }
    function near(i) {
      var p = i * 4;
      var dr = data[p] - sr, dg = data[p + 1] - sg, db = data[p + 2] - sb, da = data[p + 3] - sa;
      return dr * dr + dg * dg + db * db + da * da <= tol2;
    }
  }

  /* 把 mask 落成 alpha：抠掉 0，贴边 1px 压半透（羽化，免得白边毛刺） */
  function applyCut(imgData, mask, W, H) {
    var data = imgData.data, n = 0, i, x, y;
    for (i = 0; i < W * H; i++) if (mask[i]) { data[i * 4 + 3] = 0; n++; }
    if (!n) return 0;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        if (mask[i] || data[i * 4 + 3] === 0) continue;
        if ((x > 0 && mask[i - 1]) || (x < W - 1 && mask[i + 1]) ||
            (y > 0 && mask[i - W]) || (y < H - 1 && mask[i + W])) {
          if (data[i * 4 + 3] > 150) data[i * 4 + 3] = 150;
        }
      }
    }
    return n;
  }

  /* 智能去背：边缘每隔 step 取种、逐种泛洪。返回抹掉的像素数；
     0＝背景太满（>92%，跟主体一色还贴着边），不动手。 */
  function autoCut(imgData, W, H, tol) {
    var mask = new Uint8Array(W * H);
    var tol2 = tol * tol;
    var data = imgData.data;
    var step = Math.max(2, Math.round(Math.max(W, H) / 160));
    function seed(px, py) {
      if (!mask[py * W + px]) floodFill(data, W, H, px, py, tol2, mask);
    }
    for (var x = 0; x < W; x += step) { seed(x, 0); seed(x, H - 1); }
    for (var y = 0; y < H; y += step) { seed(0, y); seed(W - 1, y); }
    seed(0, 0); seed(W - 1, 0); seed(0, H - 1); seed(W - 1, H - 1);
    var full = W * H, n = 0;
    for (var i = 0; i < full; i++) if (mask[i]) n++;
    if (n > full * 0.92) return 0;
    return applyCut(imgData, mask, W, H);
  }

  /* 编码：必须 PNG（见文件头）。超重就缩一档重编，缩到合格或 0.4× 为止 */
  function encodePNG(cv) {
    var out = '';
    try { out = cv.toDataURL('image/png'); } catch (e) { return ''; }
    var k = 0.75;
    while (out.length > PNG_MAX && k >= 0.4) {
      var c2 = document.createElement('canvas');
      c2.width = Math.max(1, Math.round(cv.width * k));
      c2.height = Math.max(1, Math.round(cv.height * k));
      var g = c2.getContext('2d');
      try { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; } catch (e) {}
      g.drawImage(cv, 0, 0, c2.width, c2.height);
      try { out = c2.toDataURL('image/png'); } catch (e) { break; }
      k -= 0.15;
    }
    return out;
  }

  /* ---------- 一键智能去背（批量上架整批用） ---------- */
  XZ.cutAuto = function (src, opts, cb) {
    opts = opts || {};
    loadWork(src, function (base, W, H) {
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var g = cv.getContext('2d');
      var imgData = g.createImageData(W, H);
      imgData.data.set(base.data);
      var n = autoCut(imgData, W, H, TOL[opts.tol] || TOL.mid);
      if (!n) { cb('', true); return; }
      g.putImageData(imgData, 0, 0);
      cb(encodePNG(cv), false);
    }, opts.onErr || function () { cb('', true); });
  };

  /* ---------- 编辑器 ---------- */
  XZ.openCutout = function (src, opts, cb) {
    opts = opts || {};
    loadWork(src, function (base, W, H) {
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var g = cv.getContext('2d');
      var cur = g.createImageData(W, H);
      cur.data.set(base.data);
      var orig = g.createImageData(W, H);
      orig.data.set(base.data);
      var undoStack = [];
      var tol = 'mid', br = 'm', tool = 'tap';
      var drawing = false, paintQueued = false;

      function paint() { dg.putImageData(cur, 0, 0); }
      function paintSoon() {
        if (paintQueued) return;
        paintQueued = true;
        (window.requestAnimationFrame || setTimeout)(function () {
          paintQueued = false;
          if (ov && ov.parentNode) paint();
        });
      }
      function copyImg(d) { var c = g.createImageData(W, H); c.data.set(d.data); return c; }
      function pushUndo() {
        undoStack.push(copyImg(cur));
        if (undoStack.length > UNDO_MAX) undoStack.shift();
      }

      var ov = document.createElement('div');
      ov.className = 'cut-ov';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.innerHTML =
        '<div class="cut-panel">' +
        '<div class="cut-hd"><b>抠图去背</b>' +
        '<button class="cut-x" type="button" aria-label="收起">' + XZ.icon.back + '</button></div>' +
        '<div class="cut-stage"><canvas class="cut-cv"></canvas></div>' +
        '<div class="cut-row">' +
        '<button class="pbtn" data-cuto="auto" type="button">智能去背</button>' +
        '<div class="seg cut-tools" id="cutTools">' +
        '<button type="button" data-tool="tap">点哪抹哪</button>' +
        '<button type="button" data-tool="erase">橡皮</button>' +
        '<button type="button" data-tool="heal">还原</button>' +
        '</div></div>' +
        '<div class="cut-row">' +
        '<span class="cut-k">容差</span>' +
        '<div class="seg cut-opts" id="cutTol">' +
        '<button type="button" data-v="low">小</button>' +
        '<button type="button" data-v="mid" class="on">中</button>' +
        '<button type="button" data-v="high">大</button>' +
        '</div>' +
        '<span class="cut-k">笔粗</span>' +
        '<div class="seg cut-opts" id="cutBr">' +
        '<button type="button" data-v="s">细</button>' +
        '<button type="button" data-v="m" class="on">中</button>' +
        '<button type="button" data-v="l">粗</button>' +
        '</div></div>' +
        '<div class="cut-row cut-mini">' +
        '<span class="cut-mini-btns">' +
        '<button class="pbtn ghost" data-cuto="undo" type="button">撤一步</button>' +
        '<button class="pbtn ghost" data-cuto="reset" type="button">重置</button>' +
        '</span>' +
        '<span class="cut-hint">纯色／渐变底智能去背最利索；复杂底点哪抹哪＋橡皮慢慢补</span>' +
        '</div>' +
        '<button class="pbtn wide" data-cuto="ok" type="button">就 这 样</button>' +
        '</div>';

      var prevFocus = document.activeElement;
      function close() {
        if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
        ov = null;
        XZ.dropLayer(closer);
        try { if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true }); } catch (e) {}
      }
      /* 层栈（Esc 关最上层／Tab 焦点陷阱）走 XZ.pushLayer——app.js 暴露的同一口，
         confirm 同一条路；Esc 由全局层栈分发，这里不自挂 keydown 免得双层同关 */
      var closer = function () { close(); };

      var cvs = ov.querySelector('.cut-cv');
      cvs.width = W; cvs.height = H;
      /* 屏上画布才是给用户看的：paint 一律落在它身上；离屏 cv 只在
         「就 这 样」编码 PNG 时用（g.putImageData 后 encodePNG(cv)） */
      var dg = cvs.getContext('2d');
      paint();

      function setTool(t) {
        tool = t;
        ov.querySelectorAll('#cutTools button').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-tool') === t);
        });
      }
      ov.querySelector('#cutTools').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-tool]') : null;
        if (b) setTool(b.getAttribute('data-tool') || 'tap');
      });
      ov.querySelector('#cutTol').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-v]') : null;
        if (!b) return;
        tol = b.getAttribute('data-v') || 'mid';
        ov.querySelectorAll('#cutTol button').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
      ov.querySelector('#cutBr').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-v]') : null;
        if (!b) return;
        br = b.getAttribute('data-v') || 'm';
        ov.querySelectorAll('#cutBr button').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
      ov.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-cuto]') : null;
        if (!b) return;
        var k = b.getAttribute('data-cuto');
        if (k === 'auto') {
          var trial = copyImg(cur);
          var n = autoCut(trial, W, H, TOL[tol]);
          if (!n) { XZ.toast('背景太满，没敢下剪——用「点哪抹哪」手动来。'); return; }
          pushUndo();
          cur = trial;
          paint();
          XZ.toast('抹掉了约 ' + Math.round(n * 100 / (W * H)) + '% 的画面。');
        } else if (k === 'undo') {
          if (undoStack.length) { cur = undoStack.pop(); paint(); }
          else XZ.toast('没有可撤的了。');
        } else if (k === 'reset') {
          pushUndo();
          cur = copyImg(orig);
          paint();
        } else if (k === 'ok') {
          g.putImageData(cur, 0, 0);
          var png = encodePNG(cv);
          close();
          if (cb) cb(png || '');
        }
      });
      ov.querySelector('.cut-x').addEventListener('click', close);

      /* 画布手势：tap＝点哪抹哪；erase/heal＝按住拖。触屏防滚（CSS touch-action） */
      function posOf(e) {
        var rect = cvs.getBoundingClientRect();
        return {
          x: Math.round((e.clientX - rect.left) * W / Math.max(1, rect.width)),
          y: Math.round((e.clientY - rect.top) * H / Math.max(1, rect.height))
        };
      }
      function tapAt(e) {
        var p = posOf(e);
        if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) return;
        if (cur.data[(p.y * W + p.x) * 4 + 3] === 0) return;   /* 已经透明，不重复抹 */
        var trial = copyImg(cur);
        var mask = new Uint8Array(W * H);
        floodFill(trial.data, W, H, p.x, p.y, TOL[tol] * TOL[tol], mask);
        var n = applyCut(trial, mask, W, H);
        if (n) { pushUndo(); cur = trial; paintSoon(); }
      }
      function stroke(e) {
        var p = posOf(e);
        var rad = BRUSH[br] || 24;
        var data = cur.data;
        var x0 = Math.max(0, p.x - rad), x1 = Math.min(W - 1, p.x + rad);
        var y0 = Math.max(0, p.y - rad), y1 = Math.min(H - 1, p.y + rad);
        var r2 = rad * rad;
        for (var y = y0; y <= y1; y++) {
          for (var x = x0; x <= x1; x++) {
            var dx = x - p.x, dy = y - p.y;
            if (dx * dx + dy * dy > r2) continue;
            var i = (y * W + x) * 4;
            if (tool === 'erase') data[i + 3] = 0;
            else {
              data[i] = orig.data[i]; data[i + 1] = orig.data[i + 1];
              data[i + 2] = orig.data[i + 2]; data[i + 3] = orig.data[i + 3];
            }
          }
        }
        paintSoon();
      }
      cvs.addEventListener('pointerdown', function (e) {
        if (tool === 'tap') { e.preventDefault(); tapAt(e); return; }
        e.preventDefault();
        pushUndo();
        drawing = true;
        try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
        stroke(e);
      });
      cvs.addEventListener('pointermove', function (e) { if (drawing) stroke(e); });
      cvs.addEventListener('pointerup', function () { drawing = false; });
      cvs.addEventListener('pointercancel', function () { drawing = false; });

      var panel = ov.querySelector('.cut-panel');
      try { panel.setAttribute('tabindex', '-1'); panel.focus({ preventScroll: true }); } catch (e) {}
      (document.getElementById('app') || document.body).appendChild(ov);
      XZ.pushLayer(closer, panel);
    }, opts.onErr || function () { XZ.toast('这张图打不开。'); });
  };
})();

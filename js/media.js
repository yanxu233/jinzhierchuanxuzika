/* ===========================================================
   序字卡 · 媒体（js/media.js）
   ------------------------------------------------------------
   聊天页底栏第二行要用到的东西：语音、图片、表情包、拍一拍、问答。
   表情包（js/stickers.js）与问答（js/ask.js）已经有了，
   这一份只管两样带字节的：**语音**与**图片**，外加拍一拍的文案。

   字节不进 data：语音与图片都放本机 IndexedDB（XZ.idbSet / XZ.idbGet），
   消息里只留一把钥匙。localStorage 存不下几十张图，data 也不该胖。

   ⚠ 录音要 https 或 localhost；file:// 下浏览器不给麦克风。
     没有 MediaRecorder 的设备：把话说清楚，别闷着。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ;

  function keyOf(prefix) {
    return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* IndexedDB 可能被浏览器禁掉（隐私模式、file://），也可能只是单张超配额的一抖。
     以前任何一次写入失败就把全局熔断成「本机存不下」，之后所有图都退回
     base64 直接塞进消息——那才是把存档钉死的真凶（见 §11 的三条命）。
     现在按张失败：这一张退回 inline，下一张照常再试 IDB。 */
  function idbFailSay() { return new Error('本机存不下'); }

  /* ---------- 图片 ---------- */
  function pickImage(cb, onErr) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      document.body.removeChild(input);
      if (!f) return;
      /* 压到 900px 再进本机：聊天里的图是给人看的，不是存档。 */
      XZ.readImageScaled(f, 900, function (dataUrl) {
        var key = keyOf('img');
        XZ.idbSet(key, dataUrl).then(function () {
          cb({ key: key });
        }).catch(function () {
          cb({ key: key, inline: dataUrl });
        });
      }, function (err) {
        if (onErr) onErr(err);
      });
    });
    input.click();
  }

  /* 批量多选（周边架上架用）：input.multiple，逐张压缩、逐张进本机
     （按张失败退 inline、单张读不进来就跳过——别让一张废图拖垮整批），
     全部完成后一次 cb（数组）。pickImage 单选原样保留，两条路互不掺和。 */
  function pickImages(cb, onErr) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      document.body.removeChild(input);
      if (!files.length) return;
      var out = [];
      (function step(i) {
        if (i >= files.length) {
          if (out.length) cb(out);
          else if (onErr) onErr(new Error('一张都读不进来'));
          return;
        }
        XZ.readImageScaled(files[i], 900, function (dataUrl) {
          var key = keyOf('img');
          XZ.idbSet(key, dataUrl).then(function () {
            out.push({ key: key }); step(i + 1);
          }).catch(function () {
            out.push({ key: key, inline: dataUrl }); step(i + 1);
          });
        }, function () { step(i + 1); });
      })(0);
    });
    input.click();
  }

  /* ---------- 语音 ---------- */
  var rec = null, chunks = [], stream = null, recT0 = 0;

  function canRecord() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  function pickMime() {
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < list.length; i++) {
      try {
        if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(list[i])) return list[i];
      } catch (e) { /* 老浏览器没有 isTypeSupported，落到默认 */ }
    }
    return '';
  }

  /* 开始录音。onTick(秒) 每 100ms 报一次，onDone(blob, 秒) 收尾。 */
  function startRecord(onTick, onDone, onErr) {
    if (!canRecord()) {
      if (onErr) onErr(new Error('这台设备不支持录音'));
      return false;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      stream = s;
      chunks = [];
      var mime = pickMime();
      try {
        rec = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
      } catch (e) {
        rec = new MediaRecorder(s);
      }
      rec.ondataavailable = function (e) {
        if (e.data && e.data.size) chunks.push(e.data);
      };
      rec.onstop = function () {
        var type = (rec && rec.mimeType) || 'audio/webm';
        var blob = new Blob(chunks, { type: type });
        var dur = Math.max(0.1, (Date.now() - recT0) / 1000);
        stopTracks();
        rec = null; chunks = []; stream = null;
        if (onDone) onDone(blob, dur);
      };
      recT0 = Date.now();
      rec.start();
      if (onTick) {
        onTick(0);
        var t = setInterval(function () {
          if (!rec) { clearInterval(t); return; }
          onTick((Date.now() - recT0) / 1000);
        }, 100);
      }
    }).catch(function (err) {
      stopTracks();
      if (onErr) onErr(err || new Error('麦克风没打开'));
    });
    return true;
  }

  function stopTracks() {
    if (stream && stream.getTracks) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
    }
    stream = null;
  }

  function stopRecord() {
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch (e) { stopTracks(); }
    }
  }

  function cancelRecord() {
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      try { rec.stop(); } catch (e) {}
    }
    stopTracks();
    rec = null; chunks = []; stream = null;
  }

  /* ---------- 存取 ---------- */
  function put(key, val) {
    return XZ.idbSet(key, val).catch(function () { throw idbFailSay(); });
  }

  /* 把一张 dataURL 存进本机，落一把新钥匙（2026-11-20 抠图去背用）：
     IDB 写得进＝{key}；写不进退 inline（pickImage 同口径，按张失败不熔断）。
     调用方拿 {key, inline?} 自己决定往消息/枚里写哪一格。 */
  function putData(dataUrl) {
    var key = keyOf('img');
    return XZ.idbSet(key, dataUrl).then(function () {
      return { key: key };
    }, function () {
      return { key: key, inline: dataUrl };
    });
  }

  /* 钥匙→objectURL 的小缓存（2026-11-18）：聊天列表一整表重画、语音反复点播，
     同一把钥匙会被要好几次地址——以前每次都新开一个 blob URL，旧的从不回收，
     一屏下来攒一打死地址。只缓存 Blob 值换出来的 objectURL；
     dataURL 字符串本来就不建 blob，直接透传（缓存它反而把大串钉在内存里）。
     上限 200 把，满了回收最旧的一把。 */
  var urlCache = (typeof Map === 'function') ? new Map() : null;
  var URL_CACHE_MAX = 200;
  /* 把钥匙换成一个能直接塞进 <img> / <audio> 的地址 */
  function url(key, inline) {
    if (inline) return Promise.resolve(inline);
    if (urlCache && urlCache.has(key)) return Promise.resolve(urlCache.get(key));
    return XZ.idbGet(key).then(function (v) {
      if (!v) return null;
      if (typeof v === 'string') return v;
      var u = URL.createObjectURL(v);
      if (urlCache) {
        if (urlCache.size >= URL_CACHE_MAX) {
          var oldest = urlCache.keys().next().value;
          try { URL.revokeObjectURL(urlCache.get(oldest)); } catch (e) {}
          urlCache.delete(oldest);
        }
        urlCache.set(key, u);
      }
      return u;
    });
  }

  /* 换掉／删掉一个 key 的字节后要把地址缓存也撤掉，否则聊天卡还会端出旧图。
     占卜牌面换图（dvimg:）走这条，普通图片从不原地覆盖，所以只有这里需要。 */
  function forget(key) {
    if (!urlCache || !urlCache.has(key)) return;
    try { URL.revokeObjectURL(urlCache.get(key)); } catch (e) {}
    urlCache.delete(key);
  }

  XZ.media = {
    canRecord: canRecord,
    pickImage: pickImage,
    pickImages: pickImages,
    putData: putData,
    startRecord: startRecord,
    stopRecord: stopRecord,
    cancelRecord: cancelRecord,
    put: put,
    url: url,
    forget: forget,
    keyOf: keyOf
  };
})();

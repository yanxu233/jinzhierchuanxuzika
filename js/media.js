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

  /* ---------- 图片 ----------
     隐藏的 file input 复用一枚（单选／多选各一枚）：以前每点一次选图就往 body
     里塞一个 input，只有 change 才摘；在选图框里点「取消」根本没有 change，
     连点几次就攒几个孤儿节点。现在同一枚反复用——选完把 value 清空（同一张图
     再选一次也照样派 change），回调每次调用前重新挂，不攒节点也不串台。 */
  var pickers = {};
  function pickFiles(multiple, cb, onErr) {
    var k = multiple ? 'many' : 'one';
    var input = pickers[k];
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = !!multiple;
      input.style.display = 'none';
      document.body.appendChild(input);
      var handlers = null;
      input.addEventListener('change', function () {
        var h = handlers;
        handlers = null;
        var files = Array.prototype.slice.call(input.files || []);
        input.value = '';                 /* 同一张图再选一次也要派 change */
        if (!h) return;
        if (multiple) {
          /* 批量（周边架上架用）：逐张压缩、逐张进本机，按张失败退 inline、
             单张读不进来就跳过——别让一张废图拖垮整批，全部完成后一次 cb。 */
          if (!files.length) return;
          var out = [];
          (function step(i) {
            if (i >= files.length) {
              if (out.length) h.cb(out);
              else if (h.onErr) h.onErr(new Error('一张都读不进来'));
              return;
            }
            /* 压到 900px 再进本机：聊天里的图是给人看的，不是存档。 */
            XZ.readImageScaled(files[i], 900, function (dataUrl) {
              var key = keyOf('img');
              XZ.idbSet(key, dataUrl).then(function () {
                out.push({ key: key }); step(i + 1);
              }).catch(function () {
                out.push({ key: key, inline: dataUrl }); step(i + 1);
              });
            }, function () { step(i + 1); });
          })(0);
        } else {
          var f = files[0];
          if (!f) return;
          XZ.readImageScaled(f, 900, function (dataUrl) {
            var key = keyOf('img');
            XZ.idbSet(key, dataUrl).then(function () {
              h.cb({ key: key });
            }).catch(function () {
              h.cb({ key: key, inline: dataUrl });
            });
          }, function (err) {
            if (h.onErr) h.onErr(err);
          });
        }
      });
      /* 现代浏览器取消选图框会派 cancel（老浏览器不派也无妨：下一次调用
         会直接覆盖 handlers，同一枚 input 不会攒出孤儿节点）。 */
      input.addEventListener('cancel', function () { handlers = null; });
      input.__xzHandlers = function (h) { handlers = h; };
      pickers[k] = input;
    }
    input.__xzHandlers({ cb: cb, onErr: onErr });
    input.click();
  }
  function pickImage(cb, onErr) { pickFiles(false, cb, onErr); }
  function pickImages(cb, onErr) { pickFiles(true, cb, onErr); }

  /* ---------- 语音 ---------- */
  var rec = null, chunks = [], stream = null, recT0 = 0;
  var starting = false;   /* getUserMedia 还在等许可：这期间再点不许开第二路 */
  var recSeq = 0;         /* 代次：取消让还在等的那一声作废，别等它回来才挂上去 */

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
    /* 重入闸：getUserMedia 是异步的，连点两次会在许可弹出来之前排两次请求；
       第一次拿到的 stream 被第二次覆盖、那只 100ms 的钟还盯着全局 rec
       （其实是第二枚），第一路麦克风与定时器都漏着。正在等许可或正在录就当场回绝。 */
    if (starting || (rec && rec.state !== 'inactive')) {
      if (onErr) onErr(new Error('正在录音'));
      return false;
    }
    starting = true;
    var mySeq = ++recSeq;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      /* 许可还没回来就被取消了：把这一路流就地收掉，不再挂到全局，
         也别动 starting（后来新起的那一路还在等许可）。 */
      if (mySeq !== recSeq) { stopStream(s); return; }
      starting = false;
      stream = s;
      var localChunks = chunks = [];
      var mime = pickMime();
      var mr;
      try { mr = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s); }
      catch (e) { mr = new MediaRecorder(s); }
      rec = mr;
      var tickT = 0;
      mr.ondataavailable = function (e) {
        if (e.data && e.data.size) localChunks.push(e.data);
      };
      mr.onstop = function () {
        /* 钟绑在自己这一枚 recorder 的 onstop 上，不再靠全局 rec 碰运气 */
        if (tickT) { clearInterval(tickT); tickT = 0; }
        var type = mr.mimeType || 'audio/webm';
        var blob = new Blob(localChunks, { type: type });
        var dur = Math.max(0.1, (Date.now() - recT0) / 1000);
        if (rec === mr) { rec = null; chunks = []; }
        if (stream === s) stream = null;
        stopStream(s);
        if (onDone) onDone(blob, dur);
      };
      recT0 = Date.now();
      mr.start();
      if (onTick) {
        onTick(0);
        tickT = setInterval(function () {
          /* 只认自己这一路：旁边又起一枚也不会把这只钟挪走/留着不停 */
          if (mySeq !== recSeq || mr.state === 'inactive' || rec !== mr) {
            clearInterval(tickT); tickT = 0; return;
          }
          onTick((Date.now() - recT0) / 1000);
        }, 100);
      }
    }).catch(function (err) {
      /* 被取消后迟到的失败别去 stopTracks——那会把后来新一路的流一起掐掉 */
      if (mySeq !== recSeq) return;
      starting = false;
      stopTracks();
      if (onErr) onErr(err || new Error('麦克风没打开'));
    });
    return true;
  }

  function stopStream(s) {
    if (s && s.getTracks) {
      s.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
    }
  }
  function stopTracks() {
    stopStream(stream);
    stream = null;
  }

  function stopRecord() {
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch (e) { stopTracks(); }
    }
  }

  function cancelRecord() {
    recSeq++;                 /* 让还在等许可的那一声作废 */
    starting = false;
    var mr = rec;
    if (mr && mr.state !== 'inactive') {
      mr.onstop = null;
      try { mr.stop(); } catch (e) {}
    }
    /* mr.onstop 被摘了，它那只 100ms 的钟下一拍会认出代次不对自己收掉 */
    stopTracks();
    rec = null; chunks = []; stream = null;
  }

  /* 存字节并回那把钥匙（2026-11-28）：所有调用方（聊天/字卡库语音、小框语音）
     都拿 then(function(key){ push(media:key) }) 接它——以前 idbSet 成功后
     resolve 空值，语音消息的 media 是空串（听不出来但存不下），这里补上。 */
  function put(key, val) {
    return XZ.idbSet(key, val).then(function () { return key; })
      .catch(function () { throw idbFailSay(); });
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
          /* 只把 Map 那一格让出来，别 revoke：这个 blob: 可能还挂在已经渲出的
             <img>/<audio> 或 --cx-img / --callbg-img 上，revoke 后重载就空白/无声。
             地址留到页面卸载统一收；显式换图/删图仍走下面的 forget() 当场收。 */
          urlCache.delete(urlCache.keys().next().value);
        }
        urlCache.set(key, u);
      }
      return u;
    });
  }

  /* 换掉／删掉一个 key 的字节后要把地址缓存也撤掉，否则聊天卡还会端出旧图。
     普通图片从不原地覆盖，只有原地替换那一类才走这条（原 dvimg: 换图已于 2026-11-26 退场）。 */
  function forget(key) {
    if (!urlCache || !urlCache.has(key)) return;
    try { URL.revokeObjectURL(urlCache.get(key)); } catch (e) {}
    urlCache.delete(key);
  }

  /* 淘汰时不 revoke 的地址，页面关掉时由浏览器一起收；这里只把 Map 清空。 */
  if (urlCache && typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', function () {
      urlCache.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
      urlCache.clear();
    });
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

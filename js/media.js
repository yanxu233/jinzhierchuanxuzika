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

  /* 本机写不进时的内联兜底（2026-12-12）：动图原字节是 Blob 时先转回 dataURL；
     大动图（> XZ.ANIM_INLINE_MAX）一律不兜——消息里的 inline 会落进
     localStorage 那份存档，一张几十 MB 的 GIF 能把整份存档顶爆。
     字符串（压缩过的静图）照旧原样透传。 */
  function inlineFallback(v, done) {
    if (typeof v === 'string') { done(v); return; }
    var cap = XZ.ANIM_INLINE_MAX || 6 * 1024 * 1024;
    if (!v || typeof v !== 'object' || !v.size || v.size > cap) { done(''); return; }
    try {
      var fr = new FileReader();
      fr.onload = function () { done(String(fr.result || '')); };
      fr.onerror = function () { done(''); };
      fr.readAsDataURL(v);
    } catch (e) { done(''); }
  }

  /* ---------- 图片 ----------
     隐藏的 file input 复用一枚（单选／多选各一枚）：以前每点一次选图就往 body
     里塞一个 input，只有 change 才摘；在选图框里点「取消」根本没有 change，
     连点几次就攒几个孤儿节点。现在同一枚反复用——选完把 value 清空（同一张图
     再选一次也照样派 change），回调每次调用前重新挂，不攒节点也不串台。 */
  var pickers = {};
  /* opts.anim（2026-12-06）：动图原样留字节（表情包/聊天图）。见 core 的 readImageScaled */
  function pickFiles(multiple, cb, onErr, opts) {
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
            /* 压到 900px 再进本机：聊天里的图是给人看的，不是存档。
               动图（opts.anim）不过这一道，原样收——压完就只剩第一帧。
               ⚠ picked 可能是 Blob（大动图，2026-12-12）：idbSet 直接收，
               写不进时 inlineFallback 才考虑转 dataURL。 */
            XZ.readImageScaled(files[i], 900, function (picked) {
              var key = keyOf('img');
              XZ.idbSet(key, picked).then(function () {
                out.push({ key: key }); step(i + 1);
              }).catch(function () {
                inlineFallback(picked, function (inl) {
                  if (inl) out.push({ key: key, inline: inl });
                  step(i + 1);
                });
              });
            }, function () { step(i + 1); }, opts);
          })(0);
        } else {
          var f = files[0];
          if (!f) return;
          XZ.readImageScaled(f, 900, function (picked) {
            var key = keyOf('img');
            XZ.idbSet(key, picked).then(function () {
              h.cb({ key: key });
            }).catch(function () {
              inlineFallback(picked, function (inl) {
                if (inl) h.cb({ key: key, inline: inl });
                else if (h.onErr) h.onErr(new Error('这张图存不下本机'));
              });
            });
          }, function (err) {
            if (h.onErr) h.onErr(err);
          }, opts);
        }
      });
      /* 现代浏览器取消选图框会派 cancel（老浏览器不派也无妨：下一次调用
         会直接覆盖 handlers，同一枚 input 不会攒出孤儿节点）。 */
      input.addEventListener('cancel', function () { handlers = null; });
      input.__xzHandlers = function (h) { handlers = h; };
      pickers[k] = input;
    }
    /* opts.srcMenu（2026-12-24）：只有字卡库批量添图（view-cards pickPictures）点名要
       「系统相册 / 浏览文件」那层菜单；其余选图（聊天加图、头像等）不挂标记，直接开系统相册。
       同一枚 input 反复用，每发都要重设/摘掉，别把上一发的标记带到下一发。 */
    if (opts && opts.srcMenu) input.setAttribute('data-srcmenu', '1');
    else input.removeAttribute('data-srcmenu');
    input.__xzHandlers({ cb: cb, onErr: onErr });
    input.click();
  }
  function pickImage(cb, onErr, opts) { pickFiles(false, cb, onErr, opts); }
  function pickImages(cb, onErr, opts) { pickFiles(true, cb, onErr, opts); }

  /* ---------- 音频文件（2026-12-01） ----------
     语音字卡除了现录，也能直接选文件：一段音频一张卡，名字取文件名，
     秒数当场读出来交给调用方记进 voiceDur。字节照旧只进本机 IndexedDB，
     卡里只留 idb: 钥匙——与录音走同一条路。
     单段上限 5MB：再大的多半是整首歌，进库后每次读档都要搬它。 */
  var AUDIO_MAX = 5 * 1024 * 1024;
  var AUDIO_RE = /\.(mp3|wav|ogg|oga|m4a|aac|webm|flac|opus)$/i;
  var audioPicker = null;

  function audioOk(f) {
    if (!f) return false;
    if (f.type && /^audio\//i.test(f.type)) return true;
    return AUDIO_RE.test(f.name || '');
  }
  function audioNameOf(name) {
    return String(name || '').replace(/\.[^.]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 30);
  }
  /* 读真时长：元数据一到就收；2.5 秒还不回（坏文件/格式不认）就当没有。 */
  function audioDurOf(dataUrl) {
    return new Promise(function (res) {
      var a = null, t = 0, done = false;
      function fin(v) {
        if (done) return;
        done = true;
        if (t) clearTimeout(t);
        if (a) { a.onloadedmetadata = null; a.onerror = null; }
        res(v > 0 && isFinite(v) ? v : 0);
      }
      try { a = new Audio(); } catch (e) { res(0); return; }
      t = setTimeout(function () { fin(0); }, 2500);
      a.preload = 'metadata';
      a.onloadedmetadata = function () { fin(a.duration); };
      a.onerror = function () { fin(0); };
      a.src = dataUrl;
    });
  }
  /* cb(list, skipped)：list＝[{key, name, dur}]；skipped＝{big,bad,fail} 给调用方说人话 */
  function pickAudio(cb, onErr) {
    var input = audioPicker;
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.webm,.flac,.opus';
      input.multiple = true;
      input.style.display = 'none';
      document.body.appendChild(input);
      var handlers = null;
      input.addEventListener('change', function () {
        var h = handlers;
        handlers = null;
        var files = Array.prototype.slice.call(input.files || []);
        input.value = '';
        if (!h || !files.length) return;
        var out = [], skipped = { big: 0, bad: 0, fail: 0 };
        (function step(i) {
          if (i >= files.length) {
            if (out.length) h.cb(out, skipped);
            else if (h.onErr) h.onErr(new Error('一段都没读进来'), skipped);
            return;
          }
          var f = files[i];
          if (!audioOk(f)) { skipped.bad++; step(i + 1); return; }
          if (f.size > AUDIO_MAX) { skipped.big++; step(i + 1); return; }
          var r = new FileReader();
          r.onload = function () {
            var dataUrl = r.result;
            /* 有的文件管理器不给 MIME（会读成 data:;base64,…）：格式已在前面按扩展名认过，
               这里只挡彻底读空的情况，别再拿 data:audio 前缀二次筛掉好文件。 */
            if (!dataUrl || String(dataUrl).indexOf('data:') !== 0) { skipped.bad++; step(i + 1); return; }
            audioDurOf(dataUrl).then(function (dur) {
              var key = keyOf('voice');
              XZ.idbSet(key, dataUrl).then(function () {
                out.push({ key: key, name: audioNameOf(f.name), dur: dur });
                step(i + 1);
              }, function () { skipped.fail++; step(i + 1); });
            });
          };
          r.onerror = function () { skipped.fail++; step(i + 1); };
          r.readAsDataURL(f);
        })(0);
      });
      input.addEventListener('cancel', function () { handlers = null; });
      input.__xzHandlers = function (h) { handlers = h; };
      audioPicker = input;
    }
    input.__xzHandlers({ cb: cb, onErr: onErr });
    input.click();
  }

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
  /* 把 Blob 换成带缓存的 objectURL（只给显示用；dataURL 字符串直接透传）。 */
  function blobUrlOf(key, v) {
    if (urlCache && urlCache.has(key)) return urlCache.get(key);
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
  }
  /* 显示专用地址（2026-12-18）：直接读 IDB 原生值——Blob 立刻换 objectURL，
     字符串（老档 dataURL）原样透传。**不走 FileReader.readAsDataURL**：
     个别安卓 WebView（小米 17T Pro 等新系统）上从 IDB 取出的 Blob 转 dataURL
     会失败/卡住，所有 `<img>` 就一直空着；objectURL 是浏览器原生直读，稳且省内存。 */
  function src(key, inline) {
    if (inline) return Promise.resolve(inline);
    if (urlCache && urlCache.has(key)) return Promise.resolve(urlCache.get(key));
    return XZ.idbGet(key, true).then(function (v) {
      if (!v) return null;
      if (typeof v === 'string') return v;
      try { return blobUrlOf(key, v); } catch (e) { return null; }
    }, function () { return null; });
  }
  /* 兼容口径（导出 / 原生桥要 dataURL 时用）：默认仍转成 dataURL 字符串；
     转不出来（返回原生 Blob）就退回 objectURL，至少页面上看得见。 */
  function url(key, inline) {
    if (inline) return Promise.resolve(inline);
    return XZ.idbGet(key).then(function (v) {
      if (!v) return null;
      if (typeof v === 'string') return v;
      return blobUrlOf(key, v);
    });
  }
  /* 明确要 dataURL 的调用方（原生浮窗看图、下载等）：idbGet 正常给字符串；
     万一只能拿回 Blob，再用 objectURL + canvas 兜一次（不依赖 FileReader）。 */
  function dataUrl(key, inline) {
    if (inline) return Promise.resolve(inline);
    return Promise.resolve(XZ.idbGet(key)).then(function (v) {
      if (!v) return '';
      if (typeof v === 'string') return v;
      return new Promise(function (res) {
        try {
          var u = URL.createObjectURL(v), im = new Image();
          im.onload = function () {
            try {
              var c = document.createElement('canvas');
              c.width = im.naturalWidth || 1; c.height = im.naturalHeight || 1;
              c.getContext('2d').drawImage(im, 0, 0);
              var out = c.toDataURL('image/png');
              URL.revokeObjectURL(u);
              res(out);
            } catch (e) { try { URL.revokeObjectURL(u); } catch (e2) {} res(''); }
          };
          im.onerror = function () { try { URL.revokeObjectURL(u); } catch (e) {} res(''); };
          im.src = u;
        } catch (e) { res(''); }
      });
    }, function () { return ''; });
  }
  /* 懒加载兜底（2026-12-18）：有些 WebView 对 loading=lazy 的图（尤其先挂在
     未入文档的片段里、随后才 append 的）不会自动触发加载，看着就是一直空白。
     挂上 src 后等一拍：还连着文档却没载完，就改 eager 并重挂一次 src。 */
  function armImg(img, u) {
    if (!img) return;
    if (u && !img.getAttribute('src')) img.setAttribute('src', u);
    if (img.__xzArmT) return;
    var tries = 0;
    function tick() {
      img.__xzArmT = 0;
      if (!img.isConnected) {
        if (++tries < 6) img.__xzArmT = setTimeout(tick, 500);
        return;
      }
      if (!img.complete) {
        var wasLazy = false;
        try { wasLazy = img.loading === 'lazy'; } catch (e) {}
        if (wasLazy) {
          try { img.loading = 'eager'; } catch (e) {}
          var s = img.getAttribute('src');
          if (s) { try { img.setAttribute('src', s); } catch (e) {} }
        }
      }
    }
    img.__xzArmT = setTimeout(tick, 900);
  }

  /* 换掉／删掉一个 key 的字节后要把地址缓存也撤掉，否则聊天卡还会端出旧图。
     普通图片从不原地覆盖，只有原地替换那一类才走这条（原 dvimg: 换图已于 2026-11-26 退场）。 */
  /* 已缓存地址的同步读数：聊天页重挂（从设置返回）时用它直接写 src，
     不走 .then + 淡入动画——那 0.22s 的半透明淡入会露出底下的气泡色，读作「表情包上闪一层气泡色」。 */
  function cached(key) {
    if (!urlCache || !key || !urlCache.has(key)) return '';
    return urlCache.get(key) || '';
  }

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
    pickAudio: pickAudio,
    putData: putData,
    startRecord: startRecord,
    stopRecord: stopRecord,
    cancelRecord: cancelRecord,
    put: put,
    url: url,
    src: src,
    dataUrl: dataUrl,
    armImg: armImg,
    cached: cached,
    forget: forget,
    keyOf: keyOf
  };
})();

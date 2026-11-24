/* 音讯 · 磁带与本机曲目 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var I = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 8 12l6.5 7"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6.2" cy="12" r="1.25"/><circle cx="12" cy="12" r="1.25"/><circle cx="17.8" cy="12" r="1.25"/></svg>',
    heart: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M10 16.4C5.6 13.4 2.2 10.6 2.2 7.4a3.9 3.9 0 0 1 7.8-.9 3.9 3.9 0 0 1 7.8.9c0 3.2-3.4 6-7.8 9Z"/></svg>',
    prev: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M15 4.6v10.8L7.4 10 15 4.6Z" fill="currentColor" stroke="none"/><path d="M5 4.6v10.8"/></svg>',
    next: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M5 4.6v10.8L12.6 10 5 4.6Z" fill="currentColor" stroke="none"/><path d="M15 4.6v10.8"/></svg>',
    play: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M6.6 4.4 15 10l-8.4 5.6Z" fill="currentColor" stroke="none"/></svg>',
    pause: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M7.6 4.8v10.4M12.4 4.8v10.4"/></svg>'
  };

  var CASS =
    '<svg class="cass" viewBox="0 0 318 196" role="img" aria-label="磁带">' +
    '<rect x="1" y="1" width="316" height="186" rx="12" fill="#f2f2f0" stroke="#d8d0bf" stroke-width="1.4"/>' +
    '<rect x="20" y="16" width="278" height="62" rx="3" fill="#ffffff" stroke="#dcd4c3" stroke-width="1"/>' +
    '<rect x="20" y="16" width="278" height="62" rx="3" fill="none" stroke="#b8ae9c" stroke-opacity=".35" stroke-dasharray="2 3"/>' +
    '<path d="M20 92h278" stroke="#d2d2cf" stroke-width="1"/>' +
    '<rect x="62" y="102" width="194" height="62" rx="8" fill="#ededeb" stroke="#ccccca" stroke-width="1.2"/>' +
    '<rect x="62" y="102" width="194" height="62" rx="8" fill="#7a7264" opacity=".07"/>' +
    '<g stroke="#c6bcaa" stroke-width="1.2" fill="none">' +
    '<circle cx="108" cy="133" r="25" fill="#f7f7f5"/><circle cx="108" cy="133" r="15" fill="#e9e3d6"/>' +
    '<circle cx="108" cy="133" r="5" fill="#d0d0cd" stroke="none"/>' +
    '<g transform="translate(108,133)"><path d="M0 -13V-5M11.3 -6.5 6.9 -2.5M11.3 6.5 6.9 2.5M0 13V5M-11.3 6.5-6.9 2.5M-11.3-6.5-6.9-2.5"/></g>' +
    '<circle cx="210" cy="133" r="25" fill="#f7f7f5"/><circle cx="210" cy="133" r="15" fill="#e9e3d6"/>' +
    '<circle cx="210" cy="133" r="5" fill="#d0d0cd" stroke="none"/>' +
    '<g transform="translate(210,133)"><path d="M0 -13V-5M11.3 -6.5 6.9 -2.5M11.3 6.5 6.9 2.5M0 13V5M-11.3 6.5-6.9 2.5M-11.3-6.5-6.9-2.5"/></g>' +
    '</g>' +
    '<path d="M96 120h24M198 120h24" stroke="#c9bfac" stroke-width=".8" opacity=".6"/>' +
    '<path d="M60 170h198l-16 12H76Z" fill="#e9e3d6" stroke="#d2d2cf" stroke-width="1"/>' +
    '<g fill="#b5b5b1"><circle cx="96" cy="176" r="2.2"/><circle cx="222" cy="176" r="2.2"/><circle cx="76" cy="176" r="2.2"/><circle cx="242" cy="176" r="2.2"/></g>' +
    '<g fill="#d0d0cd" stroke="#bdae99" stroke-width=".6"><circle cx="14" cy="14" r="3"/><circle cx="304" cy="14" r="3"/><circle cx="14" cy="174" r="3"/><circle cx="304" cy="174" r="3"/></g>' +
    '<path d="M30 76h34M254 76h34" stroke="#d2d2cf" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>';

  XZ.ViewYinxun = {
    mount: function (root) {
      var pl = XZ.data.player;
      pl.tracks = pl.tracks || [];
      var audio = new Audio();
      audio.preload = 'metadata';
      var alive = true;
      var urls = {};
      var curId = pl.cur || null;

      root.innerHTML =
        '<div class="view yx">' +
        '<header class="topbar">' +
        '<button class="tb" data-go="home" aria-label="返回">' + I.back + '</button>' +
        '<span class="tb-title">音 讯</span>' +
        '<button class="tb" data-act="more" aria-label="更多">' + I.dots + '</button>' +
        '</header>' +
        '<div class="tb-rule"></div>' +
        '<div class="vbody">' +
        '<div class="yx-wrap"><div class="yx-sheet paper grid">' +
        '<div class="yx-deck">' + CASS +
        '<div class="yx-lab-t" id="yxLab">序字卡</div>' +
        '<div class="yx-lab-s">SIDE A · 01</div>' +
        '<div class="yx-lab-n">录于 11.09<br>夜</div>' +
        '<span class="yx-tagA">手作 · 04</span></div>' +
        '<div class="yx-now"><div class="tt"><h3 id="yxName">还没有曲子</h3>' +
        '<p id="yxSub">加一首本机的歌，它只留在这台设备上</p></div>' +
        '<button class="yx-like" type="button" aria-label="收藏">' + I.heart + '</button></div>' +
        '<div class="yx-prog"><div class="yx-track" id="yxBar"><i></i><b id="yxFill"></b><s id="yxDot"></s></div>' +
        '<div class="yx-times"><span id="yxCur">0:00</span><span id="yxTot">0:00</span></div></div>' +
        '<div class="yx-ctrl">' +
        '<button class="yx-cb" data-act="prev" aria-label="上一首">' + I.prev + '</button>' +
        '<button class="yx-cb play" data-act="play" aria-label="播放">' + I.play + '</button>' +
        '<button class="yx-cb" data-act="next" aria-label="下一首">' + I.next + '</button>' +
        '</div>' +
        '<div class="yx-modes">' +
        '<span class="yx-mode" data-m="one">单曲</span>' +
        '<span class="yx-mode" data-m="loop">循环</span>' +
        '<span class="yx-mode" data-m="shuffle">随机</span>' +
        '</div>' +
        '<div class="yx-list"><div class="hd"><span>本 面 曲 目</span><i></i></div>' +
        '<div id="yxRows"></div>' +
        '<div class="yx-add"><button class="pbtn wide" id="yxAdd" type="button">加 一 首 本 机 的 歌</button>' +
        '<input type="file" accept="audio/*" id="yxFile" hidden></div>' +
        '</div>' +
        '<div class="yx-sideb"><span class="t">SIDE B</span><span class="barcode"></span><span class="n">还 空 着</span></div>' +
        '<span class="sticker yx-s1"><svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round">' +
        '<path d="m11 3.4 2.1 4.7 5 .6-3.6 3.5.9 5.1-4.4-2.4-4.4 2.4.9-5.1L4 8.7l5-.6L11 3.4Z"/></svg></span>' +
        '<span class="sticker yx-s2"></span>' +
        '<span class="sticker yx-s3"><svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1">' +
        '<path d="M13 12c-.9-3.6-3.4-5.8-5.5-4.9-2.1.9-2 3.8.2 5.8-2.5.5-3.8 2.5-3 4.3.8 1.8 3.4 1.8 5.3.1.7 2.4 2.6 3.6 4.3 2.8 1.7-.8 1.7-3.4.1-5.3 2.4-.8 3.6-2.6 2.8-4.3-.8-1.7-3.4-1.7-5.3-.1"/>' +
        '<circle cx="13" cy="13" r="2"/></svg></span>' +
        '</div></div>' +
        '</div>' +
        '</div>';

      var rowsEl = root.querySelector('#yxRows');
      var playBtn = root.querySelector('[data-act="play"]');
      var fill = root.querySelector('#yxFill');
      var dot = root.querySelector('#yxDot');

      function trackById(id) {
        return (pl.tracks || []).filter(function (t) { return t.id === id; })[0] || null;
      }

      function paintNow() {
        var t = trackById(curId);
        root.querySelector('#yxName').textContent = t ? t.name : '还没有曲子';
        root.querySelector('#yxSub').textContent = t
          ? ((t.artist || '本机') + ' · ' + XZ.durText(t.dur))
          : '加一首本机的歌，它只留在这台设备上';
        root.querySelector('#yxLab').textContent = t ? t.name : '序字卡';
        fill.style.width = '0%';
        dot.style.left = '0%';
        root.querySelector('#yxTot').textContent = t ? XZ.durText(t.dur) : '0:00';
        root.querySelector('#yxCur').textContent = '0:00';
      }

      function paintRows() {
        var tracks = pl.tracks || [];
        rowsEl.innerHTML = tracks.length ? tracks.map(function (t, i) {
          return '<div class="yx-row' + (t.id === curId ? ' on' : '') + '" data-id="' + t.id + '">' +
            '<span class="no">' + ('0' + (i + 1)).slice(-2) + '</span>' +
            '<span class="nm">' + XZ.esc(t.name) + '</span>' +
            '<span class="du">' + XZ.durText(t.dur) + '</span>' +
            '<span class="bar"></span></div>';
        }).join('') : '<div class="empty">还没有曲子。</div>';
        rowsEl.querySelectorAll('.yx-row').forEach(function (r) {
          r.addEventListener('click', function () { playTrack(r.dataset.id, true); });
        });
      }

      function paintModes() {
        root.querySelectorAll('.yx-mode').forEach(function (m) {
          m.classList.toggle('on', m.dataset.m === (pl.mode || 'loop'));
        });
      }

      function setPlayIcon() {
        playBtn.innerHTML = audio.paused ? I.play : I.pause;
      }

      function playTrack(id, autoplay) {
        var t = trackById(id);
        if (!t) return;
        curId = id;
        pl.cur = id;
        XZ.save();
        paintNow();
        paintRows();
        XZ.idbGet('track:' + id).then(function (blob) {
          if (!blob) throw new Error('missing');
          if (urls[id]) { try { URL.revokeObjectURL(urls[id]); } catch (e) {} }
          urls[id] = URL.createObjectURL(blob);
          audio.src = urls[id];
          if (autoplay) {
            var p = audio.play();
            if (p && p.catch) p.catch(function () {});
          }
        }).catch(function () {
          XZ.notify.fg({ title: '音讯', body: '这首歌的本机文件找不到了' });
        });
      }

      function toggle() {
        if (!curId) {
          if ((pl.tracks || []).length) playTrack(pl.tracks[0].id, true);
          else root.querySelector('#yxAdd').click();
          return;
        }
        if (audio.paused) {
          if (!audio.src) { playTrack(curId, true); return; }
          var p = audio.play();
          if (p && p.catch) p.catch(function () {});
        } else {
          audio.pause();
        }
      }

      function step(dir) {
        var tracks = pl.tracks || [];
        if (!tracks.length) return;
        if (pl.mode === 'shuffle') {
          var r = tracks[Math.floor(Math.random() * tracks.length)];
          return playTrack(r.id, true);
        }
        var i = tracks.map(function (t) { return t.id; }).indexOf(curId);
        var n = (i < 0 ? 0 : i + dir + tracks.length) % tracks.length;
        playTrack(tracks[n].id, true);
      }

      audio.addEventListener('timeupdate', function () {
        if (!alive) return;
        var d = audio.duration || 0;
        var pct = d ? Math.min(100, (audio.currentTime / d) * 100) : 0;
        fill.style.width = pct + '%';
        dot.style.left = pct + '%';
        root.querySelector('#yxCur').textContent = XZ.durText(audio.currentTime);
        if (d) root.querySelector('#yxTot').textContent = XZ.durText(d);
      });
      audio.addEventListener('play', function () { if (alive) setPlayIcon(); });
      audio.addEventListener('pause', function () { if (alive) setPlayIcon(); });
      audio.addEventListener('ended', function () {
        if (!alive) return;
        if (pl.mode === 'one') { audio.currentTime = 0; audio.play(); return; }
        step(1);
      });

      root.querySelector('#yxBar').addEventListener('click', function (e) {
        if (!audio.duration) return;
        var r = this.getBoundingClientRect();
        var p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        audio.currentTime = audio.duration * p;
      });

      root.querySelector('[data-act="play"]').addEventListener('click', toggle);
      root.querySelector('[data-act="prev"]').addEventListener('click', function () { step(-1); });
      root.querySelector('[data-act="next"]').addEventListener('click', function () { step(1); });
      root.querySelector('[data-go]').addEventListener('click', function () { location.hash = '#/home'; });
      root.querySelectorAll('.yx-mode').forEach(function (m) {
        m.addEventListener('click', function () {
          pl.mode = m.dataset.m;
          XZ.save();
          paintModes();
        });
      });

      root.querySelector('#yxAdd').addEventListener('click', function () {
        root.querySelector('#yxFile').click();
      });
      root.querySelector('#yxFile').addEventListener('change', function () {
        var f = this.files && this.files[0];
        this.value = '';
        if (!f) return;
        var id = XZ.uid('t');
        var name = f.name.replace(/\.[^.]+$/, '');
        XZ.idbSet('track:' + id, f).then(function () {
          var u = URL.createObjectURL(f);
          var probe = new Audio();
          probe.preload = 'metadata';
          var done = false;
          function add(dur) {
            if (done) return;
            done = true;
            try { URL.revokeObjectURL(u); } catch (e) {}
            pl.tracks.push({ id: id, name: name, artist: '本机', dur: dur || 0, size: f.size, t: Date.now() });
            if (!curId) curId = id;
            XZ.save();
            paintRows();
            paintNow();
            XZ.notify.fg({ title: '加好了', body: name });
          }
          probe.onloadedmetadata = function () { add(isFinite(probe.duration) ? probe.duration : 0); };
          probe.onerror = function () { add(0); };
          setTimeout(function () { add(0); }, 2500);
          probe.src = u;
        }).catch(function () {
          XZ.notify.fg({ title: '音讯', body: '这首歌存不进本机（空间或权限问题）' });
        });
      });

      root.querySelector('[data-act="more"]').addEventListener('click', function () {
        XZ.sheet('音 讯',
          '<div class="row"><span class="k">曲目<small>文件只在这台设备上，不进备份</small></span><span class="hint">' + (pl.tracks || []).length + ' 首</span></div>' +
          '<div class="row"><span class="k">清空曲目</span><button class="pbtn ghost" data-a="clear" type="button">清空</button></div>',
          function (bd) {
            bd.querySelector('[data-a="clear"]').addEventListener('click', function () {
              if (!confirm('清空曲目清单？（本机文件不会自动删除）')) return;
              audio.pause();
              audio.removeAttribute('src');
              pl.tracks = [];
              pl.cur = null;
              curId = null;
              XZ.save();
              paintRows();
              paintNow();
              XZ.closeSheet();
            });
          });
      });

      paintRows();
      paintNow();
      paintModes();
      setPlayIcon();
      if (curId) {
        var t0 = trackById(curId);
        if (t0) XZ.idbGet('track:' + curId).then(function (blob) {
          if (!blob) return;
          urls[curId] = URL.createObjectURL(blob);
          audio.src = urls[curId];
        }).catch(function () {});
      }

      return function () {
        alive = false;
        try { audio.pause(); } catch (e) {}
        try { audio.removeAttribute('src'); audio.load(); } catch (e) {}
        Object.keys(urls).forEach(function (k) { try { URL.revokeObjectURL(urls[k]); } catch (e) {} });
      };
    }
  };
})();

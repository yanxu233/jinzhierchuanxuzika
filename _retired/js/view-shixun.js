/* 时讯 · 一张纸上的等待 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var I = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 8 12l6.5 7"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 18.6a2.6 2.6 0 0 0 5.2 0"/><path d="M6.4 18.6h11.2c-.9-1-1.4-2.3-1.4-3.9v-3a4.2 4.2 0 1 0-8.4 0v3c0 1.6-.5 2.9-1.4 3.9Z"/><path d="M12 5.4V4"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6.2" cy="12" r="1.25"/><circle cx="12" cy="12" r="1.25"/><circle cx="17.8" cy="12" r="1.25"/></svg>',
    clock: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"><circle cx="7" cy="7" r="5.4"/><path d="M7 4.2V7l1.9 1.3"/></svg>'
  };

  var STK =
    '<span class="sticker sx-s1 l1"><svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1">' +
    '<path d="M18 16.4c-1.3-5-4.7-8-7.7-6.8-2.9 1.3-2.8 5.3.2 8-3.4.7-5.3 3.4-4.2 5.9 1 2.6 4.7 2.6 7.3.2 1 3.3 3.6 5 6 3.9 2.3-1 2.3-4.7.1-7.3 3.3-1 5-3.6 3.9-5.9-1-2.3-4.7-2.3-7.3-.1"/>' +
    '<circle cx="18" cy="18" r="2.7"/></svg></span>' +
    '<span class="sticker sx-s2 l1"><svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round">' +
    '<path d="m11 3.4 2.1 4.7 5 .6-3.6 3.5.9 5.1-4.4-2.4-4.4 2.4.9-5.1L4 8.7l5-.6L11 3.4Z"/></svg></span>' +
    '<span class="sticker sx-s3 l2"><svg viewBox="0 0 38 30" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M19 15c-3-5.6-7.6-9.4-10.4-7.5-2.8 1.9-1.9 7.5 1.9 9.4-3.8.9-5.7 5.6-2.8 7.5 2.8 1.9 8.5-1.9 11.3-7.5"/>' +
    '<path d="M19 15c3-5.6 7.6-9.4 10.4-7.5 2.8 1.9 1.9 7.5-1.9 9.4 3.8.9 5.7 5.6 2.8 7.5-2.8 1.9-8.5-1.9-11.3-7.5"/>' +
    '<path d="M19 8.4v13.2"/></svg></span>' +
    '<span class="sticker sx-s4 l2"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1">' +
    '<path d="M7 12C3.9 9.8 1.4 7.8 1.4 5.5a2.8 2.8 0 0 1 5.6-.7 2.8 2.8 0 0 1 5.6.7c0 2.3-2.5 4.3-5.6 6.5Z"/></svg></span>' +
    '<span class="sticker sx-s5 l2"></span>' +
    '<span class="sticker sx-s6 l3"><svg viewBox="0 0 26 54" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round">' +
    '<path d="M13 4v22" stroke-dasharray="1 5"/><path d="M6 34c4 2 8 6 7 12" stroke-dasharray="1 5"/>' +
    '<path d="M6.4 30.6 9 34l-4.6.4" stroke-linejoin="round"/></svg></span>' +
    '<span class="sticker sx-s7 l3"><svg viewBox="0 0 25 25" fill="none" stroke="currentColor" stroke-width="1">' +
    '<path d="M12.5 11.4c-.9-3.5-3.3-5.6-5.4-4.7-2 .9-1.9 3.7.2 5.6-2.4.5-3.7 2.4-2.9 4.1.7 1.8 3.3 1.8 5.1.1.7 2.3 2.5 3.5 4.1 2.7 1.6-.7 1.6-3.3.1-5.1 2.3-.7 3.5-2.5 2.7-4.1-.7-1.6-3.3-1.6-5.1-.1"/>' +
    '<circle cx="12.5" cy="12.5" r="1.9"/></svg></span>';

  function signLines(s) {
    var t = String(s || '').trim();
    if (!t) return 'I keep the hours<br>you left behind.';
    var words = t.split(/\s+/);
    if (words.length < 4) return XZ.esc(t);
    var best = 1, diff = 1e9;
    for (var i = 1; i < words.length; i++) {
      var a = words.slice(0, i).join(' ').length;
      var d = Math.abs(a - (t.length - a));
      if (d < diff) { diff = d; best = i; }
    }
    return XZ.esc(words.slice(0, best).join(' ')) + '<br>' + XZ.esc(words.slice(best).join(' '));
  }

  XZ.ViewShixun = {
    mount: function (root) {
      var book = XZ.sxBook();
      if (!book.nextAt) {
        /* 第一次进这一页：先给一封，别让整张纸空着；之后按 1 秒 ~ 24 小时随机 */
        book.nextAt = Date.now() + 9000 + Math.random() * 11000;
        XZ.save();
      }

      root.innerHTML =
        '<div class="view sx">' +
        '<header class="topbar">' +
        '<button class="tb" data-go="home" aria-label="返回">' + I.back + '</button>' +
        '<span class="tb-title">时 讯</span>' +
        '<button class="tb" data-act="notif" aria-label="提醒">' + I.bell + '</button>' +
        '<button class="tb" data-act="more" aria-label="更多">' + I.dots + '</button>' +
        '</header>' +
        '<div class="tb-rule"></div>' +
        '<div class="vbody">' +
        '<div class="sx-wrap">' +
        '<div class="sx-sheet paper grid">' +
        '<div class="sx-tab ptab"><em></em>时 讯</div>' +
        '<header class="sx-head">' +
        '<div class="sx-photo photo"><span class="tape"></span><div class="sx-face"></div>' +
        '<span class="ptag tag"><i></i>手作 · 01</span></div>' +
        '<div class="sx-meta">' +
        '<div class="sx-who"><b class="sx-name"></b><span class="dot"></span><em class="sx-time"></em></div>' +
        '<div class="sx-quote">' +
        '<svg class="clip" viewBox="0 0 15 30" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round">' +
        '<path d="M11.4 8.6v13.2a3.6 3.6 0 0 1-7.2 0V6.4a2.4 2.4 0 0 1 4.8 0v14.4a1.2 1.2 0 0 1-2.4 0V8.2"/></svg>' +
        '<p class="sx-sign"></p></div>' +
        '</div>' +
        '</header>' +
        '<div class="sx-rule"></div>' +
        '<div class="sx-body" id="sxBody"></div>' +
        '<footer class="sx-foot">' +
        '<span class="tag"><i></i><span id="sxNo">NO. 0042</span></span>' +
        '<span class="barcode"></span>' +
        '<span class="stamp">时<br>讯</span>' +
        '</footer>' +
        '<div class="sx-stk">' + STK + '</div>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '<div class="composer">' +
        '<button class="cbtn" data-act="cards" aria-label="字卡">' +
        '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="4" width="11.2" height="10" rx="1.6"/><path d="M6.2 7.2h5.6M6.2 9.8h4"/></svg></button>' +
        '<input id="sxInput" class="cinput" placeholder="写一句…" enterkeyhint="send" autocomplete="off">' +
        '<button class="send" id="sxSend" type="button">寄 出</button>' +
        '</div>' +
        '</div>';

      var body = root.querySelector('#sxBody');
      var input = root.querySelector('#sxInput');
      var noEl = root.querySelector('#sxNo');

      root.querySelector('.sx-face').innerHTML = XZ.faceHTML();
      root.querySelector('.sx-name').textContent = XZ.data.profile.name;
      root.querySelector('.sx-sign').innerHTML = signLines(XZ.data.profile.sign);
      document.body.dataset.stk = String(XZ.data.settings.stickers == null ? 1 : XZ.data.settings.stickers);

      function render() {
        var msgs = book.msgs;
        var html = '';
        if (!msgs.length) {
          html += '<p class="hint" style="margin:2px 0 14px">这一页还没写字。雾、窗、一句轻一点的话——先等一会儿。</p>';
        }
        msgs.slice(-60).forEach(function (m) {
          if (m.from === 'me') {
            html += '<div class="sx-mine">' + XZ.esc(m.text) +
              '<span class="mt">' + XZ.hm(m.t) + ' · 已寄出</span></div>';
          } else {
            html += '<p><span class="sx-stamp-t">' + XZ.hm(m.t) + '</span>' + XZ.esc(m.text) + '</p>';
          }
        });

        var left = (book.nextAt || 0) - Date.now();
        html += '<button class="sx-wait" id="sxWait" type="button">' + I.clock +
          '下一封 · 还有 <b>' + XZ.leftText(Math.max(0, left)) + '</b></button>';

        body.innerHTML = html;
        var wait = body.querySelector('#sxWait');
        if (wait) {
          wait.addEventListener('click', function () {
            if (book.nextAt - Date.now() > 6000) {
              book.nextAt = Date.now() + 1500;
              XZ.save();
              render();
            }
          });
        }
        var last = msgs.length ? msgs[msgs.length - 1].t : Date.now();
        root.querySelector('.sx-time').textContent = XZ.hm(last);
        noEl.textContent = 'NO. ' + String(100 + msgs.length).padStart(4, '0') + ' · ' + XZ.dayLabel(last).replace(/\s+/g, ' ').replace('　', '');
      }

      var ticker = setInterval(function () {
        var el = body.querySelector('#sxWait b');
        if (!el) return;
        el.textContent = XZ.leftText(Math.max(0, book.nextAt - Date.now()));
      }, 1000);

      function send() {
        var t = input.value.trim();
        if (!t) return;
        book.msgs.push({ id: XZ.uid('s'), from: 'me', text: t, t: Date.now() });
        input.value = '';
        /* 你发一句，它必回；什么时候回仍按 1 秒 ~ 24 小时随机 */
        XZ.sxSchedule(book);
        XZ.touch();
        setTimeout(function () {
          var sc = root.querySelector('.vbody');
          if (sc) sc.scrollTop = sc.scrollHeight;
        }, 30);
      }

      root.querySelector('#sxSend').addEventListener('click', send);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); }
      });
      root.querySelector('[data-go]').addEventListener('click', function () { location.hash = '#/home'; });
      root.querySelector('[data-act="notif"]').addEventListener('click', function () {
        XZ.notify.ask().then(function (r) {
          XZ.data.settings.notif = (r === 'granted');
          XZ.save();
          XZ.notify.fg({ title: '提醒', body: r === 'granted' ? '新的一封会用系统通知告诉你。' : '没拿到通知权限（' + r + '）。' });
        });
      });
      root.querySelector('[data-act="more"]').addEventListener('click', function () {
        XZ.sheet('时 讯',
          '<div class="row"><span class="k">给这一页的话<small>你和 TA 的话只记在时讯，不进传讯</small></span></div>' +
          '<div class="row"><span class="k">本次等待</span><span class="hint">' + XZ.leftText(Math.max(0, book.nextAt - Date.now())) + '</span></div>' +
          '<div class="row"><span class="k">清空这一页</span><button class="pbtn ghost" data-a="clear" type="button">清空</button></div>',
          function (bd) {
            bd.querySelector('[data-a="clear"]').addEventListener('click', function () {
              if (!confirm('清空时讯这一本？')) return;
              book.msgs = [];
              XZ.sxSchedule(book);
              XZ.touch();
              XZ.closeSheet();
            });
          });
      });

      function onData() { render(); }
      document.addEventListener('xz:data', onData);
      render();
      XZ.markSeen('shixun');

      return function () {
        document.removeEventListener('xz:data', onData);
        clearInterval(ticker);
      };
    }
  };
})();

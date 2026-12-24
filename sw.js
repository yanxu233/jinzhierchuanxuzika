/* 序字卡 · Service Worker
   只做两件事：壳缓存（离线能开）＋ 版本换代清旧。
   不做后台推送/定时同步 —— 通知走页面侧（见 js/notify.js）。 */
const VER = 'xz-v120653';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  /* 外观三层：变量 → 结构与零件 → 页面排法，季节层最后盖上。 */
  /* pen/wax/card/fiber 四张纹理 JPG 2026-11-21 摘出壳缓存：
     全站 css/js 已零引用（只在注释里提过），留在壳里＝每个新访客
     白下 856KB。文件本身还留在 assets/ 当素材，只是不再预拉。 */
  /* assets/splash/ 那一批（天气八张、雨滴两张）2026-11-24 全删：开屏窗外
     2026-11-24 十五改起只认用户自己传的照片，内置图一张不留。 */
  './css/themes.css',
  './css/muse.css',
  './css/muse-views.css',
  './css/winter.css',
  './js/version.js',
  './js/diag.js',
  './js/changelog.js',
  './js/changelog-head.js',
  './js/seed.js',
  './js/core.js',
  './js/input-ce.js',
  './js/care.js',
  './js/takeout-art.js',
  './js/archive-idb.js',
  './js/lang-table.js',
  './js/lang-en.js',
  './js/lang.js',
  './js/sound.js',
  './js/native.js',
  './js/notify.js',
  './js/keepalive.js',
  './js/cardio.js',
  './js/vendor/fflate.js',
  './js/divine.js',
  './js/stickers.js',
  './js/media.js',
  './js/img-source.js',
  './js/minimax.js',
  './js/viewport.js',
  './js/ask.js',
  './js/ask-ai.js',
  './js/survey.js',
  './js/bubbles.js',
  './js/paper.js',
  './js/sparks.js',
  './js/ta-rua.js',
  './js/calm.js',
  './js/knock.js',
  './js/together.js',
  './js/glyph.js',
  './js/spirit.js',
  './js/period.js',
  './js/view-cards.js',
  './js/shop-art.js',
  './js/gift-panel.js',
  './js/view-chuanxun.js',
  './js/view-shop.js',
  './js/view-letter.js',
  './js/view-xinxun.js',
  './js/view-glyph.js',
  './js/view-profile.js',
  './js/view-spirit.js',
  './js/view-rua.js',
  './js/view-period.js',
  './js/view-radio.js',
  './js/winter.js',
  './js/boot.js',
  './js/custom-look.js',
  './js/backnav.js',
  './js/diary.js',
  './js/watch.js',
  './js/app.js',
  './js/swipe-nav.js',
  './js/update-check.js',
  /* 冬季那几件：地平线雪原、雪花遮罩。
     氛围层缺一张会露出硬边，所以这几张必须进壳缓存。
     ⚠ 雪花是 CSS 遮罩引的，缺了就只剩雪点。
     （霜角 frost-corner.svg 2026-11-19 撤下，不再进壳。）
     ⚠ 聊天页那两张霜枝底 chat-snow.webp / chat-snow-night.webp
       2026-11-28 按用户口径「把聊天页面默认的背景图片删掉」整段退场：
       CSS 已零引用，不再预拉（老缓存随 VER 换代清掉）。素材文件留源码仓留档。 */
  './assets/winter/horizon-snow.webp',
  './assets/winter/art/snowflake-ornate.svg'
];

/* 页面引脚本/样式都带 ?v= 发版号（刷新缓存用），壳清单里却是不带号的裸路径。
   caches.put / caches.match 按完整 URL 精确比对——带着 ?v= 去取一定落空，
   离线就老实回 504，明明壳里躺着同一份文件。入库和取件都先过这把归一化：
   只摘 v，别的查询串（cid、scope 之类）原样留着。 */
function cacheKey(u) {
  try {
    const x = new URL(typeof u === 'string' ? u : u.url, location.href);
    x.searchParams.delete('v');
    return x.href;
  } catch (e) {
    return typeof u === 'string' ? u : (u && u.url) || '';
  }
}

self.addEventListener('install', (e) => {
  /* 逐件入壳：addAll 是一锤子买卖，清单里任何一件 404 就整批 reject，
     skipWaiting 跟着不跑，新 worker 一直挂在 waiting。一件坏图不该拖住换代。
     ⚠ 每一件都用 cache:'reload' 抓（2026-12-04）：c.add(url) 走的是浏览器
     HTTP 缓存，GitHub Pages 给静态文件 max-age=600 —— 十分钟内来过的设备
     会把**上一次部署**的字节装进这一代壳，于是「新 HTML ＋ 旧 core.js」混着
     跑（荣耀 50 / Edge「字卡库无法显示：t.drawerCfg is not a function」真因）。
     reload 绕过 HTTP 缓存直接回源，装进来的就是这一次部署的字节。
     与 build-dist 的资源戳是一对：一个让 URL 每次都变，一个让内容对得上。 */
  e.waitUntil(
    caches.open(VER)
      .then((c) => Promise.all(SHELL.map((u) =>
        c.add(new Request(cacheKey(u), { cache: 'reload' }))
          .then(() => ({ u: cacheKey(u), ok: 1 }), () => ({ u: cacheKey(u), ok: 0 })))))
      .then((got) => {
        /* 一件坏图不该拖住换代（原意）；但**整批都没装上**是另一回事：
           升级时正好断网（地铁、弱网，手机上很常见），几十件全被吞掉，
           这里照旧 skipWaiting ＋ activate 删旧壳 → 用户下一次打开就是空壳白屏，
           卡在开屏连聊天页都进不去。
           ⚠ 判据按**文件种类**，不按件数：SHELL 里 './' 与 './index.html' 是同一份，
             数件数会把它算成两件、照样放行（2026-12-06 量具当场抓到）。
             首页与 core.js 都到手才算这一代可交付；不够就删掉半成品、留在 waiting，
             旧壳继续服务，下次联网再装。 */
        const okUrls = got.filter((x) => x.ok).map((x) => x.u);
        const hasIndex = okUrls.some((u) => /\/index\.html$/.test(u) || /\/$/.test(u));
        const hasCore = okUrls.some((u) => /\/js\/core\.js$/.test(u));
        if (hasIndex && hasCore) return self.skipWaiting();
        return caches.delete(VER);
      })
      .catch(() => {})
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  /* 线上版本探测文件（js/update-check.js 拉它）永远回源，不进壳缓存：
     它要看的正是「线上最新一份」，缓存起来就等于一直报旧版本；而且请求带
     时间戳，缓存还会无限涨。断网时回落到壳里那份（从没进过壳就是 504）。 */
  if (/\/version\.json$/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => offline(req)));
    return;
  }
  async function fetchAndCache(request) {
    /* 页面自己带 cache:'reload' 来的请求（js/update-check.js 点「立即刷新」时
       会把本页引的那批 JS/CSS 各抓一遍）必须把 reload 一路传下去：它要的是
       **绕过浏览器 HTTP 缓存**（GitHub Pages max-age=600；没盖戳的部署 URL 又不变，
       照 no-cache 走还可能吃到上一份）。其余照旧 revalidate。 */
    const mode = request.cache === 'reload' ? 'reload' : 'no-cache';
    const res = await fetch(request, { cache: mode });
    const copy = res.clone();
    caches.open(VER).then((c) => c.put(cacheKey(request), copy)).catch(() => {});
    return res;
  }
  function offline(request) {
    return caches.match(cacheKey(request)).then((hit) => {
      /* 离线兜底：只有「开页面」才回首页。
         脚本/样式取不到就老实 504 —— 把 index.html 当 JS 返回，
         浏览器会拿 HTML 去解析脚本，报一堆看不懂的错，
         而且那个脚本等于没加载（开屏会变成一片空白，只有几行字）。 */
      if (hit) return hit;
      if (request.mode === 'navigate') return caches.match('./index.html');
      return new Response('', { status: 504, statusText: 'offline' });
    });
  }
  /* 带 ?v= 的 JS/CSS 是内容寻址资源：版本一变 URL 必变，缓存优先不会吃到旧文件，
     还能把 GitHub Pages 回源与 Cache Storage 写入从第二次加载的关键路径上拿掉。
     HTML／manifest／未版本化资源仍走网络优先，开发期刷新照旧立即生效。 */
  if (url.searchParams.has('v')) {
    /* 页面比我这枚壳新（?v= 大于本文件 VER）：**别拿旧壳顶**（2026-12-01 晚）。
       缓存键按路径归一化（cacheKey 摘掉 v），所以旧 worker 手里那份 js/core.js
       对任何 ?v= 都命中；更新发出去的头一两次打开，页面拿到的就是旧 JS——
       「旧代码读新存档」会把认不出的桶读掉、再整份写回，这正是丢数据的老路，
       也是「修了还反复」的一种来源。这里直接走网络（不写进旧壳，别污染它）；
       断网时仍回落到缓存里那份旧文件，离线照旧能开。 */
    const reqV = Number(url.searchParams.get('v')) || 0;
    const myV = Number((VER.match(/(\d+)/) || [])[1]) || 0;
    if (reqV > myV) {
      e.respondWith(fetch(req, { cache: 'no-cache' }).catch(() => offline(req)));
    } else {
      e.respondWith(caches.match(cacheKey(req)).then((hit) => hit || fetchAndCache(req)).catch(() => offline(req)));
    }
  } else {
    e.respondWith(fetchAndCache(req).catch(() => offline(req)));
  }
});

self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  const data = (n && n.data) || {};
  try { n.close(); } catch (err) {}
  const target = data.url || './index.html';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    /* 页面还活着：把点击交给它自己走（已挂 XZ.notify.openChat / openLetter，不整页重载）；
       没有活着的同源页面才打开带路由参数的地址，冷启动由路由的 ?cid= / ?open= 接住。 */
    for (const c of list) {
      if (c.url && c.url.indexOf(location.origin) === 0) {
        try { c.postMessage({ type: 'xz:notify-click', data: data }); } catch (err) {}
        if (c.focus) { try { c.focus(); } catch (err2) {} return; }
      }
    }
    return clients.openWindow(target);
  }));
});

/* 页面读到会话 / 点开信件后，把对应会话留在通知栏里的系统通知收掉（yanio 同口径） */
self.addEventListener('message', (e) => {
  const d = (e && e.data) || {};
  if (d.type !== 'xz:notify-clear') return;
  const route = String(d.route || '');
  const cid = String(d.cid || '');
  const before = Math.max(0, Number(d.before) || 0);
  e.waitUntil(Promise.resolve().then(() => self.registration.getNotifications()).then((list) => {
    return Promise.all((list || []).map((n) => {
      const nd = (n && n.data && typeof n.data === 'object') ? n.data : {};
      if (route && String(nd.route || '') !== route) return null;
      if (route === 'chat' && cid && String(nd.cid || '') && String(nd.cid) !== cid) return null;
      if (before > 0) {
        const at = Number(nd.at) || Number(n && n.timestamp) || 0;
        if (at > before) return null;
      }
      try { n.close(); } catch (err) {}
      return null;
    }));
  }).catch(() => {}));
});

/* 用户手动划掉 / 关闭了系统通知：告诉页面清掉本地同会话计数并刷新汇总 */
self.addEventListener('notificationclose', (e) => {
  const n = e.notification;
  const data = (n && n.data) || {};
  if (!data.route && !data.conv) return;
  const msg = {
    type: 'xz:notify-closed',
    route: String(data.route || ''),
    cid: String(data.cid || ''),
    at: Number(data.at) || 0,
    tag: (n && n.tag) || ''
  };
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    (list || []).forEach((c) => {
      try { c.postMessage(msg); } catch (err) {}
    });
  }).catch(() => {}));
});

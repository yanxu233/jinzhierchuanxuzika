/* 序字卡 · Service Worker
   只做两件事：壳缓存（离线能开）＋ 版本换代清旧。
   不做后台推送/定时同步 —— 通知走页面侧（见 js/notify.js）。 */
const VER = 'xz-v120112';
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
  './js/seed.js',
  './js/core.js',
  './js/lang-table.js',
  './js/lang.js',
  './js/sound.js',
  './js/native.js',
  './js/notify.js',
  './js/keepalive.js',
  './js/cardio.js',
  './js/divine.js',
  './js/stickers.js',
  './js/media.js',
  './js/minimax.js',
  './js/cutout.js',
  './js/viewport.js',
  './js/ask.js',
  './js/glyph.js',
  './js/box.js',
  './js/cabinet.js',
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
  './js/view-box.js',
  './js/view-cabinet.js',
  './js/view-profile.js',
  './js/view-spirit.js',
  './js/view-period.js',
  './js/winter.js',
  './js/boot.js',
  './js/custom-look.js',
  './js/backnav.js',
  './js/app.js',
  './js/swipe-nav.js',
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
     skipWaiting 跟着不跑，新 worker 一直挂在 waiting。一件坏图不该拖住换代。 */
  e.waitUntil(
    caches.open(VER)
      .then((c) => Promise.all(SHELL.map((u) => c.add(cacheKey(u)).catch(() => {}))))
      .then(() => self.skipWaiting())
      .catch(() => { self.skipWaiting(); })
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
  async function fetchAndCache(request) {
    const res = await fetch(request, { cache: 'no-cache' });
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
    e.respondWith(caches.match(cacheKey(req)).then((hit) => hit || fetchAndCache(req)).catch(() => offline(req)));
  } else {
    e.respondWith(fetchAndCache(req).catch(() => offline(req)));
  }
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './index.html';
  e.waitUntil(clients.matchAll({ type: 'window' }).then((list) => {
    for (const c of list) { if (c.url.indexOf(location.origin) === 0) { c.focus(); return; } }
    return clients.openWindow(target);
  }));
});

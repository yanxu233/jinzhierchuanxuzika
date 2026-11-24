/* 序字卡 · Service Worker
   只做两件事：壳缓存（离线能开）＋ 版本换代清旧。
   不做后台推送/定时同步 —— 通知走页面侧（见 js/notify.js）。 */
const VER = 'xz-v112230';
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
  './js/ask.js',
  './js/player.js',
  './js/glyph.js',
  './js/box.js',
  './js/cabinet.js',
  './js/spirit.js',
  './js/period.js',
  './js/view-player.js',
  './js/view-cards.js',
  './js/view-chuanxun.js',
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
  './js/app.js',
  /* 冬季那几件：地平线雪原、雪花遮罩。
     氛围层缺一张会露出硬边，所以这几张必须进壳缓存。
     ⚠ 雪花是 CSS 遮罩引的，缺了就只剩雪点。
     （霜角 frost-corner.svg 2026-11-19 撤下，不再进壳。） */
  './assets/winter/horizon-snow.webp',
  './assets/winter/chat-snow.webp',
  './assets/winter/chat-snow-night.webp',
  './assets/winter/art/snowflake-ornate.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VER).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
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
  /* 网络优先：开发期改了文件刷新就生效；离线才回落缓存。
     （缓存优先那一版会把旧 JS 一直喂给页面，改完像没改一样，早期别用。）
     cache:'no-cache' 是关键——不加的话 fetch 也会走浏览器的 HTTP 缓存，
     命中就把旧 JS 再存回 Cache Storage，越存越旧；加了一定回源校验。 */
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(VER).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req).then((hit) => {
      /* 离线兜底：只有「开页面」才回首页。
         脚本/样式取不到就老实 504 —— 把 index.html 当 JS 返回，
         浏览器会拿 HTML 去解析脚本，报一堆看不懂的错，
         而且那个脚本等于没加载（开屏会变成一片空白，只有几行字）。
         ⚠ 壳缓存清单必须跟 index.html 里引的脚本一一对应，
           少一个就等于离线时少一个功能（2026-11-18 踩过：
           js/boot.js 漏了，离线时开屏一片空白）。 */
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('./index.html');
      return new Response('', { status: 504, statusText: 'offline' });
    }))
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './index.html';
  e.waitUntil(clients.matchAll({ type: 'window' }).then((list) => {
    for (const c of list) { if (c.url.indexOf(location.origin) === 0) { c.focus(); return; } }
    return clients.openWindow(target);
  }));
});

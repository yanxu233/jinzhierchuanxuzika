/* ===========================================================
   _smoke_box_cut_shape.cjs — 谷子形制 二版（自选＋预览）＋抠图去背（2026-11-20）
   跑法：node tools/_smoke_box_cut_shape.cjs（自起 8797 server）

   口径：
   · 形制二版：不再按类目自动套——枚上带 sh（编辑层挑的），不挑＝plain＝原图。
     merchShapeOf(it) 读 it.sh（不认的回 plain）、merchFaceHTML(it,img) 包壳；
     编辑层 #bxEdShape 八枚预览（原图＋七副，预览用这枚自己的图），挑中即存
     即生效；架上、头卡、聊天卡、详情层、存图 canvas 同一套（m.box.sh 随卡走）。
   · 抠图：js/cutout.js 全离线 canvas。XZ.cutAuto＝一键智能去背
     （边缘种子泛洪，背景太满 cb(png,true) 不动手）；XZ.openCutout＝
     编辑器（智能去背＋点哪抹哪＋橡皮/还原＋容差三档＋笔粗三档＋撤一步/重置），
     自建 overlay 叠在当前 sheet 之上（confirm 同一条路，不关底下的批量 sheet）。
     编码必须 PNG（webp 在 Safari 编不出、JPEG 没 alpha）。
   · 落库：XZ.media.putData → IDB 新钥匙（失败退 inline）；XZ.boxSet 补
     k/in 两格——换图只动池枚，历史聊天卡 m.box 自足不受影响。
   · 批量上架缩略图 ✂ 角标（i 非 button）＋「已抠」态 ＋ 一键智能去背。

   量这些（全带反向对照）：
   1. merchShapeOf：默认/陌生 sh 一律 plain，带合法 sh 才认；merchFaceHTML 只在
      带 sh 时包 .bx-sh.sh-* 壳。
   2. 页面渲染：没挑形制的格子里没有壳；挑了徽章/立牌的格子有对应壳、
      plain 仍然无壳。
   3. 编辑层形制选择器：八枚预览在位、当前项描边、点选即存即生效、刷新持久。
   4. 拆一枚带形制的：头卡/聊天卡/详情层/存图 canvas 都按 m.box.sh 走。
   5. 合成图（纯底＋中央圆）智能去背：四角 alpha=0、中心 alpha=255。
   6. 单色图 skipped=true（背景太满不动手）。
   7. 编辑器：开在批量 sheet 之上、工具齐、Esc 只关编辑器、
      智能去背＋就这样新钥匙给 PNG、底下的 sheet 活着。
   8. putData 落 IDB / IDB 桩失败退 inline。
   9. 编辑层重抠端到端：点 #bxEdCut → 编辑器 → 去＋定 → 枚换新钥匙、
      旧钥匙作废、编辑层还开着、刷新持久。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8797;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-boxcut-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(180);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash, sel) => {
      /* 冷启动一律落回聊天页（boot 抹 hash）——先落首页，再站内切 hash（量具同款口径） */
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view.cx')`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(150); }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!document.querySelector(${JSON.stringify(sel || '.view.cx')})`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时：' + hash);
    };

    console.log('\n=== 谷子形制＋抠图去背（#/box）===');
    await nav('#/home', '.view.cx');

    /* -- 1. 形制二版口径：默认/陌生一律 plain，带合法 sh 才认 -- */
    const map = await ev(`(function(){
      var f = XZ.merchShapeOf;
      return {
        none: [f({}), f({sh: ''}), f({sh: 'xxx'}), f(null)].join(','),
        set: [f({sh: 'badge'}), f({sh: 'badge-sq'}), f({sh: 'plush'})].join(','),
        shapes: (XZ.MERCH_SHAPES || []).join(',')
      };
    })()`);
    ok('形制二版：不挑＝原图；枚上带合法 sh 才认；七副形制在册',
      map.none === 'plain,plain,plain,plain' && map.set === 'badge,badge-sq,plush' &&
      map.shapes === 'badge,badge-sq,charm,stand,paper,sticker,plush', JSON.stringify(map));

    /* -- 2. merchFaceHTML：没 sh 原样返回，带 sh 才包壳 -- */
    const face = await ev(`(function(){
      var img = '<img class="bx-th" alt="t">';
      return {
        plain: XZ.merchFaceHTML({}, img),
        wrap: XZ.merchFaceHTML({sh: 'badge'}, img),
        empty: XZ.merchFaceHTML({sh: 'paper'}, '')
      };
    })()`);
    ok('merchFaceHTML：没 sh 原样返回 img；带 sh 包 .bx-sh.sh-* 壳（空图也包）',
      face.plain === '<img class="bx-th" alt="t">' &&
      face.wrap === '<span class="bx-sh sh-badge"><img class="bx-th" alt="t"></span>' &&
      face.empty === '<span class="bx-sh sh-paper"></span>', JSON.stringify(face));

    /* -- 3. 页面渲染：三枚都没挑形制 → 无壳；挑了徽章/立牌 → 有对应壳；
        没挑的那枚仍然无壳（钥匙里放真字节，别被「图不见了」占了位） -- */
    const tinyPng = await ev(`(function(){
      var c = document.createElement('canvas'); c.width = 40; c.height = 40;
      var g = c.getContext('2d'); g.fillStyle = '#8899aa'; g.fillRect(0, 0, 40, 40);
      return c.toDataURL('image/png');
    })()`);
    const inject = await ev(`(function(){
      var png = ${JSON.stringify(tinyPng)};
      return Promise.all(['img-sh-a', 'img-sh-b', 'img-sh-c'].map(function (k) {
        return XZ.idbSet(k, png);
      })).then(function () {
        XZ.data.boxPool = [];
        var a = XZ.boxAdd({ name: '圆徽章', k: 'img-sh-a', cat: '徽章', p: 800 });
        var b = XZ.boxAdd({ name: '小立牌', k: 'img-sh-b', cat: '亚克力立牌', p: 2500 });
        var c = XZ.boxAdd({ name: '帆布包', k: 'img-sh-c', cat: '单肩包', p: 4500 });
        return [a.id, b.id, c.id].join(',');
      });
    })()`);
    const ids = String(inject).split(',');
    await nav('#/box', '.bpage');
    await click('[data-t="me"]');
    const cells1 = await ev(`(function(){
      var grid = document.querySelector('#bxMyZone .bx-grid');
      return { n: grid ? grid.querySelectorAll('.bx-c').length : 0,
        wrap: grid ? grid.querySelectorAll('.bx-sh').length : 0 };
    })()`);
    ok('没挑形制：三枚格子都直接显示原图，没有任何壳',
      cells1.n === 3 && cells1.wrap === 0, JSON.stringify(cells1));
    await ev(`(function(){
      XZ.boxSet(${JSON.stringify(ids[0])}, {sh: 'badge'});
      XZ.boxSet(${JSON.stringify(ids[1])}, {sh: 'stand'});
      return 1;
    })()`);
    await nav('#/home', '.view.cx');
    await nav('#/box', '.bpage');
    await click('[data-t="me"]');
    const cells2 = await ev(`(function(){
      var grid = document.querySelector('#bxMyZone .bx-grid');
      var cs = grid ? Array.from(grid.querySelectorAll('.bx-c')) : [];
      function shellOf(el) {
        var s = el.querySelector('.bx-sh');
        return s ? s.className.replace('bx-sh', '').trim() : '';
      }
      return { n: cs.length, a: shellOf(cs[0]), b: shellOf(cs[1]), c: shellOf(cs[2]) };
    })()`);
    ok('挑了形制：徽章枚挂 .sh-badge、立牌枚挂 .sh-stand、没挑的仍然原图',
      cells2.n === 3 && cells2.a === 'sh-badge' && cells2.b === 'sh-stand' && cells2.c === '',
      JSON.stringify(cells2));

    /* -- 3a. 编辑层形制选择器：八枚预览、当前项描边、点选即存即生效 -- */
    await ev(`(function(){
      var cs = document.querySelectorAll('#bxMyZone .bx-c');
      if (cs[2]) cs[2].click();
      return 1;
    })()`);
    await sleep(300);
    const picker1 = await ev(`(function(){
      var p = document.querySelector('#bxEdShape');
      if (!p) return { open: false };
      return { open: true, n: p.querySelectorAll('.sh-o').length,
        on: (p.querySelector('.sh-o.on') || {}).getAttribute ?
          (p.querySelector('.sh-o.on').getAttribute('data-sh') || '') : null,
        plainImg: !!p.querySelector('.sh-o[data-sh=""] .sh-face img') };
    })()`);
    ok('编辑层形制选择器：八枚预览在位、当前停在「原图」、预览用这枚自己的图',
      picker1.open && picker1.n === 8 && picker1.on === '' && picker1.plainImg,
      JSON.stringify(picker1));
    await ev(`(function(){
      var b = document.querySelector('#bxEdShape .sh-o[data-sh="paper"]');
      if (b) b.click();
      return 1;
    })()`);
    await sleep(120);
    const picker2 = await ev(`(function(){
      var p = document.querySelector('#bxEdShape');
      var it = XZ.boxPool().filter(function (x) { return x && x.id === ${JSON.stringify(ids[2])}; })[0] || {};
      return { on: p && p.querySelector('.sh-o.on') ? p.querySelector('.sh-o.on').getAttribute('data-sh') : null,
        saved: it.sh || '', pickShell: !!(document.querySelector('#bxEdPick .bx-sh.sh-paper')),
        gridShell: !!document.querySelector('#bxMyZone .bx-c:last-child .bx-sh.sh-paper') };
    })()`);
    ok('点「纸品」：当场写进枚（sh=paper）、选择器描边跟上、顶部预览与架格同步换壳',
      picker2.on === 'paper' && picker2.saved === 'paper' && picker2.pickShell && picker2.gridShell,
      JSON.stringify(picker2));
    await ev(`(function(){ var x = document.querySelector('.sheet .sheet-back'); if (x) x.click(); })()`);
    await sleep(150);
    await nav('#/home', '.view.cx');
    await nav('#/box', '.bpage');
    await click('[data-t="me"]');
    const persist = await ev(`(function(){
      var it = XZ.boxPool().filter(function (x) { return x && x.id === ${JSON.stringify(ids[2])}; })[0] || {};
      return { saved: it.sh || '', shell: !!document.querySelector('#bxMyZone .bx-c:last-child .bx-sh.sh-paper') };
    })()`);
    ok('刷新持久：纸品形制跟着 boxPool 回来、架子照套',
      persist.saved === 'paper' && persist.shell, JSON.stringify(persist));

    /* -- 4. 拆一枚带形制的 → 头卡/聊天卡/详情层/存图 canvas 按 m.box.sh 走 -- */
    await ev(`(function(){
      return XZ.idbSet('img-sh-d', ${JSON.stringify(tinyPng)}).then(function () {
        XZ.boxAdd({ name: 'TA 的方徽', k: 'img-sh-d', cat: '方形徽章', p: 2500, own: 'ta', sh: 'badge-sq' });
        var w = XZ.rpWallet('c0'); w.my = 100000;
        var r = XZ.boxDraw('c0', 'me', null);
        window.__drawn = r && r.id;
      });
    })()`);
    const drawnShape = await ev(`(function(){
      var out = {};
      var big = document.querySelector('#bxHero .bx-big-face .bx-sh');
      out.bigShell = !!big && big.className.indexOf('sh-badge-sq') >= 0;
      var l = XZ.boxRoot('c0').last || {};
      out.lastSh = l.sh || '';
      return out;
    })()`);
    ok('拆一枚带形制的：last 带 sh、头卡大图挂 .sh-badge-sq 壳',
      drawnShape.bigShell && drawnShape.lastSh === 'badge-sq', JSON.stringify(drawnShape));

    /* 聊天卡在 #/home 才渲染：过去看卡、点卡本体开详情层 */
    await nav('#/home', '.view.cx');
    const cardShape = await ev(`(function(){
      var card = document.querySelector('.msg .tk-card');
      return {
        wrap: !!card && !!card.querySelector('.bx-sh.sh-badge-sq'),
        bo: (XZ.chat('c0').msgs.filter(function(m){ return m.kind === 'box' && m.box; })[0] || {}).box || {}
      };
    })()`);
    ok('聊天卡按 m.box.sh 套壳（.sh-badge-sq）',
      cardShape.wrap && cardShape.bo.sh === 'badge-sq', JSON.stringify(cardShape));

    /* 详情层：点卡本体（不是「我也去拆一枚」钮） */
    await ev(`(function(){
      var nm = document.querySelector('.msg .tk-card .box-name');
      if (nm) nm.click();
    })()`);
    await sleep(300);
    const dt = await ev(`(function(){
      var f = document.querySelector('.bx-dt-face');
      return { face: !!f, shell: !!(f && f.querySelector('.bx-sh.sh-badge-sq img')) };
    })()`);
    ok('详情层大图同形制（.bx-dt-face .sh-badge-sq）', dt.face && dt.shell, JSON.stringify(dt));

    /* 存图 canvas：drawShaped 真跑一遍（stub 掉 toBlob，别真下载）——
       形制绘制不炸、回调拿到 blob */
    const canvasOk = await ev(`(function(){
      return new Promise(function (res) {
        window.__blobDone = false;
        var orig = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (cb, t) {
          window.__blobDone = true;
          try { cb(new Blob(['png-bytes'], { type: 'image/png' })); } catch (e) {}
        };
        setTimeout(function () { HTMLCanvasElement.prototype.toBlob = orig; }, 1200);
        var btn = document.querySelector('.bx-dt-acts [data-box-save]');
        if (!btn) { res({ ok: false, why: 'no-btn' }); return; }
        btn.click();
        setTimeout(function () { res({ ok: !!window.__blobDone }); }, 320);
      });
    })()`);
    ok('存图 canvas 形制绘制不炸（drawShaped 执行、toBlob 拿到 blob）',
      canvasOk.ok === true, JSON.stringify(canvasOk));
    await ev(`(function(){ var x=document.querySelector('.sheet .sheet-back'); if (x) x.click(); })()`);
    await sleep(150);

    /* -- 5. 智能去背核心：合成图（纯底＋中央圆）四角透明、中心实心 -- */
    /* 抠图内核已改成进周边页才加载；核心算法这一段先预载。 */
    await ev(`XZ.preloadRoute('box')`);
    const cut = await ev(`(function(){
      function synth() {
        var c = document.createElement('canvas'); c.width = 320; c.height = 320;
        var g = c.getContext('2d');
        g.fillStyle = '#efeee9'; g.fillRect(0, 0, 320, 320);
        g.fillStyle = '#c9584f'; g.beginPath(); g.arc(160, 160, 80, 0, Math.PI * 2); g.fill();
        return c.toDataURL('image/png');
      }
      function alphaAt(png, x, y) {
        return new Promise(function (res) {
          var im = new Image();
          im.onload = function () {
            var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
            var g = c.getContext('2d'); g.drawImage(im, 0, 0);
            res(g.getImageData(x, y, 1, 1).data[3]);
          };
          im.onerror = function () { res(-1); };
          im.src = png;
        });
      }
      return new Promise(function (res) {
        XZ.cutAuto(synth(), {}, function (png) {
          if (!png || png.indexOf('data:image/png') !== 0) { res({ png: false }); return; }
          Promise.all([
            alphaAt(png, 2, 2), alphaAt(png, 317, 2), alphaAt(png, 2, 317), alphaAt(png, 317, 317),
            alphaAt(png, 160, 160), alphaAt(png, 130, 130)
          ]).then(function (a) {
            res({ png: true, corners: a.slice(0, 4), center: a[4], inner: a[5], len: png.length });
          });
        });
      });
    })()`);
    ok('智能去背：合成图四角 alpha=0（背景抹掉）、中心与内圈 alpha>0（主体留住）、出的是 PNG',
      cut.png && cut.corners.every(function (v) { return v === 0; }) &&
      cut.center > 200 && cut.inner > 200, JSON.stringify(cut));

    /* -- 5a. 反向：整张单色＝背景太满，cutAuto 不动手 -- */
    const skip = await ev(`(function(){
      var c = document.createElement('canvas'); c.width = 120; c.height = 120;
      var g = c.getContext('2d'); g.fillStyle = '#dedede'; g.fillRect(0, 0, 120, 120);
      return new Promise(function (res) {
        XZ.cutAuto(c.toDataURL('image/png'), {}, function (png, skipped) { res({ png: png, skipped: skipped }); });
      });
    })()`);
    ok('反向：整张一色 → cutAuto 给 (\'\', true)——背景太满没敢下剪',
      skip.skipped === true && skip.png === '', JSON.stringify(skip));

    /* -- 6. 编辑器叠层：开在批量上架 sheet 之上，Esc 只关编辑器 -- */
    await nav('#/box', '.bpage');
    await click('#bxTags [data-t="books"]');
    await click('#bxBookTabs [data-t="me"]');
    await click('#bxMyZone #bxAddBtn');
    const sheetOpen1 = await ev(`!!document.querySelector('.sheet .sheet-bd #bxPickBtn')`);
    const bulkBtn1 = await ev(`(function(){
      var b = document.querySelector('.sheet .sheet-bd #bxCutAll');
      return b ? { exists: true, hidden: b.hidden } : { exists: false };
    })()`);
    ok('批量上架 sheet：一键智能去背钮在位、没选图时收着',
      sheetOpen1 && bulkBtn1.exists && bulkBtn1.hidden, JSON.stringify(bulkBtn1));
    const synthPng = await ev(`(function(){
      var c = document.createElement('canvas'); c.width = 160; c.height = 160;
      var g = c.getContext('2d');
      g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, 160, 160);
      g.fillStyle = '#3f7f5f'; g.fillRect(40, 40, 80, 80);
      return c.toDataURL('image/png');
    })()`);
    await ev(`(function(){
      var bad = document.querySelector('.cut-ov');
      if (bad && bad.parentNode) bad.parentNode.removeChild(bad);
      XZ.openCutout(${JSON.stringify(synthPng)}, { name: '测试' }, function () {});
    })()`);
    await sleep(260);
    const layered = await ev(`(function(){
      return {
        cut: !!document.querySelector('.cut-ov'),
        tools: document.querySelectorAll('.cut-ov .cut-tools button').length,
        tol: document.querySelectorAll('.cut-ov #cutTol button').length,
        br: document.querySelectorAll('.cut-ov #cutBr button').length,
        auto: !!document.querySelector('.cut-ov [data-cuto="auto"]'),
        undo: !!document.querySelector('.cut-ov [data-cuto="undo"]'),
        reset: !!document.querySelector('.cut-ov [data-cuto="reset"]'),
        okBtn: !!document.querySelector('.cut-ov [data-cuto="ok"]'),
        sheetAlive: !!document.querySelector('.sheet .sheet-bd #bxPickBtn'),
        canvas: !!(document.querySelector('.cut-ov .cut-cv') && document.querySelector('.cut-ov .cut-cv').width > 0),
        /* 屏上画布真有像素（防「画在离屏 canvas、DOM 画布全空」那类错） */
        pixel: (function () {
          var c = document.querySelector('.cut-ov .cut-cv');
          try { return c.getContext('2d').getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data[3]; } catch (e) { return -1; }
        })()
      };
    })()`);
    ok('编辑器叠在批量 sheet 之上：.cut-ov 在位、屏上画布真有尺寸与像素、底下 sheet 还活着',
      layered.cut && layered.canvas && layered.sheetAlive && layered.pixel > 0, JSON.stringify(layered));
    ok('编辑器工具齐：点哪抹哪/橡皮/还原 ＋ 容差三档 ＋ 笔粗三档 ＋ 智能去背/撤一步/重置/就这样',
      layered.tools === 3 && layered.tol === 3 && layered.br === 3 &&
      layered.auto && layered.undo && layered.reset && layered.okBtn, JSON.stringify(layered));

    /* Esc 只关最上层（编辑器），批量 sheet 留着 */
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 'esc'`);
    await sleep(200);
    const afterEsc = await ev(`(function(){
      return { cut: !!document.querySelector('.cut-ov'), sheet: !!document.querySelector('.sheet .sheet-bd #bxPickBtn') };
    })()`);
    ok('Esc 关最上层：编辑器收了、批量上架 sheet 还在',
      !afterEsc.cut && afterEsc.sheet, JSON.stringify(afterEsc));

    /* -- 7. 编辑器智能去背 → 就这样新钥匙给 PNG -- */
    const editorPng = await ev(`(function(){
      return new Promise(function (res) {
        XZ.openCutout(${JSON.stringify(synthPng)}, { name: '测试' }, function (png) { res(png || ''); });
        setTimeout(function () {
          var auto = document.querySelector('.cut-ov [data-cuto="auto"]');
          if (auto) auto.click();
          setTimeout(function () {
            var okb = document.querySelector('.cut-ov [data-cuto="ok"]');
            if (okb) okb.click();
          }, 160);
        }, 120);
      });
    })()`);
    ok('编辑器「智能去背＋就这样新钥匙」给透明 PNG',
      typeof editorPng === 'string' && editorPng.indexOf('data:image/png') === 0 &&
      editorPng.length > 100, String(editorPng).slice(0, 40));
    await sleep(150);

    /* -- 8. putData：落 IDB 取回一致；IDB 桩失败退 inline -- */
    const put = await ev(`(function(){
      var png = ${JSON.stringify(editorPng)};
      return XZ.media.putData(png).then(function (r1) {
        return XZ.idbGet(r1.key).then(function (back) {
          var origSet = XZ.idbSet;
          XZ.idbSet = function () { return Promise.reject(new Error('桩：写不进')); };
          return XZ.media.putData(png).then(function (r2) {
            XZ.idbSet = origSet;
            return { key: r1.key, back: back, inline: r2.inline || '', key2: r2.key };
          });
        });
      });
    })()`);
    ok('putData：IDB 写进取得回（字节一致）；写不进退 inline（按张失败不熔断）',
      put.back === editorPng && put.inline === editorPng && !!put.key && !!put.key2, JSON.stringify({ key: put.key, inlineLen: put.inline.length }));

    /* -- 9. 编辑层重抠端到端：#bxEdCut → 编辑器 → 去＋定 → 枚换新钥匙 -- */
    await ev(`(function(){
      return XZ.idbSet('img-edcut', ${JSON.stringify(synthPng)}).then(function () {
        XZ.data.boxPool = [];
        var it = XZ.boxAdd({ name: '待抠徽章', k: 'img-edcut', cat: '徽章', p: 800 });
        window.__edId = it.id;
      });
    })()`);
    await nav('#/box', '.bpage');
    await click('[data-t="me"]');
    /* reload 把 window 变量清了：这一枚从池里现查（池已清空、就这一枚） */
    await ev(`(function(){ var p = XZ.boxPool('me'); window.__edId = p.length ? p[0].id : ''; })()`);
    const cellN = await ev(`document.querySelectorAll('#bxMyZone .bx-grid .bx-c').length`);
    if (!cellN) throw new Error('架上没有枚');
    await click('#bxMyZone .bx-grid .bx-c');
    const edOpen = await ev(`!!document.querySelector('.sheet .sheet-bd #bxEdCut')`);
    await click('.sheet .sheet-bd #bxEdCut');
    await sleep(280);
    const edCut = await ev(`!!document.querySelector('.cut-ov')`);
    const edDone = await ev(`(function(){
      var auto = document.querySelector('.cut-ov [data-cuto="auto"]');
      if (auto) auto.click();
      return new Promise(function (res) {
        setTimeout(function () {
          var okb = document.querySelector('.cut-ov [data-cuto="ok"]');
          if (okb) okb.click();
          setTimeout(function () { res(true); }, 420);
        }, 200);
      });
    })()`);
    await sleep(150);
    const edAfter = await ev(`(function(){
      var it = XZ.boxOf(window.__edId);
      return {
        changed: it && it.k && it.k !== 'img-edcut',
        newKey: it ? it.k : '',
        noInline: it ? !it.in : true,
        cutGone: !document.querySelector('.cut-ov'),
        sheetAlive: !!document.querySelector('.sheet .sheet-bd #bxEdCut')
      };
    })()`);
    const backVal = await ev(`XZ.idbGet(XZ.boxOf(window.__edId).k).then(function(v){ return v ? v.slice(0, 15) : ''; })`);
    ok('编辑层重抠端到端：点「抠图去背」→ 编辑器开在便笺上 → 智能去背＋就这样新钥匙 → 枚换新 IDB 钥匙（字节落库）',
      edOpen && edCut && edDone && edAfter.changed && edAfter.noInline &&
      typeof backVal === 'string' && backVal.indexOf('data:image/png') === 0,
      JSON.stringify({ k: edAfter.newKey, back: backVal }));
    ok('重抠后：编辑器收了、这一枚周边的便笺还开着（预览就地换新）',
      edAfter.cutGone && edAfter.sheetAlive, JSON.stringify({ cutGone: edAfter.cutGone, sheetAlive: edAfter.sheetAlive }));

    /* -- 10. 刷新持久：重抠的新钥匙跟着 boxPool 白名单回来（先查，别被直改盖掉） -- */
    const cutKey = edAfter.newKey;
    await nav('#/box', '.bpage');
    await ev(`(function(){ var p = XZ.boxPool('me'); window.__edId = p.length ? p[0].id : ''; })()`);
    const persisted = await ev(`(function(){
      var it = XZ.boxOf(window.__edId);
      return { k: it ? it.k : '' };
    })()`);
    ok('刷新持久：重抠换的新钥匙跟着 boxPool 白名单回来（不回退旧钥匙）',
      persisted.k === cutKey && persisted.k !== '' && persisted.k !== 'img-edcut', JSON.stringify(persisted));

    /* -- 11. boxSet k/in 直改与反向：清 k 留 in -- */
    const setK = await ev(`(function(){
      var id = window.__edId;
      XZ.boxSet(id, { k: 'img-direct', in: '' });
      var a = XZ.boxOf(id);
      var ka = a.k, ia = a.in;
      XZ.boxSet(id, { k: '' });
      var b = XZ.boxOf(id);
      return { ka: ka, ia: ia, kb: b.k };
    })()`);
    ok('boxSet 补 k/in 两格：整对换得进、清 k 也认（历史聊天卡 m.box 自足不受影响）',
      setK.ka === 'img-direct' && setK.ia === '' && setK.kb === '', JSON.stringify(setK));

    /* -- 12. 控制台无新异常 -- */
    const realErrors = errors.filter(function (s) {
      return s.indexOf('favicon') < 0;
    });
    ok('全程控制台无异常', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

    console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
  } catch (e) {
    console.error('量具中断：' + (e && e.message || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { require('child_process').execSync('taskkill /PID ' + chrome.pid + ' /T /F', { stdio: 'ignore' }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();

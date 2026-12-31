/* ===========================================================
   _smoke_stk_scroll_blank.cjs — 表情包面板滚动不再白格
   跑法：node tools/_smoke_stk_scroll_blank.cjs（自起 8803 server）
         XZ_SERVE=dist node tools/_smoke_stk_scroll_blank.cjs（量构建产物，需先 build）

   背景（2026-12-31 用户，APK/其他机型）：
   「滑动表情包会莫名其妙白屏，不正常显示表情包图片」——截图上好几排格子只剩白底。
   病根：
     · paintStickers 把整组几百张真图一次性全挂 src，原图按聊天尺寸存（常 500~1400px），
       一张解码几 MB；移动浏览器/安卓 WebView 滚动时解码内存吃紧或异步解码被丢弃，
       格子就空白；还带 decoding="async"，滚动中更容易出现未解码白格。
     · img 没有 error 兜底：坏图/解码失败也只剩白格，跟没加载分不清。
   改法（只动表情面板显示层，media.js 跨机型分路不动）：
     · 缩略图（≤256px；原图 ≤288px 不缩）＋ 视口上下 1.5 屏窗口加载、离屏摘 src；
     · IntersectionObserver + 展开补量；无 IO 老内核退回全挂；
     · 失败先回原图重试，再不行标缺失；decoding 改 sync。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8803;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkblank-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const SRC = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const MEDIA = fs.readFileSync(path.join(ROOT, 'js/media.js'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== 源码检查 ===');
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('缩略图口径在（≤256px / 原图 ≤288px 不缩）',
    /var STK_THUMB_PX = 256;/.test(code) && /var STK_THUMB_SKIP_PX = 288;/.test(code) &&
    /function stkThumbMake\(src\)/.test(code) && /function stkThumbOf\(ref, key\)/.test(code));
  ok('缩略图保留透明底（WebP 优先、回退 PNG）且抽检空白画布',
    /toDataURL\('image\/webp', 0\.86\)/.test(code) && /toDataURL\('image\/png'\)/.test(code) &&
    /function stkCanvasInk\(c\)/.test(code) && /if \(!stkCanvasInk\(c\)\) \{ fin\(\{ url: src, scaled: false \}\); return; \}/.test(code));
  ok('窗口加载：IntersectionObserver + 上下 1.5 屏 + 离屏摘 src',
    /stkImgIO = new IntersectionObserver/.test(code) &&
    /rootMargin: '150% 0px'/.test(code) &&
    /function releaseOne\(it\)/.test(code) &&
    /img\.removeAttribute\('src'\)/.test(code));
  ok('加载失败先回原图重试一次，再不行标缺失',
    /img\.addEventListener\('error', function \(\)/.test(code) &&
    /if \(it\.retried\) \{ markStkMissing\(img\); return; \}/.test(code) &&
    /stkOriginalOf\(it\)\.then\(function \(u\)/.test(code));
  ok('不再用 decoding=async、挂图用 sync（滚动不留异步解码白格）',
    !/decoding="async" data-ref=/.test(SRC) &&
    /setAttribute\('decoding', 'sync'\)/.test(code));
  ok('无 IntersectionObserver 老内核仍退回全挂（不整片空白）',
    /else \{\s*items\.forEach\(function \(it\) \{ it\.want = true; loadOne\(it\); \}\);/.test(code));
  ok('media.js 跨机型分路原样保留（Blob 直转 objectURL、不转 dataURL）',
    /function src\(key, inline\)[\s\S]{0,260}XZ\.idbGet\(key, true\)/.test(MEDIA) &&
    /function armImg\(img, u\)/.test(MEDIA));

  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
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
    await sleep(400);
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
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const stkOpen = () => ev(`(function(){var p=document.querySelector('#stkPanel'); return !!p && !p.hidden && p.clientHeight > 0;})()`);
    const openStk = async () => {
      if (await stkOpen()) return;
      await ev(`document.querySelector('.cx-sticker[data-act="sticker"]').click()`);
      await sleep(350);
    };
    const sweepHello = async () => {
      for (let i = 0; i < 12; i++) { if (await ev(`!!document.querySelector('.hello')`)) break; await sleep(120); }
      if (await ev(`!!document.querySelector('.hello-ok, .hello-x')`)) {
        await ev(`(function(){ var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x'); if(x) x.click(); return 1; })()`);
        await sleep(220);
      }
      await ev(`(function(){ var hs=document.querySelectorAll('.hello, .hello-ov, .hello-note'); for(var i=0;i<hs.length;i++)hs[i].remove(); return 1; })()`);
    };
    const clickChipByName = (nm) => ev(`(function(){
      var b=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf(${JSON.stringify(nm)})===0;});
      if(!b) return false; b.click(); return true;
    })()`);
    const setTop = (n) => ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); if(!b) return -1; b.scrollTop=${n}; return Math.round(b.scrollTop);})()`);
    const bodyTop = () => ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); return b?Math.round(b.scrollTop):-1;})()`);
    const maxTop = () => ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); return b?Math.round(b.scrollHeight-b.clientHeight):-1;})()`);
    const probeVisible = () => ev(`(function(){
      var body=document.querySelector('#stkPanel .stk-body');
      if(!body) return null;
      var br=body.getBoundingClientRect();
      var imgs=Array.from(body.querySelectorAll('.stk.p img'));
      var vis=[], loaded=0, noSrc=0, notDone=0, big=0, missing=0, badSrc=0;
      imgs.forEach(function(img){
        var b=img.closest('.stk');
        if(!b) return;
        var r=b.getBoundingClientRect();
        var inView = r.bottom > br.top + 1 && r.top < br.bottom - 1;
        var s=img.getAttribute('src')||'';
        if(s) loaded++;
        if(b.classList.contains('is-missing')) missing++;
        if(inView){
          if(!s) noSrc++;
          else if(!img.complete || !img.naturalWidth) notDone++;
          else {
            if(Math.max(img.naturalWidth,img.naturalHeight) > 256) big++;
            if(!/^data:image\\/(webp|png)/i.test(s)) badSrc++;
          }
          vis.push({ ok: !!s && img.complete && img.naturalWidth > 0, nw: img.naturalWidth, nh: img.naturalHeight, s: s.slice(0, 24) });
        }
      });
      return { total: imgs.length, loaded: loaded, visN: vis.length, visOk: vis.filter(function(v){return v.ok;}).length,
        noSrc: noSrc, notDone: notDone, big: big, missing: missing, badSrc: badSrc, sample: vis[0] || null };
    })()`);
    const waitNoBlank = async (ms) => {
      const t0 = Date.now();
      let p = null;
      while (Date.now() - t0 < (ms || 6000)) {
        p = await probeVisible();
        if (p && p.visN > 0 && p.visOk === p.visN && p.noSrc === 0 && p.notDone === 0) return p;
        await sleep(120);
      }
      return p || await probeVisible();
    };

    console.log('\n=== 造局面 ===');
    await nav();
    await sweepHello();
    const seeded = await ev(`(async function(){
      var c=document.createElement('canvas'); c.width=c.height=360;
      var g=c.getContext('2d'); g.textAlign='center'; g.textBaseline='middle';
      var gid=XZ.newGroup({ name:'大图猫猫', category:'表情包', scope:'public' }).id;
      var refs=[];
      for (var i=0;i<120;i++){
        g.clearRect(0,0,360,360);
        g.fillStyle='hsl('+((i*17)%360)+',65%,82%)';
        g.beginPath(); g.arc(180,180,165,0,Math.PI*2); g.fill();
        g.fillStyle='#202020'; g.font='bold 96px sans-serif'; g.fillText('S'+i,180,188);
        var d=c.toDataURL('image/png');
        var key='m-blank-'+i;
        await XZ.idbSet(key,d);
        refs.push('idb:'+key);
      }
      XZ.addCards(gid, refs);
      /* 第二组：回退与坏图各验一条 */
      var gid2=XZ.newGroup({ name:'小回退组', category:'表情包', scope:'public' }).id;
      var refs2=[];
      for (var j=0;j<5;j++){
        g.clearRect(0,0,360,360);
        g.fillStyle='#cde'; g.fillRect(0,0,360,360);
        g.fillStyle='#123'; g.font='bold 80px sans-serif'; g.fillText('R'+j,180,188);
        var k2='m-rb-'+j;
        await XZ.idbSet(k2,c.toDataURL('image/png'));
        refs2.push('idb:'+k2);
      }
      await XZ.idbSet('m-broken','这不是一张图');
      refs2.push('idb:m-broken','idb:m-absent-key');
      XZ.addCards(gid2, refs2);
      XZ.touch();
      return { g1: refs.length, g2: refs2.length };
    })()`);
    ok('造好一大组 120 张、另一组 7 张（含坏图/缺字节）', seeded && seeded.g1 === 120 && seeded.g2 === 7, JSON.stringify(seeded));
    await sleep(250);
    await openStk();
    ok('面板真开着、量得到高度', await stkOpen());

    console.log('\n=== A. 首屏：只加载视口附近，不是整组全挂 ===');
    let p = await waitNoBlank(8000);
    ok('首屏可见格子全部出图（无白格/无空 src/无未解码）',
      !!p && p.visN >= 5 && p.visOk === p.visN && p.noSrc === 0 && p.notDone === 0,
      JSON.stringify(p));
    ok('没有一次性把 120 张全挂上（窗口加载）', !!p && p.total === 120 && p.loaded > 0 && p.loaded < p.total,
      p && ('loaded ' + p.loaded + '/' + p.total));
    ok('显示的是 ≤256px 缩略图（原图 360px）', !!p && p.big === 0 && p.badSrc === 0,
      p && JSON.stringify(p.sample));
    ok('发出的仍是原 ref（data-pic 没被换成缩略图地址）',
      await ev(`document.querySelector('#stkPanel .stk-body .stk.p').getAttribute('data-pic').indexOf('idb:m-blank-') === 0`));

    console.log('\n=== B. 滚到底：新露出的不再白格，离屏的释放 src ===');
    const bottom = await maxTop();
    await setTop(bottom);
    await sleep(120);
    p = await waitNoBlank(8000);
    ok('内容够长（能滚出好几屏）', bottom >= 500, 'max=' + bottom);
    ok('滚到底后可见格子全部出图、没白格',
      !!p && p.visN >= 5 && p.visOk === p.visN && p.noSrc === 0 && p.notDone === 0 && p.missing === 0,
      JSON.stringify(p));
    ok('滚到底后缩略图仍 ≤256px', !!p && p.big === 0, p && ('big=' + p.big + ' vis=' + p.visN));
    const firstSrc = await ev(`(function(){
      var img=document.querySelector('#stkPanel .stk-body .stk.p img');
      return img ? (img.getAttribute('src') || '') : 'none';
    })()`);
    ok('最上面远在屏外的图已摘掉 src（释放解码位图）', firstSrc === '', String(firstSrc));
    ok('滚到底后加载总数仍受窗口约束（没有一路挂满 120）', !!p && p.loaded < p.total, p && ('loaded ' + p.loaded + '/' + p.total));

    console.log('\n=== C. 滚到中段 / 滚回顶部：缓存回填，不再白格 ===');
    await setTop(Math.round(bottom / 2));
    await sleep(100);
    p = await waitNoBlank(6000);
    ok('滚到中段可见格子全部出图',
      !!p && p.visOk === p.visN && p.noSrc === 0 && p.notDone === 0 && p.missing === 0,
      JSON.stringify(p));
    await setTop(0);
    await sleep(100);
    p = await waitNoBlank(6000);
    ok('滚回顶部可见格子全部出图（缓存秒回）',
      !!p && p.visOk === p.visN && p.noSrc === 0 && p.notDone === 0 && p.missing === 0,
      JSON.stringify(p));
    ok('滚回顶部第一格又是缩略图（≤256px）', !!p && p.big === 0, p && JSON.stringify(p.sample));

    console.log('\n=== D. 坏图/缺字节有交代，不悄悄留白 ===');
    const toSmall = await clickChipByName('小回退组');
    ok('点得到「小回退组」', toSmall === true);
    await sleep(900);
    const small = await ev(`(function(){
      var body=document.querySelector('#stkPanel .stk-body');
      var bs=Array.from(body.querySelectorAll('.stk.p'));
      return {
        n: bs.length,
        missing: bs.filter(function(b){return b.classList.contains('is-missing');}).length,
        okImgs: bs.filter(function(b){var i=b.querySelector('img'); return i && i.getAttribute('src') && i.complete && i.naturalWidth > 0;}).length
      };
    })()`);
    ok('7 张里 5 张好图照出、坏图与缺字节 2 张标了「图不在本机」',
      !!small && small.n === 7 && small.okImgs === 5 && small.missing === 2, JSON.stringify(small));

    console.log('\n=== E. 无 IntersectionObserver 的老内核退回全挂 ===');
    const toBig = await clickChipByName('大图猫猫');
    ok('切回大组', toBig === true);
    await sleep(200);
    await ev(`(function(){ window.__xzIO = window.IntersectionObserver; window.IntersectionObserver = undefined; return true; })()`);
    /* 点一下「公用」书页签 = 重画，重新走 fillStkImgs */
    await ev(`(function(){ var b=document.querySelector('#stkPanel [data-book="public"]'); if(b) b.click(); return true; })()`);
    const t0 = Date.now();
    let allHit = false;
    while (Date.now() - t0 < 9000) {
      const st = await ev(`(function(){
        var imgs=Array.from(document.querySelectorAll('#stkPanel .stk-body .stk.p img'));
        return { n: imgs.length, withSrc: imgs.filter(function(i){return !!i.getAttribute('src');}).length };
      })()`);
      if (st && st.n === 120 && st.withSrc === 120) { allHit = true; break; }
      await sleep(150);
    }
    ok('没有 IntersectionObserver 时整组都挂上 src（仍走缩略图，不空白）', allHit);
    await ev(`(function(){ window.IntersectionObserver = window.__xzIO; return true; })()`);

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();

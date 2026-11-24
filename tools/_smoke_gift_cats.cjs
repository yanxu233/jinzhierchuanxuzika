/* ===========================================================
   _smoke_gift_cats.cjs — 礼物屋扩类量具（2026-11-22）
   跑法：node tools/_smoke_gift_cats.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   1. 折叠态只露最近 4 类 + 「更多 8」，首类＝日常（出厂），「更多」钮常驻可见
   2. 点更多展开全 12 类，常用仍在前；chips 横滚单行、滚动条隐藏
   3. 从更多里选「运动」：自动收起、提到首位、格子数对
   4. 刷新后仍落在运动（存档白名单登记了 giftRecentCats）
   5. 搜新礼物（薰衣草）能跨类命中并标出所属类
   6. 新类里的礼物点得开详情，价格、留言、送出行都在；无运行时异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gift-cats-' + Date.now());
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(ROOT, rel.replace(/^\/+/, ''));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    /* SHOT=1 时顺手出三张判据图（_shots/_gift_cats_{list,more,recent}.png） */
    const shot = async (name) => {
      if (!process.env.SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      if (r.result && r.result.data) {
        fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
        fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
      }
    };
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async () => {
      const tok = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + tok + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    /* 清开屏层/问候卡：它们只挡截图与命中，不挡 DOM 读（量具的老坑）。 */
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);

    console.log('\n[1] 折叠态：最近使用的分类 + 更多');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(250);
    const s1 = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), b=p.querySelector('.gift-cats');
      var cs=Array.prototype.slice.call(b.querySelectorAll('[data-gfcat]'));
      var more=b.querySelector('[data-act="gf-more"]');
      return {
        n:cs.length,
        cats:cs.map(function(x){return x.dataset.gfcat;}),
        names:cs.map(function(x){return x.textContent.trim();}),
        blank:cs.filter(function(x){return (x.textContent||'').trim().length < 3;}).length,
        on:cs.filter(function(x){return x.classList.contains('on');}).map(function(x){return x.dataset.gfcat;}),
        more:more?more.textContent.trim():'',
        expanded:more?more.getAttribute('aria-expanded'):null,
        moreInView:!!more && more.getBoundingClientRect().right <= b.getBoundingClientRect().right + 1,
        recent:XZ.giftRecentCats().slice()
      };
    })()`);
    ok('折叠态只露最近 4 类', s1.n === 4, 'n=' + s1.n);
    ok('有一枚「更多 8」且未展开', s1.more === '更多 8' && s1.expanded === 'false', s1.more);
    ok('「更多」钮在屏幕内看得见（没被横滚藏掉）', s1.moreInView === true);
    ok('出厂首类＝日常且默认选中', s1.on.length === 1 && s1.on[0] === '日常', JSON.stringify(s1.on));
    ok('露出的就是最近使用的那几枚、顺序一致', JSON.stringify(s1.cats) === JSON.stringify(s1.recent), JSON.stringify(s1.cats));
    ok('每枚 chip 都有图标＋名字', s1.blank === 0, JSON.stringify(s1.names));
    await shot('_gift_cats_list.png');

    console.log('\n[2] 点「更多」展开全部 12 类');
    await ev(`document.querySelector('#giftPanel [data-act="gf-more"]').click()`);
    await sleep(180);
    const s2 = await ev(`(function(){
      var b=document.querySelector('#giftPanel .gift-cats'), st=getComputedStyle(b);
      var cs=Array.prototype.slice.call(b.querySelectorAll('[data-gfcat]'));
      var more=b.querySelector('[data-act="gf-more"]');
      return {n:cs.length, cats:cs.map(function(x){return x.dataset.gfcat;}),
        more:more?more.textContent.trim():'', expanded:more?more.getAttribute('aria-expanded'):null,
        wrap:st.flexWrap, overflow:st.overflowX, wide:b.scrollWidth>b.clientWidth+4,
        h:Math.round(b.getBoundingClientRect().height), scrollbar:st.scrollbarWidth,
        order:XZ.giftCatOrder().slice()};
    })()`);
    ok('展开后 12 枚都在', s2.n === 12, 'n=' + s2.n);
    ok('钮变成「收起」且 aria 同步', s2.more === '收起' && s2.expanded === 'true', s2.more + '/' + s2.expanded);
    ok('常用类仍排前面、其余跟在后面', JSON.stringify(s2.cats) === JSON.stringify(s2.order), JSON.stringify(s2.cats));
    ok('不换行（单行横滚）', s2.wrap === 'nowrap', 'wrap=' + s2.wrap + ' h=' + s2.h);
    ok('内容超出容器、确实可横滚', s2.wide === true, 'overflow=' + s2.overflow);
    ok('滚动条隐藏', s2.scrollbar === 'none', 'scrollbarWidth=' + s2.scrollbar);
    await shot('_gift_cats_more.png');

    console.log('\n[3] 从「更多」选一类：自动收起 + 提到首位 + 格子数对');
    await ev(`document.querySelector('#giftPanel [data-gfcat="运动"]').click()`);
    await sleep(180);
    const s3 = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), b=p.querySelector('.gift-cats');
      var cs=Array.prototype.slice.call(b.querySelectorAll('[data-gfcat]'));
      var more=b.querySelector('[data-act="gf-more"]');
      var on=b.querySelector('button.on');
      var br=b.getBoundingClientRect(), or=on.getBoundingClientRect();
      return {n:cs.length, first:cs[0]?cs[0].dataset.gfcat:'', on:on.dataset.gfcat,
        more:more?more.textContent.trim():'', recent:XZ.giftRecentCats().slice(),
        grid:p.querySelectorAll('.gift-item').length,
        total:XZ.GIFTS.filter(function(g){return g.cat==='运动';}).length,
        scrollLeft:Math.round(b.scrollLeft),
        inView:or.left>=br.left-1 && or.right<=br.right+1};
    })()`);
    ok('选完自动收回折叠', s3.n === 4 && s3.more === '更多 8', s3.n + '/' + s3.more);
    ok('运动被提到首位并选中', s3.first === '运动' && s3.on === '运动' && s3.recent[0] === '运动', JSON.stringify(s3.recent));
    ok('格子数＝运动类件数', s3.grid === s3.total && s3.grid > 0, s3.grid + '/' + s3.total);
    ok('选中项在视野内', s3.inView === true, 'scrollLeft=' + s3.scrollLeft);
    await shot('_gift_cats_recent.png');

    console.log('\n[3b] 刷新后仍落在最近类（存档白名单生效）');
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(220);
    const s3b = await ev(`(function(){
      var b=document.querySelector('#giftPanel .gift-cats');
      var on=b.querySelector('button.on');
      return {on:on?on.dataset.gfcat:'', recent:XZ.giftRecentCats().slice()};
    })()`);
    ok('刷新后默认类＝运动', s3b.on === '运动', JSON.stringify(s3b));
    ok('刷新后常用顺序还在', s3b.recent[0] === '运动', JSON.stringify(s3b.recent));

    console.log('\n[4] 搜新礼物');
    await ev(`(function(){var q=document.querySelector('#gfQ');q.focus();q.value='薰衣草';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(180);
    const s4 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      focus:document.activeElement&&document.activeElement.id,
      names:Array.prototype.map.call(p.querySelectorAll('.gift-item .gi-name'),function(x){return x.textContent;}),
      cats:Array.prototype.map.call(p.querySelectorAll('.gift-item .gi-cat'),function(x){return x.textContent;})
    };})()`);
    ok('搜到薰衣草香包', s4.names.indexOf('薰衣草香包') >= 0, JSON.stringify(s4.names));
    ok('标出新类类名', s4.cats.indexOf('睡眠') >= 0, JSON.stringify(s4.cats));
    ok('搜索框仍拿着焦点', s4.focus === 'gfQ', 'active=' + s4.focus);

    console.log('\n[5] 新礼物进详情');
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(180);
    const s5 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      detail:!!p.querySelector('.gd-view'),
      name:p.querySelector('.gd-name')?p.querySelector('.gd-name').textContent:'',
      price:p.querySelector('.gd-price')?p.querySelector('.gd-price').textContent:'',
      wish:!!p.querySelector('#gfWish'), send:!!p.querySelector('[data-act="gf-send"]')
    };})()`);
    ok('原地换页进详情', s5.detail === true);
    ok('详情是新礼物', s5.name === '薰衣草香包', s5.name);
    ok('价格与留言、送出行都在', s5.price.length > 0 && s5.wish && s5.send, JSON.stringify(s5));
    ok('无运行时异常', errors.length === 0, errors.slice(0, 2).join(' | '));

    console.log('\n=== 结果 ===');
    console.log('PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具自身报错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    if (ws) ws.close();
    chrome.kill('SIGKILL');
    web.server.close();
  }
})();

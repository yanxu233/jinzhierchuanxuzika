/* ===========================================================
   _smoke_gift_search.cjs — 礼物屋搜索 + 每联系人余额界面实测（2026-11-19）
   跑法：node tools/_smoke_gift_search.cjs
   自起本地静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃掉 127.0.0.1）。

   量这些：
   1. 清单面板有搜索框，默认按第一类（日常）摆格子
   2. 输入「围巾」（不在当前类）能跨类搜到，结果带类名小标
   3. 输入后焦点还在搜索框（没被整块重绘吞掉）——「无法搜索」的真凶
   4. 按留言内容搜（「栗子出锅」）也能命中
   5. 点分类 chip：搜索词清空、回到该类、格子数正确
   6. 搜不存在的词给空态，不留旧格子
   7. 搜索结果点得开详情、返回清单后搜索词还在
   8. 余额行显示 100 万元；切换联系人各看各的一本，互不串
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
const PROFILE = path.join(os.tmpdir(), 'xz-gift-search-' + Date.now());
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

    console.log('\n[1] 清单面板与搜索框');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(250);
    const s1 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      open:!!p&&!p.hidden, q:!!p.querySelector('#gfQ'),
      grid:p.querySelectorAll('.gift-item').length,
      total:XZ.GIFTS.filter(function(g){return g.cat===XZ.GIFT_CATS[0];}).length
    };})()`);
    ok('礼物屋面板打开', s1.open === true);
    ok('清单有搜索框 #gfQ', s1.q === true);
    ok('默认按第一类摆格子', s1.grid === s1.total && s1.grid > 0, 'grid=' + s1.grid + ' total=' + s1.total);

    console.log('\n[2] 跨类搜索「围巾」＋焦点保持');
    await ev(`(function(){var q=document.querySelector('#gfQ');q.focus();q.value='围巾';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(200);
    const s2 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      focus:document.activeElement && document.activeElement.id,
      n:p.querySelectorAll('.gift-item').length,
      names:Array.prototype.map.call(p.querySelectorAll('.gift-item .gi-name'),function(x){return x.textContent;}),
      cats:Array.prototype.map.call(p.querySelectorAll('.gift-item .gi-cat'),function(x){return x.textContent;})
    };})()`);
    ok('输入后焦点还在搜索框（没被重绘吞掉）', s2.focus === 'gfQ', 'active=' + s2.focus);
    ok('跨类搜到围巾', s2.names.indexOf('羊绒围巾') >= 0, JSON.stringify(s2.names));
    ok('结果带所属类名', s2.cats.length > 0 && s2.cats[0] === '日常', JSON.stringify(s2.cats));

    console.log('\n[3] 按留言内容搜');
    await ev(`(function(){var q=document.querySelector('#gfQ');q.value='栗子出锅';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(200);
    const s3 = await ev(`Array.prototype.map.call(document.querySelectorAll('#giftPanel .gift-item .gi-name'),function(x){return x.textContent;})`);
    ok('按留言搜到糖炒栗子', s3.indexOf('糖炒栗子') >= 0, JSON.stringify(s3));

    console.log('\n[4] 点分类：清搜索、回该类');
    /* 折叠后「水果」不在最近五类里，得先点「更多」展开（2026-11-22 新交互） */
    await ev(`document.querySelector('#giftPanel [data-act="gf-more"]').click()`);
    await sleep(150);
    await ev(`document.querySelector('#giftPanel [data-gfcat="水果"]').click()`);
    await sleep(200);
    const s4 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      q:p.querySelector('#gfQ').value,
      on:p.querySelector('[data-gfcat].on').dataset.gfcat,
      n:p.querySelectorAll('.gift-item').length,
      total:XZ.GIFTS.filter(function(g){return g.cat==='水果';}).length,
      catTags:p.querySelectorAll('.gi-cat').length
    };})()`);
    ok('点分类清空搜索词', s4.q === '', 'q=' + s4.q);
    ok('分类高亮切到水果', s4.on === '水果');
    ok('格子数＝该类件数', s4.n === s4.total && s4.n > 0, s4.n + '/' + s4.total);
    ok('非搜索态不显示类名小标', s4.catTags === 0);

    console.log('\n[5] 空态');
    await ev(`(function(){var q=document.querySelector('#gfQ');q.value='绝对不存在xyz';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(200);
    const s5 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      none:!!p.querySelector('.gf-none'), n:p.querySelectorAll('.gift-item').length
    };})()`);
    ok('搜不到给空态', s5.none === true);
    ok('空态不留旧格子', s5.n === 0);

    console.log('\n[6] 搜索结果进详情、返回保留搜索词');
    await ev(`(function(){var q=document.querySelector('#gfQ');q.value='围巾';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(150);
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(200);
    const s6a = await ev(`!!document.querySelector('#giftPanel .gd-view') && !!document.querySelector('#giftPanel [data-act="gf-send"]')`);
    ok('搜索结果点得开详情', s6a === true);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(200);
    const s6b = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      q:p.querySelector('#gfQ').value, n:p.querySelectorAll('.gift-item').length
    };})()`);
    ok('返回清单后搜索词还在', s6b.q === '围巾' && s6b.n > 0, JSON.stringify(s6b));

    console.log('\n[7] 余额按人一本，界面显示 100 万');
    const s7 = await ev(`(function(){
      var c0=XZ.contactId();
      var c1='xz_smoke_other'; /* 出厂种子只有一个联系人，另造一个 cid 验隔离 */
      var a=XZ.rpWallet(c0), b=XZ.rpWallet(c1);
      XZ.rpWalletAdd('my',-12345,c0);
      var same=(a===b);
      var after=XZ.rpWallet(c0).my, other=XZ.rpWallet(c1).my;
      XZ.rpWalletAdd('my',12345,c0);
      return {c0:c0,c1:c1,same:same,after:after,other:other,
        init:XZ.RP_WALLET_INIT,now:XZ.rpWallet(c0).my};
    })()`);
    ok('两个联系人两本独立对象', s7.same === false, 'c0=' + s7.c0 + ' c1=' + s7.c1);
    ok('各 100 万元出厂', s7.init === 100000000);
    ok('给一人扣钱不牵连另一人', s7.after === 100000000 - 12345 && s7.other === 100000000,
       'after=' + s7.after + ' other=' + s7.other);
    await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      if(p && !p.hidden) p.querySelector('[data-act="gf-close"]').click();
      document.querySelector('[data-act="gift"]').click();
    })()`);
    await sleep(200);
    /* 2026-11-29：商场那行余额连「点这里申请」按用户圈图删了，
       账还是同一本（上面三条已验），这里改钉「面板上不再有余额行」。 */
    const s8 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      bal:!!p.querySelector('.rp-balance'), tools:!!p.querySelector('.gf-tools, [data-gfprice], [data-gfsort]'),
      q:!!p.querySelector('#gfQ')};})()`);
    ok('商场面板已无余额行/价位行，搜索仍在',
      s8.bal === false && s8.tools === false && s8.q === true, JSON.stringify(s8));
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

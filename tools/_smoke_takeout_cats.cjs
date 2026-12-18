/* ===========================================================
   _smoke_takeout_cats.cjs — 外卖那排分类：九个一个不少，吸顶不漏卡片
   跑法：node tools/_smoke_takeout_cats.cjs（自起 8849，不占 8766 / 8837）

   用户口径：「圈起来的地方 ui 有问题」（#/takeout 抬头下那排分类）。
   量这些：
   0. 页面档 430：九枚分类都在、都不被裁字、**同一行**（不是横滚剩半个字）；
   1. 390 也还是一行；384 / 360 / 320 折成两行（5＋4）且不裁字（宁可多一行也不留半个字）；
   2. 点得到：点「夜宵」「饮品」真能筛出店，选中态挪过去；
   3. 吸顶：往下滚之后分类条贴住滚动口（与 .rp-body 之间 0px），上方不再露出一截店卡；
   4. 结算页仍是 12px 上内边距（:has 只认带分类条/搜索条的那一页）；
   5. 面板档（聊天里那块）同样一个不少，一行放下；384 折两行、390 回一行（半框裁字修复）；
   6. 控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8849;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-cats-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

/* 2026-12-03：外卖半屏与商场半屏的框高要同一把尺。 */
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
const TAKEOUT_RULE = (CSS.match(/#takeoutPanel\{[\s\S]*?\}/) || [''])[0];
const SHARED_RULE = (CSS.match(/\.stk-panel,\.poke-panel,\.rp-panel,\.gift-panel,\.wm-panel,\.cd-panel,\.ask-panel\{[\s\S]*?\}/) || [''])[0];

/* 量一枚分类条：个数 / 被裁字的 / 行数 / 与滚动口的上沿差 */
const MEASURE = `(function(){
  var p=document.querySelector('#takeoutPanel');
  var c=p.querySelector('.wm-cats'), chips=[].slice.call(c.querySelectorAll('button'));
  var cr=c.getBoundingClientRect(), body=p.querySelector('.wm-body'), br=body?body.getBoundingClientRect():null;
  var tops=chips.map(function(b){return Math.round(b.getBoundingClientRect().top);}).filter(function(v,i,a){return a.indexOf(v)===i;});
  return {
    n:chips.length,
    labels:chips.map(function(b){return b.textContent;}),
    clipped:chips.filter(function(b){return b.scrollWidth>b.clientWidth+1;}).map(function(b){return b.textContent;}),
    rows:tops.length,
    lastRight:Math.round(chips[chips.length-1].getBoundingClientRect().right),
    catRight:Math.round(cr.right),
    on:chips.filter(function(b){return b.classList.contains('on');}).map(function(b){return b.textContent;})[0]||'',
    gap: br ? Math.round(cr.top-br.top) : null,
    sticky:getComputedStyle(c).position
  };
})()`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    const vp = async (w, h) => {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await sleep(260);
    };
    const openPage = async () => {
      await ev(`XZ.go('takeout')`);
      await until(`!!document.querySelector('.takeout-page') && !!document.querySelector('#takeoutPanel .wm-cats')`, 6000);
      await sleep(400);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await vp(430, 920);

    let token = '';
    const nav = async () => {
      token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_tc=' + token + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await sleep(300);
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true;})()`);
      await sleep(150);
    };
    await nav();
    await ev(`localStorage.clear();localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();
    /* 公告卡不点不关（v237 起）：先点掉，别让后面的真点落空 */
    await ev(`(function(){var h=document.querySelector('.hello');var ok=h&&h.querySelector('.hello-ok');if(ok)ok.click();return true;})()`);
    await until(`!document.querySelector('.hello')`, 3000);
    await sleep(300);

    console.log('\n[0] 页面档 430：九个都在、都不裁字、同一行');
    await openPage();
    let m = await ev(MEASURE);
    ok('九枚分类齐全', m.n === 9 && m.labels.join() === '全部,正餐,面食,汤粥,小吃,轻食,甜点,夜宵,饮品', m.labels.join('/'));
    ok('没有被裁掉半个字的', m.clipped.length === 0, JSON.stringify(m.clipped));
    ok('430 档是一行（不是横滚剩半个字）', m.rows === 1, 'rows=' + m.rows);
    ok('最后一枚没越过分类条右缘', m.lastRight <= m.catRight + 1, m.lastRight + ' <= ' + m.catRight);
    ok('分类条是吸顶的', m.sticky === 'sticky', m.sticky);

    console.log('\n[1] 390 一行 / 384、360、320 折两行，都不裁字');
    await vp(390, 860);
    m = await ev(MEASURE);
    ok('390：一行放下', m.rows === 1 && m.clipped.length === 0, 'rows=' + m.rows + ' clip=' + JSON.stringify(m.clipped));
    /* 2026-12-03：380~389 是九格差零点几像素、整排被省略号的灰区（手机上实测「全…／正…」），
       阈值抬到 389 后这一档必须折成 5＋4。 */
    await vp(384, 860);
    m = await ev(MEASURE);
    ok('384：折成两行（5＋4）', m.rows === 2, 'rows=' + m.rows);
    ok('384：九个仍然都读全', m.n === 9 && m.clipped.length === 0, JSON.stringify(m.clipped));
    await vp(360, 800);
    m = await ev(MEASURE);
    ok('360：折成两行（5＋4）', m.rows === 2, 'rows=' + m.rows);
    ok('360：九个仍然都读全', m.n === 9 && m.clipped.length === 0, JSON.stringify(m.clipped));
    await vp(320, 800);
    m = await ev(MEASURE);
    ok('320：折两行且不裁字', m.rows === 2 && m.clipped.length === 0, 'rows=' + m.rows + ' clip=' + JSON.stringify(m.clipped));
    await vp(430, 920);

    console.log('\n[2] 以前点不到的两枚：夜宵 / 饮品真能筛');
    await ev(`(function(){var b=[].slice.call(document.querySelectorAll('#takeoutPanel .wm-cats button')).filter(function(x){return x.textContent==='夜宵';})[0];b.click();return true;})()`);
    await sleep(300);
    m = await ev(MEASURE);
    const night = await ev(`(function(){var b=document.querySelector('#takeoutPanel .wm-shops');return {names:[].slice.call(b.querySelectorAll('button')).map(function(x){return x.textContent.trim();})};})()`);
    ok('点「夜宵」选中态挪过去', m.on === '夜宵', m.on);
    ok('「夜宵」筛出夜宵店（不为空）', night.names.length > 0, JSON.stringify(night.names));
    await ev(`(function(){var b=[].slice.call(document.querySelectorAll('#takeoutPanel .wm-cats button')).filter(function(x){return x.textContent==='饮品';})[0];b.click();return true;})()`);
    await sleep(300);
    m = await ev(MEASURE);
    const drink = await ev(`(function(){var b=document.querySelector('#takeoutPanel .wm-shops');return {names:[].slice.call(b.querySelectorAll('button')).map(function(x){return x.textContent.trim();})};})()`);
    ok('点「饮品」选中态挪过去', m.on === '饮品', m.on);
    ok('「饮品」筛出饮品店（不为空）', drink.names.length > 0, JSON.stringify(drink.names));
    ok('筛过之后仍九个都在', m.n === 9 && m.clipped.length === 0, 'n=' + m.n);
    await ev(`(function(){var b=[].slice.call(document.querySelectorAll('#takeoutPanel .wm-cats button')).filter(function(x){return x.textContent==='全部';})[0];b.click();return true;})()`);
    await sleep(250);

    console.log('\n[3] 吸顶：滚动口到分类条之间 0px，上方不漏店卡');
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[0].click()`);
    await sleep(350);
    await ev(`(function(){var b=document.querySelector('#takeoutPanel .wm-body');b.scrollTop=460;return b.scrollTop;})()`);
    await sleep(300);
    m = await ev(MEASURE);
    ok('吸顶后与滚动口齐平（0px 缝）', m.gap === 0, 'gap=' + m.gap);
    const hits = await ev(`(function(){
      var body=document.querySelector('#takeoutPanel .wm-body'), c=document.querySelector('#takeoutPanel .wm-cats');
      var br=body.getBoundingClientRect(), cr=c.getBoundingClientRect(), out=[];
      [0,1,2,3,4,5].forEach(function(dy){
        var e=document.elementFromPoint(Math.round(cr.left+40), Math.round(br.top+dy));
        out.push(e?((e.className&&typeof e.className==='string')?('.'+e.className.split(/\\s+/)[0]):e.tagName):'null');
      });
      return out;
    })()`);
    ok('滚动口最上几像素命中的是分类条（不是店卡）', hits.every(h => h === '.wm-cats' || h === '.on'), JSON.stringify(hits));

    console.log('\n[3b] 搜索条同样的口径：贴住滚动口、不压字');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(350);
    /* 先真的搜出能滚的清单：空态只有一句话，滚不动也就量不出吸顶 */
    await ev(`(function(){var q=document.querySelector('#takeoutPanel #wmQ');q.value='面';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(400);
    const sb = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'), s=p.querySelector('.wm-searchbar');
      if(!s) return {none:true};
      var body=p.querySelector('.wm-body'); body.scrollTop=260;
      var sr=s.getBoundingClientRect(), br=body.getBoundingClientRect();
      return {gap:Math.round(sr.top-br.top), sticky:getComputedStyle(s).position, q:!!p.querySelector('#wmQ'),
        scroll:Math.round(body.scrollTop), rows:p.querySelectorAll('.wm-srow').length};
    })()`);
    ok('搜索出结果（能滚起来）', sb.rows > 3, 'rows=' + sb.rows);
    ok('搜索条吸顶且与滚动口齐平（0px 缝）', sb.sticky === 'sticky' && sb.gap === 0 && sb.scroll > 0, JSON.stringify(sb));
    ok('搜索输入框在', sb.q === true, JSON.stringify(sb));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(300);

    console.log('\n[4] 结算页仍留 12px 上内边距（:has 没波及别的页）');    await ev(`document.querySelector('#takeoutPanel [data-wmrow]').click()`);
    await sleep(250);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click()`);
    await sleep(350);
    const ck = await ev(`(function(){var b=document.querySelector('#takeoutPanel .wm-check');return b?{pad:getComputedStyle(b).paddingTop}:{none:true};})()`);
    ok('结算页 padding-top 仍是 12px', ck.pad === '12px', JSON.stringify(ck));

    console.log('\n[5] 面板档（聊天里那块）：一个不少，一行放下');
    await nav();
    await until(`!!document.querySelector('.cx #takeoutPanel')`, 8000);
    await sleep(400);
    await ev(`(function(){var b=document.querySelector('.cx [data-navkey="takeout"]');if(!b)throw new Error('外卖入口不在聊天页');b.click();return true;})()`);
    await until(`!!document.querySelector('#takeoutPanel') && !document.querySelector('#takeoutPanel').hidden`, 5000);
    await sleep(400);
    m = await ev(MEASURE);
    ok('面板档九枚齐全且不裁字', m.n === 9 && m.clipped.length === 0, 'n=' + m.n + ' clip=' + JSON.stringify(m.clipped));
    ok('面板档也是一行', m.rows === 1, 'rows=' + m.rows);
    /* 用户报的就是这一档：手机半框（面板档）在 380~389 宽时整排被省略号截掉。 */
    await vp(384, 900);
    m = await ev(MEASURE);
    ok('面板档 384：折成两行（5＋4）且不裁字', m.rows === 2 && m.clipped.length === 0, 'rows=' + m.rows + ' clip=' + JSON.stringify(m.clipped));
    await vp(390, 900);
    m = await ev(MEASURE);
    ok('面板档 390：回一行九格且不裁字', m.rows === 1 && m.clipped.length === 0, 'rows=' + m.rows + ' clip=' + JSON.stringify(m.clipped));

    console.log('\n[5b] 半屏框高：外卖跟着商场那把尺');
    ok('共用面板默认 48vh', /max-height:min\(var\(--cx-panel-h,48vh\)/.test(SHARED_RULE));
    ok('外卖不再自己写 64vh', !/max-height:min\(var\(--cx-panel-h,64vh\)/.test(TAKEOUT_RULE));
    const HEIGHTS = `(function(){
      function one(sel){var e=document.querySelector(sel);return e?parseFloat(getComputedStyle(e).maxHeight):-1;}
      return {takeout:one('#takeoutPanel'),gift:one('#giftPanel')};
    })()`;
    await ev(`XZ.cxPanelSet(48)`);
    await sleep(150);
    let hDefault = await ev(HEIGHTS);
    ok('出厂档两块面板上限一致', hDefault.takeout > 0 && Math.abs(hDefault.takeout - hDefault.gift) <= 1, JSON.stringify(hDefault));
    await ev(`XZ.cxPanelSet(70)`);
    await sleep(150);
    let hDragged = await ev(HEIGHTS);
    ok('拖过高度后两块面板仍一致', hDragged.takeout > hDefault.takeout && Math.abs(hDragged.takeout - hDragged.gift) <= 1, JSON.stringify(hDragged));
    await ev(`XZ.cxPanelSet(48)`);
    await sleep(150);

    console.log('\n[6] 控制台');
    ok('无异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    if (ws) ws.close();
    chrome.kill('SIGKILL');
    server.kill('SIGKILL');
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });

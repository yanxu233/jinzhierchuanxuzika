/* ===========================================================
   _smoke_fwd_crecall.cjs — 转发详情里「撤回了 N 张字卡 ▾」可点开（2026-12-04）
   跑法：node tools/_smoke_fwd_crecall.cjs（随机端口自起 dev server；CDP，需 Chrome）

   背景：用户报「联系人转发的聊天记录，打开查看里面被撤回的消息，无法点击查看内容」。
   病根：详情页 .fwd-detail-body button{pointer-events:none!important} 把只读的
         撤件清单按钮一起杀了，且详情层点击委托只认语音/图片。
   口径：
     [1] 详情里撤件按钮渲染出来、指针放行（computed pointer-events:auto）。
     [2] 真鼠标点（Input.dispatchMouseEvent）展开 .fwd-cr-peek，内容是
         **快照**里的原文与 cardRetracted（源会话被改被删也不影响）。
     [3] 再点一下收起；aria-expanded 跟着翻。
     [4] 反向对照：详情里别的按钮（现场注入的探针钮）仍 pointer-events:none，
         放行不许漏到互动卡按钮上。
     [5] 反向对照：peek 内容取自快照——把源会话那条消息整条删掉后照样展开，
         且文案与快照一致（不读 XZ.chat().msgs）。
     [6] 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fwd-cr-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, SRV_PORT = 0, BASE = '', pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---- 随机端口自起 dev server（不抢固定号，避开并行会话） ---- */
  const rootDir = path.join(__dirname, '..');
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  SRV_PORT = server.address().port;
  BASE = 'http://127.0.0.1:' + SRV_PORT + '/index.html';
  console.log('  (自起 dev server :' + SRV_PORT + ')');

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails; errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };
    const realClick = async (sel) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();if(b.width<=0)return null;return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await sleep(220);
      return true;
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);

    /* 夜里免打扰询问框先收掉；开屏公告等出现再关（盖在弹层上会污染断言） */
    await ev(`(function(){var c=document.querySelector('.confirm');if(c&&c.textContent.indexOf('夜里免打扰')>=0){var b=c.querySelector('[data-r="off"]');if(b)b.click();}return 1;})()`);
    await sleep(150);
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(320);

    /* ============================================================
       [0] 造账：源会话一条 TA 多卡话（撤掉第 2 张）＋ 一条普通话；
           手拼一份转发快照（多卡话带 cardRetracted 与原文），直接开详情。
       ============================================================ */
    console.log('\n[0] 造账：TA 三卡话撤 1 张 + 手拼快照 + 开详情');
    const built = await ev(`(function(){
      var c0 = XZ.contacts()[0].id;
      var m1 = XZ.push('ta', '外面冷得很。多穿点。路上慢点。', null, c0);
      m1.cardRetracted = [1];
      var m2 = XZ.push('ta', '普通的一句', null, c0);
      var segs = XZ.rcSegsOf(m1.text);
      var it = {
        who: XZ.contactName(c0), text: '外面冷得很。', kind: '',
        t: m1.t, m: { id: m1.id, from: 'ta', t: m1.t, text: m1.text, kind: '', cardRetracted: [1], __srcCid: c0 }
      };
      var it2 = { who: XZ.contactName(c0), text: m2.text, kind: '', t: m2.t, m: { id: m2.id, from: 'ta', t: m2.t, text: m2.text, kind: '', __srcCid: c0 } };
      var f = { items: [it, it2], fcid: c0, fname: XZ.contactName(c0), at: Date.now() };
      XZ.switchContact(c0);
      XZ.touch();
      return { cid: c0, segs: segs, mid1: m1.id };
    })()`);
    await sleep(300);
    ok('三卡话拆段正确（。分隔 → 3 段）', Array.isArray(built.segs) && built.segs.length === 3, JSON.stringify(built.segs));
    const opened = await ev(`(function(){
      var c0 = XZ.contacts()[0].id;
      var a = XZ.chat(c0).msgs, m1 = null, m2 = null;
      for (var i = 0; i < a.length; i++) {
        if (a[i].text === '外面冷得很。多穿点。路上慢点。') m1 = a[i];
        if (a[i].text === '普通的一句') m2 = a[i];
      }
      if (!m1 || !m2) return false;
      var it = { who: XZ.contactName(c0), text: '外面冷得很。', kind: '', t: m1.t,
        m: { id: 'snap-1', from: 'ta', t: m1.t, text: m1.text, kind: '', cardRetracted: [1], __srcCid: c0 } };
      var it2 = { who: XZ.contactName(c0), text: m2.text, kind: '', t: m2.t,
        m: { id: 'snap-2', from: 'ta', t: m2.t, text: m2.text, kind: '', __srcCid: c0 } };
      /* wish 卡（2026-12-04 二轮补）：能过 fwdEligible 但 bodyOf 没这支，
         不进 FWD_CARD_KINDS 的话详情里是一只空泡。 */
      var it3 = { who: XZ.contactName(c0), text: '[想让你买] 围巾', kind: 'wish', t: m2.t,
        m: { id: 'snap-3', from: 'ta', t: m2.t, text: '', kind: 'wish',
          wish: { ask: true, status: 'open', ts: m2.t, domain: 'shop',
            items: [{ name: '围巾', qty: 1, fen: 9900 }] }, __srcCid: c0 } };
      /* plinv 老档占位（2026-12-04 二轮补）：同上，详情里兜底一行占位文字。 */
      var it4 = { who: XZ.contactName(c0), text: '[一起听] 晚风歌单', kind: 'plinv', t: m2.t,
        m: { id: 'snap-4', from: 'ta', t: m2.t, text: '', kind: 'plinv', plinv: { name: '晚风歌单' }, __srcCid: c0 } };
      XZ.openForwardDetail({ items: [it, it2, it3, it4], fcid: c0, fname: XZ.contactName(c0), at: Date.now() });
      return true;
    })()`);
    ok('转发详情打开', opened === true && await until(`!!document.querySelector('.fwd-detail')`, 4000));
    ok('详情四条原样行', await ev(`document.querySelectorAll('.fwd-detail .fwd-detail-row').length === 4`));
    ok('wish 卡按原生卡画（不再空泡）',
      await until(`!!document.querySelector('.fwd-detail .wish-card')`, 4000) &&
      await ev(`(function(){var c=document.querySelector('.fwd-detail .wish-card');return c&&c.textContent.indexOf('围巾')>=0;})()`));
    ok('wish 卡的应答按钮在详情里只读（反向）',
      await ev(`(function(){var b=document.querySelector('.fwd-detail [data-wish-act]');if(!b)return false;return getComputedStyle(b).pointerEvents==='none';})()`));
    ok('plinv 占位画成一行文字（不再空泡）',
      await ev(`(function(){var rows=document.querySelectorAll('.fwd-detail .fwd-detail-row');for(var i=0;i<rows.length;i++){var b=rows[i].querySelector('.fwd-detail-body .msg-bubble');if(b&&b.textContent.indexOf('[一起听] 晚风歌单')>=0)return true;}return false;})()`));

    /* ============================================================
       [1] 撤件按钮：渲染出来 + 指针放行（v341）
       ============================================================ */
    console.log('\n[1] 撤件按钮在详情里渲染且可点');
    ok('按钮渲染（撤回了 1 张字卡 ▾）',
      await until(`(function(){var b=document.querySelector('.fwd-detail-body .card-recall');return !!b && b.textContent.indexOf('撤回了 1 张字卡')>=0;})()`, 4000));
    const pe = await ev(`(function(){var b=document.querySelector('.fwd-detail-body .card-recall');return b?getComputedStyle(b).pointerEvents:'';})()`);
    ok('指针已放行（pointer-events:auto，v341 之前是 none）', pe === 'auto', pe);

    /* ============================================================
       [2] 真鼠标点开：展开快照里的撤件清单
       ============================================================ */
    console.log('\n[2] 真点展开：内容来自快照（cardRetracted=1 → 多穿点。）');
    const clicked = await realClick(`.fwd-detail-body .card-recall`);
    await until(`!!document.querySelector('.fwd-detail .fwd-cr-peek')`, 3000);
    ok('真点后 .fwd-cr-peek 展开', clicked && !!await ev(`document.querySelector('.fwd-detail .fwd-cr-peek')`));
    const peekTx = await ev(`(function(){var p=document.querySelector('.fwd-detail .fwd-cr-peek');if(!p)return '';return [].map.call(p.querySelectorAll('.cr-row'),function(e){return e.textContent;}).join('|');})()`);
    ok('清单只列撤掉的那张', peekTx === '（已撤回）多穿点。', JSON.stringify(peekTx));
    ok('aria-expanded 翻 true',
      await ev(`(function(){var b=document.querySelector('.fwd-detail-body .card-recall');return b&&b.getAttribute('aria-expanded')==='true';})()`));
    await shot('_fwd_crecall_open.png');

    /* ============================================================
       [3] 反向对照：源会话那条消息删掉后照样展开（读快照不读账）
       ============================================================ */
    console.log('\n[3] 反向：收起 → 删源消息 → 再展开，内容仍来自快照');
    await realClick(`.fwd-detail-body .card-recall`);
    ok('再点一下收起', await until(`!document.querySelector('.fwd-detail .fwd-cr-peek')`, 3000));
    ok('aria-expanded 翻回 false',
      await ev(`(function(){var b=document.querySelector('.fwd-detail-body .card-recall');return b&&b.getAttribute('aria-expanded')==='false';})()`));
    await ev(`(function(){
      var c0 = XZ.contacts()[0].id;
      var a = XZ.chat(c0).msgs;
      for (var i = a.length - 1; i >= 0; i--) if (a[i].text === '外面冷得很。多穿点。路上慢点。') a.splice(i, 1);
      XZ.touch();
      return 1;
    })()`);
    await realClick(`.fwd-detail-body .card-recall`);
    await until(`!!document.querySelector('.fwd-detail .fwd-cr-peek')`, 3000);
    const peekTx2 = await ev(`(function(){var p=document.querySelector('.fwd-detail .fwd-cr-peek');if(!p)return '';return [].map.call(p.querySelectorAll('.cr-row'),function(e){return e.textContent;}).join('|');})()`);
    ok('源消息已删仍展开、文案照快照（不读 XZ.chat().msgs）',
      !!await ev(`document.querySelector('.fwd-detail .fwd-cr-peek')`) && peekTx2 === '（已撤回）多穿点。', JSON.stringify(peekTx2));
    await realClick(`.fwd-detail-body .card-recall`);
    await until(`!document.querySelector('.fwd-detail .fwd-cr-peek')`, 3000);

    /* ============================================================
       [4] 反向对照：放行不许漏——详情里其他按钮仍 pointer-events:none
       ============================================================ */
    console.log('\n[4] 反向：探针钮与互动卡按钮仍只读');
    await ev(`(function(){
      var box = document.querySelector('.fwd-detail .fwd-detail-body');
      var b = document.createElement('button');
      b.id = 'fwdProbeBtn'; b.textContent = '量具探针';
      box.appendChild(b);
      return 1;
    })()`);
    ok('现场注入的普通钮仍 pointer-events:none',
      await ev(`getComputedStyle(document.querySelector('#fwdProbeBtn')).pointerEvents`) === 'none');
    ok('放行选择器只认 .card-recall（探针钮不在白名单）',
      await ev(`(function(){var b=document.querySelector('#fwdProbeBtn');return b&&document.querySelector('.fwd-detail-body .card-recall')&&getComputedStyle(b).cursor==='default';})()`));
    /* 二轮补：朗读小喇叭在详情里隐藏（v341 追加）——绑了音色时它会画出来，
       放行前是看得见点不动；现在与预览卡同口径直接 display:none。 */
    await ev(`(function(){
      var box = document.querySelector('.fwd-detail .fwd-detail-body');
      var b = document.createElement('button');
      b.className = 'mm-speak'; b.id = 'fwdProbeSpeak'; b.textContent = '喇叭';
      box.appendChild(b);
      return 1;
    })()`);
    ok('.mm-speak 在详情里隐藏（探针钮 display:none）',
      await ev(`getComputedStyle(document.querySelector('#fwdProbeSpeak')).display`) === 'none');

    /* ============================================================
       [5] 零异常
       ============================================================ */
    console.log('\n[5] 零页面异常');
    ok('全程无异常/错误', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n===== 结果：' + pass + ' PASS / ' + fail + ' FAIL =====');
    await chrome.kill();
    server.close();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('PROBE ERROR:', e && e.message || e);
    try { await chrome.kill(); } catch (e2) {}
    try { server.close(); } catch (e2) {}
    process.exit(2);
  }
})();

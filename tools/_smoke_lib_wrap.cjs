/* ===========================================================
   _smoke_lib_wrap.cjs — 字卡库两处「一字一行」的守卫（2026-12-01）
   用户（iPhone 15 · iOS 27 · Edge 加到主屏）：
     「字卡库的查重点进去…字体排序一字一行」（组内空态被挤进网格第一格）
     「字卡库组设置里主题册…一字一行」（下拉撑满整行、标题只剩一个字宽）
   守这些：
     ① 源码口径：空态跨满整行（grid-column:1 / -1）、下拉写死宽＋max-width 兜底；
     ② 运行期：emoji／表情包／图片 三类的空态都铺满纸宽、口头文字 ≤2 行；
     ③ 句子类空态仍是块（反向对照：这一处本来就没坏）；
     ④ 组设置「主题册」行：标题至少半行、标题本身一行写完、下拉不超过半行；
     ⑤ 冒充 iOS（select 字号 16px !important）：④ 的读数仍然成立；
     ⑥ 320/360/393/430 四档全过；零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8833;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libwrap-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- ① 源码口径 ---------- */
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('[1] 空态跨满整行（grid-column:1 / -1）',
    /\.lib-cards\s*>\s*\.empty\s*\{[^}]*grid-column\s*:\s*1\s*\/\s*-1/.test(css));
  ok('[2] 下拉宽度写死（不再靠 width:auto 自适应）',
    /\.row\s*>\s*\.lib-set-sel\s*\{[^}]*\bwidth\s*:\s*7\.6em/.test(css));
  ok('[3] 下拉另有 max-width 兜底（≤45%）',
    /\.row\s*>\s*\.lib-set-sel\s*\{[^}]*max-width\s*:\s*45%/.test(css));
  ok('[4] 旧口径没被改回去（.lib-set-sel 里不许再出现 width:auto）',
    !/\.lib-set-sel\s*\{[^}]*\bwidth\s*:\s*auto/.test(css));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,852', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');

    const MEASURE_EMPTY = `
      (async function(gid, cat, q){
        XZ.go('cards');
        await new Promise(r=>setTimeout(r,260));
        var back = document.querySelector('#lgBack');
        if (back) { back.click(); await new Promise(r=>setTimeout(r,240)); }
        var chip = document.querySelector('#libCats button[data-c="' + cat + '"]');
        if (chip) { chip.click(); await new Promise(r=>setTimeout(r,240)); }
        var rows = [].slice.call(document.querySelectorAll('.lib-row'));
        var hit = rows.filter(function(b){ return b.getAttribute('data-g') === gid; })[0];
        if (!hit) return { err: 'row not found' };
        hit.click();
        await new Promise(r=>setTimeout(r,300));
        var f = document.querySelector('#lgFind');
        if (f && q) {
          f.value = q;
          f.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise(r=>setTimeout(r,280));
        }
        var box = document.querySelector('.lib-cards');
        var em = box ? box.querySelector(':scope > .empty') : null;
        if (!em) return { err: 'no empty' };
        var br = box.getBoundingClientRect(), er = em.getBoundingClientRect();
        var rg = document.createRange(); rg.selectNodeContents(em);
        var rects = [].slice.call(rg.getClientRects()).filter(function(r){ return r.width > 0; });
        var tops = [];
        rects.forEach(function(r){ if (!tops.some(function(t){ return Math.abs(t - r.top) < 3; })) tops.push(r.top); });
        return {
          cat: box.getAttribute('data-cat'),
          boxW: Math.round(br.width), emptyW: Math.round(er.width),
          textLines: tops.length,
          text: em.textContent.slice(0, 40)
        };
      })`;

    const MEASURE_SET = `
      (async function(){
        var set = document.querySelector('#lgSet');
        if (!set) return { err: 'no #lgSet' };
        set.click();
        await new Promise(r=>setTimeout(r,320));
        var bd = document.querySelector('.ov .sheet') || document.body;
        var rows = [].slice.call(bd.querySelectorAll('.row'));
        var row = rows.filter(function(r){ var k = r.querySelector('.k'); return k && /^主题册/.test(k.textContent); })[0];
        if (!row) return { err: 'no theme row' };
        var k = row.querySelector('.k'), sel = row.querySelector('select');
        var rr = row.getBoundingClientRect(), kr = k.getBoundingClientRect();
        var sr = sel ? sel.getBoundingClientRect() : { width: 0 };
        /* 标题本身（「主题册」三个字）占几个行盒：>1 就是被压成一字一行了 */
        var titleNode = k.childNodes[0];
        var lineBoxes = 0;
        if (titleNode && titleNode.nodeType === 3) {
          var rg = document.createRange(); rg.selectNodeContents(titleNode);
          var rects = [].slice.call(rg.getClientRects()).filter(function(r){ return r.width > 0; });
          var tops = [];
          rects.forEach(function(r){ if (!tops.some(function(t){ return Math.abs(t - r.top) < 3; })) tops.push(r.top); });
          lineBoxes = tops.length;
        }
        return {
          rowW: Math.round(rr.width), kW: Math.round(kr.width),
          selW: Math.round(sr.width), titleLines: lineBoxes
        };
      })`;

    for (const [w, h] of [[320, 700], [360, 780], [393, 852], [430, 920]]) {
      console.log('\n----- ' + w + '×' + h + ' -----');
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
      await send('Page.navigate', { url: BASE + '#/home' });
      for (let i = 0; i < 100; i++) {
        if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; }
        await sleep(150);
      }
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
      await sleep(200);

      const ids = await ev(`(function(){
        var mk = function(name, cat, cards){
          var g = XZ.newGroup({ name: name, category: cat, scope: 'public' });
          if (cards && cards.length) XZ.addCards(g.id, cards);
          return g.id;
        };
        return {
          em: mk('emoji', 'emoji', ['🙂','🙃']),
          emEmpty: mk('emoji 空组', 'emoji', null),
          pack: mk('表情包', '表情包', null),
          pic: mk('图片', '图片', null),
          txt: mk('句子', '主字卡', ['这一句在'])
        };
      })()`);

      /* ② emoji／表情包／图片 三类：搜空 + 空组，空态都要铺满纸宽、文字 ≤2 行 */
      for (const [key, cat, q, label] of [
        ['em', 'emoji', '不存在的一句', 'emoji 组 · 组内搜索筛空'],
        ['emEmpty', 'emoji', '', 'emoji 空组'],
        ['pack', '表情包', '', '表情包 空组'],
        ['pic', '图片', '', '图片 空组']
      ]) {
        const r = await ev(MEASURE_EMPTY + '(' + JSON.stringify(ids[key]) + ',' + JSON.stringify(cat) + ',' + JSON.stringify(q) + ')');
        if (r && r.err) { ok('[' + w + '] ' + label + ' 量得到', false, r.err); continue; }
        ok('[' + w + '] ' + label + ' 空态铺满纸宽', r.emptyW >= r.boxW - 14 && r.emptyW >= r.boxW * 0.95,
          'emptyW=' + r.emptyW + ' / boxW=' + r.boxW);
        ok('[' + w + '] ' + label + ' 不再一字一行', r.textLines <= 2, 'lines=' + r.textLines);
      }

      /* ③ 句子组反向对照：本来就是块，仍是满宽 1 行 */
      const rc = await ev(MEASURE_EMPTY + '(' + JSON.stringify(ids.txt) + ',"主字卡","不存在的一句")');
      ok('[' + w + '] 句子组空态（反向对照）仍满宽单行',
        !rc.err && rc.emptyW >= rc.boxW * 0.95 && rc.textLines <= 2,
        JSON.stringify(rc));

      /* ④ 主题册行 */
      const r4 = await ev(MEASURE_SET + '()');
      await ev(`XZ.closeSheet && XZ.closeSheet()`);
      await sleep(180);
      if (r4 && r4.err) { ok('[' + w + '] 主题册行量得到', false, r4.err); }
      else {
        ok('[' + w + '] 主题册标题至少半行', r4.kW >= r4.rowW * 0.5, 'kW=' + r4.kW + ' / rowW=' + r4.rowW);
        ok('[' + w + '] 主题册标题自己是一行', r4.titleLines === 1, 'titleLines=' + r4.titleLines);
        ok('[' + w + '] 主题册下拉不超过半行', r4.selW <= r4.rowW * 0.46, 'selW=' + r4.selW + ' / rowW=' + r4.rowW);
      }

      /* ⑤ 冒充 iOS：select 字号 16px !important（那条 @supports 的实际效果） */
      await ev(`(function(){var s=document.createElement('style');s.id='xz-smoke-ios';s.textContent='input,textarea,select{font-size:16px !important}';document.head.appendChild(s);return true;})()`);
      await sleep(120);
      const r5 = await ev(MEASURE_SET + '()');
      await ev(`(function(){var s=document.getElementById('xz-smoke-ios');if(s)s.remove();XZ.closeSheet&&XZ.closeSheet();return true;})()`);
      await sleep(150);
      if (r5 && r5.err) ok('[' + w + '] iOS 口径量得到', false, r5.err);
      else {
        ok('[' + w + '] iOS 口径（16px）标题仍至少半行', r5.kW >= r5.rowW * 0.5, 'kW=' + r5.kW + ' / rowW=' + r5.rowW);
        ok('[' + w + '] iOS 口径（16px）标题仍是一行', r5.titleLines === 1, 'titleLines=' + r5.titleLines);
        ok('[' + w + '] iOS 口径（16px）下拉仍不超过半行', r5.selW <= r5.rowW * 0.46, 'selW=' + r5.selW);
      }
    }

    ok('[6] 零异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });

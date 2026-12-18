/* ===========================================================
   _smoke_lib_txt_import.cjs — 字卡库导入：单行能贴，TXT 按内容归类（2026-12-01）
   用户（摩托罗拉 G100 APK，别的机型也有）：
     「导入字卡，所有的都不能复制粘贴。」
     「导入的是 TXT 文件，颜文字会直接导入到主字卡里。」
   守这些：
     ① 单行纯文本（一句颜文字 / 一个 emoji / 一句普通话）也能当 TXT 读，
        不再落到「认不出这是什么格式」——旧口径只认「有换行或带【组名】」；
     ② TXT 的组按内容归类：颜文字 → 颜文字，emoji → emoji，句子 → 主字卡；
     ③ 一个【组】里混排时按分类拆组，同名不同类不互相覆盖；
     ④ 抬头可以写「【颜文字·小表情】」显式指定分类；
     ⑤ 剪贴板里的 \r 换行、以 [ 开头的颜文字都不再被误判；
     ⑥ 界面上真粘一句、点「读进来」、点「导进来」，落库的分类对。
   ⚠ 纯解析层改动，不碰手势/CSS；量具只为这两条守住，不做机型模拟。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8813;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-txtimport-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        const desc = (d.exception && (d.exception.description || d.exception.value)) || '';
        throw new Error(String(desc || JSON.stringify(d)).slice(0, 1200));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ==='object' && !!XZ.io && typeof XZ.io.read==='function' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
    await sleep(200);
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#libBody')`).catch(() => false)) break;
      await sleep(100);
    }
    await sleep(300);
    const ready = await ev(`({ io: typeof XZ.io, read: typeof (XZ.io && XZ.io.read), href: location.href })`);
    if (!ready || ready.read !== 'function') throw new Error('XZ.io 没挂上：' + JSON.stringify(ready));

    console.log('\n=== 1. 解析层：单行也当 TXT，按内容归类 ===');
    const parsed = await ev(`(function(){
      function one(s) {
        var r = XZ.io.read(s);
        return {
          kind: r.kind,
          label: r.label,
          groups: r.groups.public.map(function (g) {
            return { name: g.name, category: g.category, cards: g.cards.slice() };
          })
        };
      }
      return {
        kao: one('^^^..^^'),
        kao2: one('( ˘ ω ˘ )'),
        emoji: one('🌙'),
        text: one('今天怎么样'),
        mixed: one('【测混排】\\n( ˘ ω ˘ )✧\\n🌙\\n今天好'),
        header: one('【颜文字·测抬头】\\n今天好'),
        cr: one('甲\\r乙'),
        bracket: one('[´・ω・\\u0060]')
      };
    })()`);
    ok('单行颜文字：认出 TXT（不再「认不出」）',
      parsed.kao.kind === 'txt' && parsed.kao.label === 'TXT 字卡', JSON.stringify(parsed.kao));
    ok('单行颜文字落「颜文字」类', parsed.kao.groups.length === 1 && parsed.kao.groups[0].category === '颜文字',
      JSON.stringify(parsed.kao.groups));
    ok('第二枚颜文字同样落颜文字', parsed.kao2.groups[0] && parsed.kao2.groups[0].category === '颜文字',
      JSON.stringify(parsed.kao2.groups));
    ok('单行 emoji 落 emoji 类', parsed.emoji.groups[0] && parsed.emoji.groups[0].category === 'emoji',
      JSON.stringify(parsed.emoji.groups));
    ok('单行普通话仍落主字卡', parsed.text.groups[0] && parsed.text.groups[0].category === '主字卡',
      JSON.stringify(parsed.text.groups));

    const mixed = (parsed.mixed.groups || []);
    const byCat = {};
    mixed.forEach(g => { byCat[g.category] = (byCat[g.category] || 0) + g.cards.length; });
    ok('混排的组按分类拆开', mixed.length === 3, JSON.stringify(mixed));
    ok('混排三类的张数对（颜文字 1 / emoji 1 / 主字卡 1）',
      byCat['颜文字'] === 1 && byCat['emoji'] === 1 && byCat['主字卡'] === 1, JSON.stringify(byCat));
    ok('拆开后的组名仍是原【组名】', mixed.every(g => g.name === '测混排'), JSON.stringify(mixed.map(g => g.name)));
    ok('抬头「【颜文字·组名】」显式指定分类',
      parsed.header.groups.length === 1 && parsed.header.groups[0].name === '测抬头' && parsed.header.groups[0].category === '颜文字',
      JSON.stringify(parsed.header.groups));
    ok('只有 \\r 的换行也拆成两张', parsed.cr.groups.length === 1 && parsed.cr.groups[0].cards.length === 2,
      JSON.stringify(parsed.cr.groups));
    ok('以 [ 开头的颜文字不报「坏 JSON」',
      parsed.bracket.kind === 'txt' && parsed.bracket.groups[0] && parsed.bracket.groups[0].category === '颜文字',
      JSON.stringify(parsed.bracket));

    console.log('\n=== 2. 界面：粘一句 → 读进来 → 导进来 ===');
    const openImport = async () => {
      await ev(`(function(){var b=document.querySelector('[data-act="more"]');if(b)b.click();return true;})()`);
      for (let i = 0; i < 30; i++) {
        if (await ev(`!!document.querySelector('.ov .sheet [data-a="import"]')`).catch(() => false)) break;
        await sleep(80);
      }
      await ev(`document.querySelector('.ov .sheet [data-a="import"]').click()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#imText')`).catch(() => false)) break;
        await sleep(80);
      }
      await sleep(120);
    };
    const paste = async (text) => {
      await ev(`(function(t){
        var ta = document.querySelector('#imText');
        ta.value = t;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })(${JSON.stringify(text)})`);
      await ev(`document.querySelector('#imGo').click()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#imAct [data-sc]')`).catch(() => false)) break;
        await sleep(80);
      }
      await sleep(100);
    };

    const KAO = '( ˘ ω ˘ )✧';
    await openImport();
    await paste(KAO);
    const sum1 = await ev(`(document.querySelector('#imSum') || {}).textContent || ''`);
    ok('界面上粘一句颜文字：不再报「认不出」', sum1.indexOf('认不出') < 0, sum1);
    ok('读数写明认出 TXT 与颜文字 1', /TXT 字卡/.test(sum1) && /颜文字 1/.test(sum1), sum1);
    await ev(`(document.querySelector('#imAct [data-sc="all"]') || {}).click()`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!document.querySelector('.ov .sheet')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);
    const landed = await ev(`(function(){
      var hits = XZ.groups().filter(function (g) { return (g.cards || []).indexOf(${JSON.stringify(KAO)}) >= 0; })
        .map(function (g) { return { name: g.name, category: g.category }; });
      var inMain = XZ.groups().some(function (g) {
        return g.category === '主字卡' && (g.cards || []).indexOf(${JSON.stringify(KAO)}) >= 0;
      });
      return { hits: hits, inMain: inMain };
    })()`);
    ok('导进来后那张卡在「颜文字」类', landed.hits.length === 1 && landed.hits[0].category === '颜文字', JSON.stringify(landed));
    ok('没有落进主字卡', landed.inMain === false, JSON.stringify(landed));

    console.log('\n=== 3. 界面：TXT 文件式的多行混排 ===');
    await openImport();
    await paste('【测导入三】\n( ˘ ω ˘ )✧\n🌙\n今天好');
    const sum2 = await ev(`(document.querySelector('#imSum') || {}).textContent || ''`);
    ok('混排读数按三类都报出来',
      /颜文字 1/.test(sum2) && /emoji 1/.test(sum2) && /主字卡 1/.test(sum2), sum2);
    await ev(`(document.querySelector('#imAct [data-sc="all"]') || {}).click()`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!document.querySelector('.ov .sheet')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);
    const landed2 = await ev(`(function(){
      var gs = XZ.groups().filter(function (g) { return g.name === '测导入三'; })
        .map(function (g) { return { category: g.category, n: (g.cards || []).length }; });
      return gs;
    })()`);
    ok('同名混排落成三组（颜文字 / emoji / 主字卡）',
      landed2.length === 3 && landed2.some(g => g.category === '颜文字' && g.n === 1) &&
      landed2.some(g => g.category === 'emoji' && g.n === 1) &&
      landed2.some(g => g.category === '主字卡' && g.n === 1), JSON.stringify(landed2));

    console.log('\n=== 4. 反向：坏 JSON 仍报坏包，不吞成文本 ===');
    await openImport();
    await paste('{"app":"xuzika-cards","groups":');
    const sum3 = await ev(`(document.querySelector('#imSum') || {}).textContent || ''`);
    ok('截断的自家 JSON 仍说「没解析出来」', /没解析出来|坏/.test(sum3), sum3);
    await ev(`XZ.closeSheet()`);

    ok('零异常', errors.length === 0, errors.join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常：' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();

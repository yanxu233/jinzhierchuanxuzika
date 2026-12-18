/* 分卷备份（.partNofM.json）导回字卡库（2026-12-07）。
   上游「整份存不住」时会把同一份 JSON 的字节按固定大小切段，每一卷单独都不是合法 JSON，
   切点还常落在汉字中间。用户报「全部的专属字卡全部选择后无法导入」，报的是「JSON 没解析出来」。
   这里量四件事：
     [0] 静态：文件口可多选、按卷号认、先拼字节最后只解码一次（不许逐卷 readAsText）、
               少卷时说缺第几份、多选时文件选择器报份数；
     [1] 正路：三卷（切点故意落在汉字中间）一起选中 → 认出裸库 → 导到专属 → 卡片逐字不差；
     [2] 增量：一次只给一份（有的系统选择器就这样）→ 攒到第三份自动拼；
     [3] 反向：单独一卷不再掉进「JSON 没解析出来」；混进普通文件当场说清。
   跑法：node tools/_smoke_lib_parts.cjs（自起 8851 server；XZ_SERVE=dist 换服务目录，静态读源码）。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = Number(process.env.XZ_PORT || 8851);
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-parts-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const VIEW = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

/* 一份与上游「专属字卡」同形的裸库（mochi 键 ＋ [组名,[卡…]]） */
const PAYLOAD = {
  text: [], kaomoji: [], emoji: [], sticker: [], image: [], poke: [], voice: []
};
const BIG = '中'.repeat(12000);           // 36KB 的一句：切点必然会落在它里面
PAYLOAD.text.push(['闭环·甲', ['今天也想你。', BIG, '末尾那句。']]);
PAYLOAD.text.push(['闭环·乙', ['第二组的一句话，带标点。']]);
PAYLOAD.kaomoji.push(['闭环·丙', ['(´・ω・`)']]);
const JSON_TEXT = JSON.stringify(PAYLOAD);
const BUF = Buffer.from(JSON_TEXT, 'utf8');

/* 找一个「汉字中间」的字节当切点：0x80~0xBF 都是多字节字符的续字节 */
function cutNear(at) {
  for (let i = at; i < BUF.length - 1; i++) if ((BUF[i] & 0xC0) === 0x80) return i;
  return at;
}
const C1 = cutNear(Math.floor(BUF.length / 3));
const C2 = cutNear(Math.floor(BUF.length * 2 / 3));
const PARTS = [BUF.slice(0, C1), BUF.slice(C1, C2), BUF.slice(C2)];
const PART_B64 = PARTS.map(b => b.toString('base64'));
const BIG_IDX = 1;                        // BIG 在 cards 里的下标

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  const errors = [];
  let ws;

  try {
    /* ---------- [0] 静态 ---------- */
    const partReLine = (VIEW.split('\n').find(l => l.indexOf('IM_PART_RE =') >= 0) || '');
    const impRegion = VIEW.slice(VIEW.indexOf("bd.querySelector('#imFile')"),
      VIEW.lastIndexOf("bd.querySelector('#imGo')"));
    ok('文件口可一次多选', /id="imFile" multiple/.test(VIEW));
    ok('按卷名认（partNofM.json，不分大小写）',
      /\.part\(/.test(partReLine) && /of\(/.test(partReLine) && /\$\/i/.test(partReLine), JSON.stringify(partReLine.trim()));
    ok('先拼同一根字节流再解码（Blob 接这几卷）', /new Blob\(acc\.list\)/.test(VIEW));
    ok('整份只解码一次（readAsText 读的是拼好的 blob）', /merged\.readAsText\(blob\)/.test(impRegion));
    ok('没有逐卷 readAsText（切点会劈坏汉字）',
      !/readAsText\((?!blob)[^)]*\)/.test(impRegion.replace(/fr\.readAsText\(f\)/g, '')));
    ok('少卷时只说缺第几份', /还缺第 '\s*\+\s*acc\.miss\.join/.test(VIEW));
    ok('换一份备份就重来（base/total 变了清账）',
      /imParts\.base !== scan\.base \|\| imParts\.total !== scan\.total/.test(VIEW));
    ok('多选时选择器报份数，不只报第一枚文件名', /已选 '\s*\+\s*fs\.length\s*\+\s*' 个文件/.test(APP));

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
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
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
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        errors.push((d.text || 'exception') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') +
          (d.url ? ' :: ' + d.url + ':' + (d.lineNumber || 0) : ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_pt=' + token });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!XZ.go`).catch(() => false);
        if (ready) { await sleep(300); break; }
        await sleep(150);
      }
      await ev(`XZ.go('cards')`);
      for (let i = 0; i < 60; i++) {
        if (await ev(`!!document.querySelector('[data-act="more"]')`).catch(() => false)) break;
        await sleep(100);
      }
    };

    /* 打开「⋯ → 导入」；返回是否拿到 #imFile */
    const openImportSheet = async () => {
      await ev(`document.querySelector('[data-act="more"]').click()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('.ov [data-a="import"]')`).catch(() => false)) break;
        await sleep(80);
      }
      await ev(`document.querySelector('.ov [data-a="import"]').click()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#imFile')`).catch(() => false)) return true;
        await sleep(80);
      }
      return false;
    };
    const sumText = () => ev(`(document.querySelector('#imSum') || {}).textContent || ''`);
    const waitSum = async (re, ms) => {
      const until = Date.now() + (ms || 6000);
      let t = '';
      while (Date.now() < until) {
        t = await sumText();
        if (re.test(t)) return t;
        await sleep(80);
      }
      return t;
    };
    /* 把几卷真交给 #imFile（DataTransfer＝页面里能拿到的最接近真人选择的形状） */
    const feed = async (names, b64s) => {
      const expr = `(function(){
        function mk(b64, name){
          var raw = atob(b64), u = new Uint8Array(raw.length);
          for (var i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
          return new File([u], name, { type: 'application/json' });
        }
        var dt = new DataTransfer();
        var names = ${JSON.stringify(names)}, b64s = ${JSON.stringify(b64s)};
        for (var i = 0; i < names.length; i++) dt.items.add(mk(b64s[i], names[i]));
        var inp = document.querySelector('#imFile');
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        return inp.multiple === true && inp.files.length;
      })()`;
      return ev(expr);
    };
    const PNAME = i => '言字卡-字卡-专属.part' + i + 'of3.json';

    await nav();

    /* ---------- [1] 三卷（切点落在汉字中间）一起选中 ---------- */
    ok('切点确实落在汉字中间（前提成立）',
      (BUF[C1] & 0xC0) === 0x80 && BUF[C1 - 1] >= 0x80, 'cut=' + C1 + ' bytes=' + BUF[C1 - 1] + ',' + BUF[C1]);
    ok('整份原件本身是合法 JSON（前提成立）', (() => { try { JSON.parse(JSON_TEXT); return true; } catch (e) { return false; } })());
    ok('三卷单独都不是合法 JSON（前提成立）', (() => {
      try { JSON.parse(PARTS[0].toString('utf8')); return false; } catch (e) { return true; }
    })());

    ok('打开导入面板', await openImportSheet());
    const fedAll = await feed([PNAME(1), PNAME(2), PNAME(3)], PART_B64);
    ok('三卷一起交给文件口', fedAll === 3, String(fedAll));
    let t = await waitSum(/认出是/, 15000);
    ok('拼回后认出来了（不再说 JSON 没解析出来）', /认出是/.test(t) && !/没解析出来/.test(t), JSON.stringify(t.slice(0, 120)));
    ok('报的组数对（3 组）', /共 3 组/.test(t), JSON.stringify(t.slice(0, 200)));
    const rows = await ev(`document.querySelectorAll('#imPrevList .xp-row').length`);
    ok('预览列出 3 组', rows === 3, String(rows));
    const rowNames = await ev(`Array.prototype.map.call(document.querySelectorAll('#imPrevList .xp-k'), function(x){return x.textContent;}).join('|')`);
    ok('组名逐字不差（没有接缝乱码）',
      rowNames.indexOf('闭环·甲') >= 0 && rowNames.indexOf('闭环·乙') >= 0 && rowNames.indexOf('闭环·丙') >= 0,
      JSON.stringify(rowNames));

    await ev(`document.querySelector('#imAct [data-sc="own"]').click()`);
    let landed = null;
    for (let i = 0; i < 60; i++) {
      landed = await ev(`(function(){
        var gs = XZ.groups().filter(function(g){ return /^闭环·/.test(g.name || ''); });
        return gs.map(function(g){ return { name: g.name, scope: g.scope, n: (g.cards||[]).length, cards: g.cards }; });
      })()`).catch(() => null);
      if (landed && landed.length === 3 && landed.every(g => g.n > 0)) break;
      await sleep(150);
    }
    const gA = (landed || []).find(g => g.name === '闭环·甲');
    ok('三组都落到专属', (landed || []).length === 3 && (landed || []).every(g => g.scope === 'own'),
      JSON.stringify((landed || []).map(g => g.name + '/' + g.scope)));
    ok('跨切点那一句逐字不差（2 + 12000 + 2 张）',
      !!gA && gA.n === 3 && gA.cards[0] === '今天也想你。' && gA.cards[2] === '末尾那句。',
      JSON.stringify(gA && { n: gA.n, first: gA.cards[0], last: gA.cards[2] }));
    ok('中间那张长句与原件完全一致', !!gA && gA.cards[BIG_IDX] === BIG,
      JSON.stringify(gA && { len: (gA.cards[BIG_IDX] || '').length, ok: gA.cards[BIG_IDX] === BIG }));
    ok('颜文字组也原样', (landed || []).some(g => g.name === '闭环·丙' && g.cards[0] === '(´・ω・`)'));

    /* ---------- [2] 一次只给一份：攒到第三份自动拼 ---------- */
    await ev(`XZ.closeSheet && XZ.closeSheet()`);
    await sleep(150);
    ok('重开导入面板', await openImportSheet());
    await feed([PNAME(1)], [PART_B64[0]]);
    t = await waitSum(/还缺/, 6000);
    ok('只给第 1 份时说清还缺第 2、3 份', /已收第 1 份/.test(t) && /还缺第 2、3 份/.test(t), JSON.stringify(t));
    ok('只给第 1 份时不冒充「JSON 没解析出来」', !/没解析出来/.test(t));
    await feed([PNAME(3)], [PART_B64[2]]);
    t = await waitSum(/还缺/, 6000);
    ok('补第 3 份后仍只缺第 2 份（乱序也认）', /已收第 1、3 份/.test(t) && /还缺第 2 份/.test(t), JSON.stringify(t));
    await feed([PNAME(2)], [PART_B64[1]]);
    t = await waitSum(/认出是/, 15000);
    ok('补齐那一刻自动拼好并认出来', /认出是/.test(t) && /共 3 组/.test(t), JSON.stringify(t.slice(0, 120)));
    const rows2 = await ev(`document.querySelectorAll('#imPrevList .xp-row').length`);
    ok('分三次交也摆在预览里', rows2 === 3, String(rows2));

    /* ---------- [3] 反向对照 ---------- */
    await ev(`XZ.closeSheet && XZ.closeSheet()`);
    await sleep(150);
    ok('第三次打开导入面板', await openImportSheet());
    await feed([PNAME(1), 'audit.json'], [PART_B64[0],
      Buffer.from('{"app":"xuzika-cards","groups":[]}', 'utf8').toString('base64')]);
    t = await waitSum(/混着/, 6000);
    ok('混着普通文件时当场说清', /混着分卷和普通文件/.test(t), JSON.stringify(t));
    ok('混批时不误报 JSON 坏包', !/没解析出来/.test(t));
    await feed([PNAME(1), PNAME(2), PNAME(3), 'x.part1of2.json'], [PART_B64[0], PART_B64[1], PART_B64[2],
      Buffer.from('x', 'utf8').toString('base64')]);
    t = await waitSum(/不是同一份|对不上/, 6000);
    ok('不同备份的卷混在一起时说清', /不是同一份备份/.test(t), JSON.stringify(t));

    /* 反向：单卷不伪装成普通 JSON 报错（前面已量），再确认旧的单文件路没被改坏 */
    await ev(`XZ.closeSheet && XZ.closeSheet()`);
    await sleep(150);
    await openImportSheet();
    await feed(['solo.json'], [Buffer.from(JSON.stringify({
      app: 'xuzika-cards', v: 1,
      groups: [{ name: '单文件·丁', category: '主字卡', scope: 'own', cards: ['单文件照旧能读。'] }]
    }), 'utf8').toString('base64')]);
    t = await waitSum(/认出是/, 10000);
    ok('普通单文件照旧（没被分卷那条路吃掉）', /认出是/.test(t) && /专属 1 组/.test(t), JSON.stringify(t.slice(0, 160)));

    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n==== _smoke_lib_parts : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message ? e.message : e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
    process.exitCode = fail ? 1 : 0;
  }
})();

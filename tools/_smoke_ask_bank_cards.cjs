/* ===========================================================
   _smoke_ask_bank_cards.cjs — 题库与提问记录里的单选/多选答案快捷存入字卡库（2026-12-24）
   跑法：node tools/_smoke_ask_bank_cards.cjs
         （自起随机端口 + 无头 Chrome；XZ_SERVE=dist 可量产物）

   用户口径：「提问功能题库里的单选多选题答案要可以快捷存入字卡库
   （是侧边栏里的字卡库，用于联系人聊天时可以使用的字卡）」；
   追问：「也需要可以直接在历史记录里使用这个功能，因为之前没有这个功能，
   所以很多字卡没有存进去啊」。

   守这些：
     A 静态：ask.js 的 BANK_CARD_GROUP / cardableItem / optsToCards / bankToCards /
       histToCards / XZ.askBankToCards / XZ.askHistToCards、行上「存字卡」、
       摊开里每句「存」+「全部存进字卡库」、历史单题/问卷子题/整份问卷「存字卡」、CSS v502、英译
     B 题库面板：单选/多选行有「存字卡」，文字题/评分题没有
     C 一键整题存：进公用字卡·主字卡组「题库答案」，选项全在；同句重复点不重复堆；
       再点已在时 toast 说明；组只建一次
     D 摊开只读答案：每句带「存」可单存一句；底下一枚「全部存进字卡库」补齐其余
     E 函数口：XZ.askBankToCards 单存某下标；文字题返回 type 错误、不存在题返回 bad
     F 聊天可用：组在公用主字卡池 XZ.pool('main', cid, cid) 里且 groupUsableFor 为真
     G 320 窄屏：题库行与摊开答案都不横溢
     H 历史记录：单题 / TA 反问 / 问卷子题 / 整份问卷 的「存字卡」按钮、存入内容与去重、
       XZ.askHistToCards 边界、答案进公用主字卡池、320 动作条不横溢
     I 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-bank-cards-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const rootSrc = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const askSrc = rootSrc('js/ask.js');
const cssSrc = rootSrc('css/muse-views.css');
const enSrc = rootSrc('js/lang-en.js');

console.log('[A] 静态接线');
ok('ask.js 有题库答案存字卡库的常量与出入口',
  /var BANK_CARD_GROUP = '题库答案'/.test(askSrc) &&
  /function bankCardable/.test(askSrc) && /function bankToCards/.test(askSrc) &&
  /XZ\.askBankToCards\s*=/.test(askSrc));
ok('ask.js 列表行给单选/多选挂「存字卡」按钮（组上带 data-bankcard / 文案）',
  /canCard[\s\S]{0,80}data-bankcard/.test(askSrc) || /data-bankcard[\s\S]{0,80}存字卡/.test(askSrc));
ok('ask.js 按原题型认单选/多选（被换成文字题也认原选项），且两个口径一致',
  /function cardOrigType\(x\)[\s\S]{0,160}t === 'choice' \|\| t === 'multi'/.test(askSrc) &&
  /function cardableItem\(x\) \{[\s\S]{0,120}cardOrigType\(x\)/.test(askSrc) &&
  /function bankCardable\(it\) \{ return cardableItem\(it\); \}/.test(askSrc));
ok('ask.js 摊开只读答案带每句「存」与「全部存进字卡库」',
  /data-bankoptcard/.test(askSrc) && /data-bankopti/.test(askSrc) &&
  /askh-bank-optfoot/.test(askSrc) && /全部存进字卡库/.test(askSrc));
ok('CSS v502 有单句存按钮与底部条样式，窄屏有缩 pad',
  /v502 · 题库单选\/多选答案可快捷存入字卡库/.test(cssSrc) &&
  /\.askh-bank-optb\{/.test(cssSrc) && /\.askh-bank-optfoot\{/.test(cssSrc) &&
  /@media \(max-width:360px\)[\s\S]{0,120}\.askh-bank-optb\{padding:1px 4px\}/.test(cssSrc));
ok('英译补了按钮/组名/提示与动态句',
  /'存字卡': 'Save cards'/.test(enSrc) && /'整份存字卡': 'Save survey cards'/.test(enSrc) &&
  /'全部存进字卡库': 'Save all to cards'/.test(enSrc) &&
  /'题库答案': 'Bank answers'/.test(enSrc) &&
  /已存进字卡库「题库答案」· 新增/.test(enSrc) &&
  /已经在字卡库「题库答案」里了/.test(enSrc));
ok('历史记录同样接「存字卡」：单题 / 问卷逐题 / 整份问卷与函数口',
  /function histToCards/.test(askSrc) && /XZ\.askHistToCards\s*=/.test(askSrc) &&
  /data-histcard/.test(askSrc) && /整份存字卡/.test(askSrc) &&
  /histCard = e\.target\.closest\('\[data-histcard\]'\)/.test(askSrc));
ok('历史答案自由勾选：候选句柄（选项/文字答句/我写的）＋选句面板＋函数口',
  /function histCardItemsOf/.test(askSrc) && /function histCardItems\(/.test(askSrc) &&
  /function histSaveCards/.test(askSrc) && /function splitCardLines/.test(askSrc) &&
  /XZ\.askHistCardItems\s*=/.test(askSrc) && /XZ\.askHistCards\s*=/.test(askSrc) &&
  /function cardPickHTML/.test(askSrc) && /data-hcardpick/.test(askSrc) &&
  /data-hcardsave/.test(askSrc) && /data-hcardall/.test(askSrc) && /data-hcardnone/.test(askSrc) &&
  /TA 抽的字卡/.test(askSrc) && /TA 答的/.test(askSrc) && /你写的/.test(askSrc));
ok('CSS v574 有选句面板样式；英译补了面板/标签/动态句',
  /v574 · 提问历史：答案自由勾选存入字卡库/.test(cssSrc) &&
  /\.askh-cardpick\{/.test(cssSrc) && /\.askh-cardpick-i/.test(cssSrc) &&
  /\.askh-cardpick-save\{/.test(cssSrc) &&
  /'勾选要存进字卡库的句子'/.test(enSrc) && /'TA 抽的字卡'/.test(enSrc) &&
  /'你写的'/.test(enSrc) && /存入字卡库（\(\\d\+\)）/.test(enSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        if (await ev(`!!(window.XZ&&XZ.Ask&&XZ.data&&typeof XZ.contacts==='function'&&document.body.dataset.view)`)) break;
        await sleep(200);
      }
    };
    await nav();
    await ev('localStorage.clear()');
    await nav();
    await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);
    for (let i = 0; i < 40; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break; await sleep(200);
    }
    for (let i = 0; i < 20; i++) {
      const d = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
      if (!d) break; await sleep(120);
    }
    await sleep(300);

    const cid = await ev(`XZ.contacts()[0].id`);
    const seed = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var a=XZ.askBankAdd(cid,{type:'choice',text:'晚餐吃什么？',opts:['火锅','烧烤','沙拉']});
      var b=XZ.askBankAdd(cid,{type:'multi',text:'周末做什么？',opts:['睡觉','出门','打游戏'],max:2});
      var c=XZ.askBankAdd(cid,{type:'text',text:'今天心情如何？'});
      var d=XZ.askBankAdd(cid,{type:'sat',text:'今天打几分？',satMax:10});
      var e=XZ.askBankAdd(cid,{type:'choice',text:'喝什么？',opts:['茶','咖啡','果汁']});
      XZ.touch();
      return { a:a.item&&a.item.id, b:b.item&&b.item.id, c:c.item&&c.item.id,
        d:d.item&&d.item.id, e:e.item&&e.item.id };
    })()`);
    ok('打底：单选/多选/文字/评分四题进题库', !!(seed.a && seed.b && seed.c && seed.d && seed.e), seed);

    await ev(`XZ.Ask.history({bank:true}); true`);
    for (let i = 0; i < 30 && !(await has('#askhBankBd')); i++) await sleep(100);
    await ev(`(function(){var b=document.querySelector('[data-bankopen]'); if(b && document.querySelector('#askhBankBd').hidden) b.click(); return true;})()`);
    await sleep(250);

    console.log('\n[B] 题库行上的「存字卡」按钮');
    const rowBtns = await ev(`(function(){
      function btn(id){ var b=document.querySelector('#askhBankList [data-bankcard="'+id+'"]'); return b?{t:b.textContent,title:b.title}:null; }
      return { a:btn(${JSON.stringify(seed.a)}), b:btn(${JSON.stringify(seed.b)}),
        c:btn(${JSON.stringify(seed.c)}), d:btn(${JSON.stringify(seed.d)}), e:btn(${JSON.stringify(seed.e)}) };
    })()`);
    ok('单选题行有「存字卡」按钮', rowBtns.a && rowBtns.a.t === '存字卡', rowBtns.a);
    ok('多选题行有「存字卡」按钮', rowBtns.b && rowBtns.b.t === '存字卡', rowBtns.b);
    ok('文字题 / 评分题没有「存字卡」按钮', !rowBtns.c && !rowBtns.d, { c: rowBtns.c, d: rowBtns.d });

    console.log('\n[C] 一键整题存入字卡库');
    const lastToast = `(function(){var ts=document.querySelectorAll('.toast-stack .toast');return ts.length?ts[ts.length-1].textContent:'';})()`;
    const save1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      document.querySelector('#askhBankList [data-bankcard="${seed.a}"]').click();
      var gs=XZ.groups().filter(function(g){ return g.name==='题库答案'; });
      var g=gs[0]||null;
      return { n:gs.length, id:g&&g.id, cat:g&&g.category, scope:g&&g.scope, cards:g?g.cards.slice(0,10):[],
        toast:${lastToast} };
    })()`);
    ok('自动建公用主字卡组「题库答案」并存入 3 个选项',
      save1.n === 1 && save1.cat === '主字卡' && save1.scope === 'public' &&
      ['火锅','烧烤','沙拉'].every(function (x) { return save1.cards.indexOf(x) >= 0; }), save1);
    ok('toast 报新增 3 句', /新增 3 句/.test(save1.toast || ''), save1.toast);

    const save1b = await ev(`(function(){
      document.querySelector('#askhBankList [data-bankcard="${seed.a}"]').click();
      var gs=XZ.groups().filter(function(g){ return g.name==='题库答案'; });
      return { n:gs.length, cards:gs[0]?gs[0].cards.slice(0,10):[],
        toast:${lastToast} };
    })()`);
    ok('再点一次：不重复建组、不重复堆卡、toast 说已在',
      save1b.n === 1 && save1b.cards.length === 3 &&
      /已经在字卡库「题库答案」里了/.test(save1b.toast || ''), save1b);

    const saveMulti = await ev(`(function(){
      document.querySelector('#askhBankList [data-bankcard="${seed.b}"]').click();
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      return { cards:g?g.cards.slice(0,10):[], toast:${lastToast} };
    })()`);
    ok('多选题一键存入：三句都在「题库答案」，报新增 3 句',
      ['火锅','烧烤','沙拉','睡觉','出门','打游戏'].every(function (x) { return saveMulti.cards.indexOf(x) >= 0; }) &&
      /新增 3 句/.test(saveMulti.toast || ''), saveMulti);

    console.log('\n[D] 摊开只读答案：单句存 / 全部存进字卡库');
    const openOpts = await ev(`(function(){
      document.querySelector('#askhBankList [data-bankopenq="${seed.e}"]').click();
      var box=document.querySelector('#askhBankList .askh-bank-opts');
      var row=document.querySelector('#askhBankList [data-bankopenq="${seed.e}"]').closest('.askh-bank-i');
      var box2=row?row.querySelector('.askh-bank-opts'):box;
      return { n:box2?box2.querySelectorAll('.askh-bank-optb').length:0,
        all:!!(box2&&box2.querySelector('.askh-bank-optfoot [data-bankcard]')),
        allTxt:(box2&&box2.querySelector('.askh-bank-optfoot [data-bankcard]')||{}).textContent||'',
        foot:(box2&&box2.querySelector('.askh-bank-optfoot')||{}).textContent||'' };
    })()`);
    ok('摊开单选答案：每句一枚「存」＋底下一枚「全部存进字卡库」',
      openOpts.n === 3 && openOpts.all && openOpts.allTxt === '全部存进字卡库', openOpts);

    const saveOne = await ev(`(function(){
      var row=document.querySelector('#askhBankList [data-bankopenq="${seed.e}"]').closest('.askh-bank-i');
      row.querySelectorAll('.askh-bank-optb')[2].click();
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      return { cards:g?g.cards.slice(0,12):[], toast:${lastToast} };
    })()`);
    ok('点第三句「存」只存「果汁」，另外两句没进来',
      saveOne.cards.indexOf('果汁') >= 0 && saveOne.cards.indexOf('茶') < 0 && saveOne.cards.indexOf('咖啡') < 0, saveOne);

    const saveAll = await ev(`(function(){
      var row=document.querySelector('#askhBankList [data-bankopenq="${seed.e}"]').closest('.askh-bank-i');
      row.querySelector('.askh-bank-optfoot [data-bankcard]').click();
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      return { cards:g?g.cards.slice(0,12):[], toast:${lastToast} };
    })()`);
    ok('再点「全部存进字卡库」：补齐另外两句，已有的「果汁」不重复',
      ['茶','咖啡','果汁'].every(function (x) { return saveAll.cards.indexOf(x) >= 0; }) &&
      saveAll.cards.filter(function (x) { return x === '果汁'; }).length === 1 &&
      /新增 2 句（1 句已有）/.test(saveAll.toast || ''), saveAll);

    console.log('\n[E] 函数口与边界');
    const fnCases = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r1=XZ.askBankToCards(cid, ${JSON.stringify(seed.c)});
      var r2=XZ.askBankToCards(cid, 'qb_none');
      var r3=XZ.askBankToCards(cid, ${JSON.stringify(seed.d)});
      var r4=XZ.askBankToCards(cid, ${JSON.stringify(seed.e)}, 0);
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      return { t:r1&&r1.why, bad:r2&&r2.why, sat:r3&&r3.why, r4ok:r4&&r4.ok, r4dup:r4&&r4.dup,
        hasTea:g?g.cards.indexOf('茶')>=0:false };
    })()`);
    ok('文字题 / 评分题拒绝存字卡（why=type），不存在题 why=bad',
      fnCases.t === 'type' && fnCases.sat === 'type' && fnCases.bad === 'bad', fnCases);
    ok('单存下标 0（茶，已在库）返回 ok 但 added=0 / dup=1', fnCases.r4ok && fnCases.r4dup === 1 && fnCases.hasTea, fnCases);

    console.log('\n[F] 聊天可用（公用主字卡池）');
    const pooled = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      var p=XZ.pool('main', cid, cid);
      var hit=['火锅','烧烤','沙拉','睡觉','出门','打游戏','茶','咖啡','果汁'].filter(function(x){ return p.indexOf(x)>=0; });
      return { usable:g?!!XZ.groupUsableFor(g, cid):false, hit:hit.length, list:p.length };
    })()`);
    ok('「题库答案」组是可用主字卡池，9 句答案联系人聊天都抽得到',
      pooled.usable && pooled.hit === 9, pooled);

    console.log('\n[G] 320 窄屏不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 2.5, mobile: true });
    await sleep(250);
    const narrow = await ev(`(function(){
      var list=document.getElementById('askhBankList');
      var rows=list?list.querySelectorAll('.askh-bank-i'):[];
      var over=0, openBox=null, info=[];
      function w(el){ var r=el.getBoundingClientRect(); return Math.round(r.width); }
      for (var i=0;i<rows.length;i++){
        var r=rows[i];
        var lb=r.querySelector('.askh-bank-l2');
        var bad = r.scrollWidth > r.clientWidth + 1 || (lb && lb.scrollWidth > lb.clientWidth + 1);
        if (bad) {
          over++;
          info.push({ rsw:r.scrollWidth, rcw:r.clientWidth, lsw:lb?lb.scrollWidth:0, lcw:lb?lb.clientWidth:0,
            l2w:lb?w(lb):0, sw:lb&&lb.querySelector('.askh-bank-sw')?w(lb.querySelector('.askh-bank-sw')):0,
            perm:lb&&lb.querySelector('.askh-bank-perm')?w(lb.querySelector('.askh-bank-perm')):0,
            acts:lb&&lb.querySelector('.askh-bank-acts')?w(lb.querySelector('.askh-bank-acts')):0,
            btns:lb?Array.prototype.map.call(lb.querySelectorAll('.askh-bank-b'),function(b){return {t:b.textContent,w:w(b)}}):[] });
        }
      }
      var rowA=document.querySelector('#askhBankList [data-bankopenq="${seed.b}"]');
      if (rowA) rowA.click();
      var rowB=document.querySelector('#askhBankList [data-bankopenq="${seed.b}"]');
      if (rowB) {
        var box=rowB.closest('.askh-bank-i').querySelector('.askh-bank-opts');
        if (box) openBox={ sw:box.scrollWidth, cw:box.clientWidth, over:box.scrollWidth>box.clientWidth+1 };
      }
      return { rows:rows.length, over:over, info:info, openBox:openBox,
        docOver:document.documentElement.scrollWidth > window.innerWidth + 1 };
    })()`);
    ok('320 宽：题库行不横溢、摊开的多选答案格也不横溢',
      narrow.rows >= 4 && narrow.over === 0 && narrow.openBox && !narrow.openBox.over, narrow);

    console.log('\n[H] 历史记录：单题 / 问卷逐题 / 整份问卷 存字卡');
    const hseed = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var q1=XZ.push('me','历史单选：周末去哪？',{ kind:'ask', ask:{ type:'choice', opts:['历史公园','历史商场','历史在家'], status:'answered', pickIdx:1, dueAt:0 } },cid);
      var q2=XZ.push('me','历史多选：吃什么？',{ kind:'ask', ask:{ type:'multi', opts:['历史面条','历史米饭','历史粥'], max:2, status:'waiting', dueAt:0 } },cid);
      var q3=XZ.push('me','历史文字：说一句',{ kind:'ask', ask:{ type:'text', opts:[], status:'waiting', dueAt:0 } },cid);
      var qt=XZ.push('ta','TA 的反问单选？',{ kind:'ask', ask:{ type:'choice', by:'ta', opts:['TA答甲','TA答乙'], status:'waiting', dueAt:0 } },cid);
      var qchg=XZ.push('me','历史改文字：原单选？',{ kind:'ask', ask:{ type:'text', fromType:'choice', changed:'text', opts:['改前甲','改前乙'], status:'answered', pickIdx:0, dueAt:0 } },cid);
      /* 文字题答过的：TA 抽的字卡（parts）与 TA 反问文字题时我写的句子（myText）。 */
      var qtext=XZ.push('me','历史文字答过：说一句',{ kind:'ask', ask:{ type:'text', opts:null, status:'answered', parts:['历史字卡甲','历史字卡乙'], dueAt:0 } },cid);
      var qmy=XZ.push('ta','TA 的反问文字？',{ kind:'ask', ask:{ type:'text', by:'ta', opts:null, status:'answered', myText:'我写的第一句。我写的第二句！', dueAt:0 } },cid);
      /* 自由勾选用：一道新单选，只挑其中两句存。 */
      var qfree=XZ.push('me','自由勾选：挑着存？',{ kind:'ask', ask:{ type:'choice', opts:['自由甲','自由乙','自由丙'], status:'answered', pickIdx:2, dueAt:0 } },cid);
      var sv=XZ.push('me','问卷 · 4 题：历史问卷',{ kind:'survey', survey:{
        by:'me',
        qs:[
          { type:'choice', text:'历史问卷颜色？', opts:['历史红','历史蓝'], max:3 },
          { type:'multi', text:'历史问卷水果？', opts:['历史苹果','历史香蕉','历史梨'], max:2 },
          { type:'text', text:'历史问卷感想？', opts:[], max:null },
          { type:'text', fromType:'choice', changed:'text', text:'历史问卷改问？', opts:['历史感想甲','历史感想乙'], max:null }
        ],
        answers:[null,null,{ text:'历史问卷答句' },null], status:'waiting', gapMs:5000
      } },cid);
      XZ.touch();
      return { q1:q1.id, q2:q2.id, q3:q3.id, qt:qt.id, qchg:qchg.id,
        qtext:qtext.id, qmy:qmy.id, qfree:qfree.id, sv:sv.id };
    })()`);
    ok('打底：历史里 8 条单题 + 1 份 4 题问卷', !!(hseed.q1 && hseed.q2 && hseed.q3 && hseed.qt && hseed.qchg &&
      hseed.qtext && hseed.qmy && hseed.qfree && hseed.sv), hseed);

    await ev(`XZ.closeSheet(); XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askHistList')); i++) await sleep(100);
    await sleep(200);

    const hBtns = await ev(`(function(){
      var list=document.getElementById('askHistList');
      function open(id){ var r=list.querySelector('[data-exp="'+id+'"]'); if(r) r.click(); }
      [${JSON.stringify(hseed.q1)},${JSON.stringify(hseed.q2)},${JSON.stringify(hseed.q3)},
       ${JSON.stringify(hseed.qt)},${JSON.stringify(hseed.qchg)},${JSON.stringify(hseed.qtext)},
       ${JSON.stringify(hseed.qmy)},${JSON.stringify(hseed.qfree)},${JSON.stringify(hseed.sv)}].forEach(open);
      function hasCard(id){
        var item=list.querySelector('.dvhist-item:not(.dvhist-sub):has([data-exp="'+id+'"])');
        var b=item?item.querySelector('[data-histcard="'+id+'"]'):null;
        return b?{t:b.textContent}:null;
      }
      var r = {
        q1: hasCard(${JSON.stringify(hseed.q1)}),
        q2: hasCard(${JSON.stringify(hseed.q2)}),
        q3: hasCard(${JSON.stringify(hseed.q3)}),
        qt: hasCard(${JSON.stringify(hseed.qt)}),
        qchg: hasCard(${JSON.stringify(hseed.qchg)}),
        qtext: hasCard(${JSON.stringify(hseed.qtext)}),
        qmy: hasCard(${JSON.stringify(hseed.qmy)}),
        qfree: hasCard(${JSON.stringify(hseed.qfree)}),
        sv: hasCard(${JSON.stringify(hseed.sv)})
      };
      /* 展开问卷子题行：单选/改问原选项/已答文字题都有「存字卡」，没答的纯文字子题没有。
         ⚠ 每次点子行都会整表重画，重新查一次，别在旧节点上接着点。 */
      var sub0=document.querySelector('#askHistList [data-exp="${hseed.sv}#0"]');
      if (sub0) sub0.click();
      var sub1=document.querySelector('#askHistList [data-exp="${hseed.sv}#1"]');
      if (sub1) sub1.click();
      var sub2=document.querySelector('#askHistList [data-exp="${hseed.sv}#2"]');
      if (sub2) sub2.click();
      var sub3=document.querySelector('#askHistList [data-exp="${hseed.sv}#3"]');
      if (sub3) sub3.click();
      var b0=document.querySelector('#askHistList [data-histcard="${hseed.sv}#0"]');
      var b1=document.querySelector('#askHistList [data-histcard="${hseed.sv}#1"]');
      var b2=document.querySelector('#askHistList [data-histcard="${hseed.sv}#2"]');
      var b3=document.querySelector('#askHistList [data-histcard="${hseed.sv}#3"]');
      r.sub0=b0?b0.textContent:null; r.sub1=b1?b1.textContent:null;
      r.sub2=b2?b2.textContent:null; r.sub3=b3?b3.textContent:null;
      return r;
    })()`);
    ok('历史单题展开：单选/多选/反问单选/改问原单选/已答文字题（TA 字卡、我写的）都有「存字卡」，没答的纯文字题没有',
      hBtns.q1 && hBtns.q1.t === '存字卡' && hBtns.q2 && hBtns.q2.t === '存字卡' &&
      hBtns.qt && hBtns.qt.t === '存字卡' && hBtns.qchg && hBtns.qchg.t === '存字卡' &&
      hBtns.qtext && hBtns.qtext.t === '存字卡' && hBtns.qmy && hBtns.qmy.t === '存字卡' && !hBtns.q3, hBtns);
    ok('问卷组展开：「整份存字卡」在位；子题里单选/多选/已答文字题/原单选改问都有「存字卡」',
      hBtns.sv && hBtns.sv.t === '整份存字卡' && hBtns.sub0 === '存字卡' && hBtns.sub1 === '存字卡' &&
      hBtns.sub2 === '存字卡' && hBtns.sub3 === '存字卡', hBtns);

    console.log('\n[H2] 历史记录：点「存字卡」摊开选句面板，自由勾选');
    const pick1 = await ev(`(function(){
      var btn=document.querySelector('#askHistList [data-histcard="${hseed.q1}"]');
      if (btn) btn.click();
      var box=document.querySelector('#askHistList .askh-cardpick[data-hcardbox="${hseed.q1}"]');
      if (!box) return { box:false };
      var cbs=box.querySelectorAll('input[data-hcardpick]');
      var tags=[]; box.querySelectorAll('.askh-cardpick-i').forEach(function(l){ tags.push(l.textContent); });
      var sv=box.querySelector('[data-hcardsave]');
      return { box:true, n:cbs.length, checked:[].map.call(cbs,function(c){return c.checked;}),
        tags:tags, save:sv?sv.textContent:'' };
    })()`);
    ok('点「存字卡」摊开选句面板：3 个选项默认全勾、标出 TA 选的那句、按钮写「存入字卡库（3）」',
      pick1.box && pick1.n === 3 && pick1.checked.every(Boolean) &&
      pick1.tags[1].indexOf('TA 选的') >= 0 && pick1.tags[0].indexOf('选项') >= 0 &&
      pick1.save === '存入字卡库（3）', pick1);

    const hSave1 = await ev(`(function(){
      /* 取消勾第一句「历史公园」，只存后两句。 */
      var box=document.querySelector('#askHistList .askh-cardpick[data-hcardbox="${hseed.q1}"]');
      var cb=box.querySelectorAll('input[data-hcardpick]')[0];
      cb.click();
      var saveTxt=box.querySelector('[data-hcardsave]').textContent;
      box.querySelector('[data-hcardsave]').click();
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      var still=!!document.querySelector('#askHistList .askh-cardpick[data-hcardbox="${hseed.q1}"]');
      return { saveTxt:saveTxt, cards:g?g.cards.slice(-12):[], toast:${lastToast}, still:still };
    })()`);
    ok('自由勾选：取消第一句后按钮变「存入字卡库（2）」，只存「历史商场/历史在家」',
      hSave1.saveTxt === '存入字卡库（2）' &&
      hSave1.cards.indexOf('历史商场') >= 0 && hSave1.cards.indexOf('历史在家') >= 0 &&
      hSave1.cards.indexOf('历史公园') < 0 && /新增 2 句/.test(hSave1.toast || '') && !hSave1.still, hSave1);

    const hSave1b = await ev(`(function(){
      /* 再点开、这次全勾存：补进「历史公园」，已有两句不重复。 */
      var btn=document.querySelector('#askHistList [data-histcard="${hseed.q1}"]');
      if (btn) btn.click();
      var box=document.querySelector('#askHistList .askh-cardpick[data-hcardbox="${hseed.q1}"]');
      if (box) box.querySelector('[data-hcardsave]').click();
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      return { n:g?g.cards.filter(function(x){return x==='历史公园';}).length:0, toast:${lastToast} };
    })()`);
    ok('再点开全勾存：补齐「历史公园」、已有两句不重复（新增 1 句（2 句已有））',
      hSave1b.n === 1 && /新增 1 句（2 句已有）/.test(hSave1b.toast || ''), hSave1b);

    const hSaveMore = await ev(`(function(){
      function saveAll(id){
        var btn=document.querySelector('#askHistList [data-histcard="'+id+'"]');
        if (!btn) return null;
        btn.click();
        var box=document.querySelector('#askHistList .askh-cardpick[data-hcardbox="'+id+'"]');
        if (!box) return null;
        var sv=box.querySelector('[data-hcardsave]'); if (sv) sv.click();
        var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
        return { cards:g?g.cards.slice(-16):[], toast:${lastToast} };
      }
      var out = {};
      out.q2 = saveAll(${JSON.stringify(hseed.q2)});
      out.qt = saveAll(${JSON.stringify(hseed.qt)});
      out.qchg = saveAll(${JSON.stringify(hseed.qchg)});
      out.qtext = saveAll(${JSON.stringify(hseed.qtext)});
      out.qmy = saveAll(${JSON.stringify(hseed.qmy)});
      out.sv = saveAll(${JSON.stringify(hseed.sv)});
      return out;
    })()`);
    ok('历史多选存 3 句', hSaveMore.q2 && /新增 3 句/.test(hSaveMore.q2.toast || '') &&
      ['历史面条','历史米饭','历史粥'].every(function(x){return hSaveMore.q2.cards.indexOf(x)>=0;}), hSaveMore.q2);
    ok('TA 反问单选的答案也能存（2 句）', hSaveMore.qt && /新增 2 句/.test(hSaveMore.qt.toast || '') &&
      ['TA答甲','TA答乙'].every(function(x){return hSaveMore.qt.cards.indexOf(x)>=0;}), hSaveMore.qt);
    ok('被答题换题型改成文字题的历史原单选，仍能存回原来的两个答案',
      hSaveMore.qchg && /新增 2 句/.test(hSaveMore.qchg.toast || '') &&
      ['改前甲','改前乙'].every(function(x){return hSaveMore.qchg.cards.indexOf(x)>=0;}), hSaveMore.qchg);
    ok('文字题 TA 抽的字卡（parts）能存进字卡库', hSaveMore.qtext && /新增 2 句/.test(hSaveMore.qtext.toast || '') &&
      ['历史字卡甲','历史字卡乙'].every(function(x){return hSaveMore.qtext.cards.indexOf(x)>=0;}), hSaveMore.qtext);
    ok('TA 反问文字题里我写的句子按句拆开存入', hSaveMore.qmy && /新增 2 句/.test(hSaveMore.qmy.toast || '') &&
      ['我写的第一句','我写的第二句'].every(function(x){return hSaveMore.qmy.cards.indexOf(x)>=0;}), hSaveMore.qmy);
    ok('问卷「整份存字卡」：选项 7 句＋已答文字题答句 1 句共 8 句全进',
      hSaveMore.sv && /新增 8 句/.test(hSaveMore.sv.toast || '') &&
      ['历史红','历史蓝','历史苹果','历史香蕉','历史梨','历史感想甲','历史感想乙','历史问卷答句']
        .every(function(x){return hSaveMore.sv.cards.indexOf(x)>=0;}), hSaveMore.sv);

    const hSaveSub = await ev(`(function(){
      var btn=document.querySelector('#askHistList [data-histcard="${hseed.sv}#1"]');
      if (!btn) {
        var row=document.querySelector('#askHistList [data-exp="${hseed.sv}#1"]');
        if (row) row.click();
        btn=document.querySelector('#askHistList [data-histcard="${hseed.sv}#1"]');
      }
      var box=null;
      if (btn) {
        btn.click();
        box=document.querySelector('#askHistList .askh-cardpick[data-hcardbox="${hseed.sv}#1"]');
        if (box) box.querySelector('[data-hcardsave]').click();
      }
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      return { btn:!!btn, box:!!box, has:g?['历史苹果'].every(function(x){return g.cards.indexOf(x)>=0;}):false,
        toast:${lastToast} };
    })()`);
    ok('问卷子题单独选句存：整句已在库报已在，不重复',
      hSaveSub.has && hSaveSub.box && /已经在字卡库「题库答案」里了/.test(hSaveSub.toast || ''), hSaveSub);

    const hFn = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var rBad=XZ.askHistToCards(cid,'m_none');
      var rTxt=XZ.askHistToCards(cid,${JSON.stringify(hseed.q3)});
      var rPtr=XZ.askHistToCards(cid,${JSON.stringify(hseed.q1)});
      var rNone=XZ.askHistCards(cid,${JSON.stringify(hseed.qfree)},[]);
      var rPick=XZ.askHistCards(cid,${JSON.stringify(hseed.qfree)},['自由甲','自由丙']);
      var g0=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      var hasA0=g0?g0.cards.indexOf('自由甲')>=0:false;
      var hasB0=g0?g0.cards.indexOf('自由乙')>=0:false;
      var hasC0=g0?g0.cards.indexOf('自由丙')>=0:false;
      var rOpt=XZ.askHistToCards(cid,${JSON.stringify(hseed.qfree)},1);
      var g=XZ.groups().filter(function(g){ return g.name==='题库答案'; })[0];
      var items=XZ.askHistCardItems(cid,${JSON.stringify(hseed.qtext)});
      var itemsMy=XZ.askHistCardItems(cid,${JSON.stringify(hseed.qmy)});
      return { bad:rBad&&rBad.why, txt:rTxt&&rTxt.why, ptrOk:rPtr&&rPtr.ok, ptrDup:rPtr&&rPtr.dup,
        none:rNone&&rNone.why, pickOk:rPick&&rPick.ok, pickAdd:rPick&&rPick.added,
        optOk:rOpt&&rOpt.ok, optAdd:rOpt&&rOpt.added,
        items:items, itemsMy:itemsMy,
        hasA:hasA0 && (g?g.cards.indexOf('自由甲')>=0:false),
        hasB0:hasB0, hasC:hasC0 && (g?g.cards.indexOf('自由丙')>=0:false),
        hasB:g?g.cards.indexOf('自由乙')>=0:false };
    })()`);
    ok('函数口：不存在 why=bad、没答的纯文字题 why=type、空选 why=none',
      hFn.bad === 'bad' && hFn.txt === 'type' && hFn.none === 'none', hFn);
    ok('候选句柄：文字答句/我写的句子都摊平出来（tag 齐全）',
      Array.isArray(hFn.items) && hFn.items.length === 2 &&
      hFn.items[0].t === '历史字卡甲' && hFn.items[0].tag === 'TA 抽的字卡' &&
      hFn.itemsMy.length === 2 && hFn.itemsMy[1].t === '我写的第二句' && hFn.itemsMy[0].tag === '你写的', hFn);
    ok('自由勾选函数口：只存选中两句（自由甲/自由丙，自由乙不进）；老口径 optIdx=1 再补自由乙',
      hFn.pickOk && hFn.pickAdd === 2 && hFn.hasA && !hFn.hasB0 && hFn.hasC &&
      hFn.optOk && hFn.optAdd === 1 && hFn.hasB && hFn.ptrOk && hFn.ptrDup === 3, hFn);

    const hPool = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var p=XZ.pool('main', cid, cid);
      var want=['历史公园','历史商场','历史在家','历史面条','历史米饭','历史粥','TA答甲','TA答乙','改前甲','改前乙',
        '历史字卡甲','历史字卡乙','我写的第一句','我写的第二句',
        '自由甲','自由乙','自由丙',
        '历史红','历史蓝','历史苹果','历史香蕉','历史梨','历史感想甲','历史感想乙','历史问卷答句'];
      return { hit:want.filter(function(x){return p.indexOf(x)>=0;}).length, total:want.length };
    })()`);
    ok('历史存进来的答案全部进公用主字卡池（聊天可用）', hPool.hit === hPool.total, hPool);

    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 2.5, mobile: true });
    await sleep(200);
    const hNarrow = await ev(`(function(){
      var btn=document.querySelector('#askHistList [data-histcard="${hseed.q1}"]');
      if (btn) btn.click();
      var box=document.querySelector('#askHistList .askh-cardpick[data-hcardbox="${hseed.q1}"]');
      var acts=document.querySelector('#askHistList .dvhist-detail .askh-acts');
      if(!acts) return { ok:false };
      var over=acts.scrollWidth>acts.clientWidth+1;
      var boxOver=box?(box.scrollWidth>box.clientWidth+1):false;
      var docOver=document.documentElement.scrollWidth > window.innerWidth + 1;
      return { ok:true, over:over, boxOver:boxOver, docOver:docOver,
        sw:acts.scrollWidth, cw:acts.clientWidth };
    })()`);
    ok('320 宽：历史展开动作条与选句面板都不横溢', hNarrow.ok && !hNarrow.over && !hNarrow.boxOver && !hNarrow.docOver, hNarrow);

    console.log('\n[I] 自定义抽屉下新建「题库答案」也直接进聊天池');
    const drawerJoin = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var old=null;
      XZ.groups().forEach(function(g){ if(!old && g.name==='题库答案') old=g; });
      if (old) XZ.delGroup(old.id);
      var d=XZ.drawerNew('public','只装题库');
      XZ.drawerSet('public', d.id, { groups: [] });
      XZ.drawerActivate('public', d.id);
      var before=XZ.pool('main', cid, cid).length;
      var r=XZ.askBankToCards(cid, ${JSON.stringify(seed.a)});
      var g=XZ.groups().filter(function(x){ return x.name==='题库答案'; })[0];
      var dw=XZ.drawerById('public', d.id);
      var p=XZ.pool('main', cid, cid);
      return { before:before, ok:r&&r.ok, added:r&&r.added,
        inDrawer:!!(g && dw && dw.groups.indexOf(g.id)>=0),
        pooled:['火锅','烧烤','沙拉'].every(function(x){ return p.indexOf(x)>=0; }) };
    })()`);
    ok('切到自定义空抽屉时，新保存自动建组并挂进该抽屉、答案仍进主字卡池',
      drawerJoin.before === 0 && drawerJoin.ok && drawerJoin.added === 3 &&
      drawerJoin.inDrawer && drawerJoin.pooled, drawerJoin);

    console.log('\n[J] 控制台');
    ok('零控制台异常', exceptions.length === 0, exceptions.slice(0, 5));

    console.log('\n----------------------------');
    console.log('  ' + pass + ' / ' + (pass + fail));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})().catch(e => { console.error('FATAL', e && e.stack || e); process.exit(1); });

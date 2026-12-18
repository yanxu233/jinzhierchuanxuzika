/* ===========================================================
   _smoke_ask_ai.cjs — 提问接 API：AI 出题 / 补题库 / 随机触发（2026-12-05）
   跑法：node tools/_smoke_ask_ai.cjs（自起随机端口 + 无头 Chrome；不需要外网）

   用户口径：「帮我在提问功能里加入类似星言项目的可以接入 api 随机触发联系人
   提问＋补充题库内容存入题库；可以自己设置世界观和联系人人设」。

   守这些：
     A 静态：ask-ai.js 的口子、ask.js 接块与 taAskBank/pendingInfo、
       view-chuanxun 的随机触发钩子、index/sw/shell-manifest 登记、CSS v377
     B 地址/解析/清洗：base 补 /chat/completions、MiniMax 换路径、
       代码块里的 JSON 也认、5 个选项收到 4、坏题与重题丢掉
     C 出题入库：请求体带世界观＋这一位人设＋模型；题进「AI 出题」分组、
       perms 只给这一位、from=ai；第二次同题不进库
     D 当场问一道：taAskBank 落一张等待卡；已有待答时不再叠第二张
     E 随机触发的闸：群聊 / 权限关 / 有待答 / 10 分钟间隔 / 一天上限 /
       webdriver 都不问；关掉闸后真中一次（概率 100）
     F 面板：字段齐全、预设填地址、改概率落账、人设按联系人各一份、
       「只进题库」真出题、关掉面板不报错
     G 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist 时静态服务指向 dist/（与其它支同口径）：量具既能量源码，也能量构建产物。 */
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-ai-' + Date.now());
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

const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const aiSrc = src('js/ask-ai.js');
const appSrc = src('js/app.js');
const askSrc = src('js/ask.js');
const coreSrc = src('js/core.js');
const cxSrc = src('js/view-chuanxun.js');
const cssSrc = src('css/muse-views.css');
const htmlSrc = src('index.html');
const swSrc = src('sw.js');
const manifest = JSON.parse(src('tools/shell-manifest.json'));

console.log('[A] 静态接线');
ok('ask-ai.js 有配置/生成/入库/触发四个口',
  /function cfg\(\)/.test(aiSrc) && /function promptOf/.test(aiSrc) &&
  /function generate/.test(aiSrc) && /function store/.test(aiSrc) &&
  /function maybeAsk/.test(aiSrc) && /XZ\.AskAI = \{/.test(aiSrc));
ok('世界观全站一份、人设按联系人各一份',
  /personaByCid/.test(aiSrc) && /function personaOf/.test(aiSrc) &&
  /function setPersona/.test(aiSrc) && /v\.worldview/.test(aiSrc));
ok('随机触发守群聊/权限/待答/间隔/日上限/webdriver',
  /XZ\.isGroup/.test(aiSrc) && /permOn\('askBack'/.test(aiSrc) &&
  /pendingInfo/.test(aiSrc) && /gapOk/.test(aiSrc) &&
  /dayCount\(\) >= v\.daily/.test(aiSrc) && /navigator\.webdriver/.test(aiSrc));
ok('接口形制：OpenAI 兼容 / MiniMax 原生',
  /chat\/completions/.test(aiSrc) && /text\/chatcompletion_v2/.test(aiSrc) &&
  /function endpointOf/.test(aiSrc));
ok('题面清洗：几道题型 / 选项 2~4 / 去重',
  /function cleanOne/.test(aiSrc) && /function cleanItems/.test(aiSrc) &&
  /opts\.length > 4/.test(aiSrc));
ok('提示词里带评分题型（sat）', /"sat"/.test(aiSrc) && /评分题/.test(aiSrc));
ok('ask.js：题库块接了 AI 面板，并导出 taAskBank / pendingInfo',
  /XZ\.AskAI\.bankBlockHTML/.test(askSrc) && /XZ\.AskAI\.wireBankBlock/.test(askSrc) &&
  /function taAskBank/.test(askSrc) && /taAskBank: taAskBank/.test(askSrc) &&
  /pendingInfo: taPendingInfo/.test(askSrc));
ok('view-chuanxun：回完一轮接 XZ.AskAI.maybeAsk', /XZ\.AskAI\.maybeAsk/.test(cxSrc));
ok('index / sw / shell-manifest 三处都登记 ask-ai.js',
  /js\/ask-ai\.js\?v=\d+/.test(htmlSrc) && /'\.\/js\/ask-ai\.js'/.test(swSrc) &&
  manifest.scripts.indexOf('js/ask-ai.js') >= 0);
ok('CSS v377 有 .askh-ai 一族（且没盖掉 v376）',
  /v377 · AI 出题/.test(cssSrc) && /\.askh-ai-hd\{/.test(cssSrc) &&
  /\.askh-ai-tx\{/.test(cssSrc) && /v376 · TA 吹泡泡/.test(cssSrc));
ok('发出的题带 from=ai，默认只给出题这一位权限',
  /from: 'ai'/.test(aiSrc) && /perms\[cid\] = true/.test(aiSrc));
ok('正门：抽屉「这一位 → AI 出题」，人设只在 AI 出题面板里（联系人资料不再有）',
  /k: 'askai'/.test(appSrc) && /XZ\.AskAI\.openPanel/.test(appSrc) &&
  !/cdPersona/.test(appSrc) && /id="askAiPersona"/.test(aiSrc) &&
  /function openPanel/.test(aiSrc) && /openPanel: openPanel/.test(aiSrc));
ok('面板全屏、能读模型、长文能全屏写',
  /function openPanel/.test(aiSrc) && /\{ full: true \}/.test(aiSrc) &&
  /function pullModels/.test(aiSrc) && /function modelsUrlOf/.test(aiSrc) &&
  /data-aiexp/.test(aiSrc) && /aiFullTx/.test(aiSrc) &&
  /askh-ai-models/.test(aiSrc));
ok('记忆/习惯/示例：三段新设定有读写口并进提示词',
  /v\.memory/.test(aiSrc) && /function habitOf/.test(aiSrc) && /function setHabit/.test(aiSrc) &&
  /function exampleOf/.test(aiSrc) && /function setExample/.test(aiSrc) &&
  /habitByCid/.test(aiSrc) && /exByCid/.test(aiSrc) &&
  /用户的记忆\/生活习惯】/.test(aiSrc) && /的生活习惯】/.test(aiSrc) &&
  /示例题（用户手写/.test(aiSrc) && /写法提示/.test(aiSrc));
ok('出题先改再存：预览可编辑、存题库才入账；正门可直跳题库',
  /function paintPrev/.test(aiSrc) && /function savePrev/.test(aiSrc) &&
  /data-aibank/.test(aiSrc) && /askhAIPrev/.test(aiSrc) &&
  /function openHistory\(opts\)/.test(askSrc) && /opts && opts\.bank/.test(askSrc));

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
      for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ&&XZ.AskAI&&document.body.dataset.view)')) break; await sleep(200); }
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
    await sleep(400);

    const cid = await ev(`XZ.contacts()[0].id`);
    ok('页面起来了：XZ.AskAI 在', await ev('!!(XZ.AskAI&&XZ.AskAI.generate)'));

    console.log('\n[B] 地址 / 解析 / 清洗');
    const eps = await ev(`(function(){
      var A=XZ.AskAI;
      return {
        ds:A.endpointOf('https://api.deepseek.com/v1'),
        plain:A.endpointOf('https://api.openai.com'),
        zhipu:A.endpointOf('https://open.bigmodel.cn/api/paas/v4'),
        mm:A.endpointOf('https://api.minimaxi.com/v1'),
        gemini:A.endpointOf('https://generativelanguage.googleapis.com/v1beta/openai'),
        router:A.endpointOf('https://openrouter.ai/api/v1'),
        groq:A.endpointOf('https://api.groq.com/openai/v1'),
        bare:A.endpointOf('https://api.anthropic.example'),
        full:A.endpointOf('https://x.example.com/v1/chat/completions'),
        empty:A.endpointOf('')
      };
    })()`);
    ok('base 补 /chat/completions', eps.ds === 'https://api.deepseek.com/v1/chat/completions' &&
      eps.plain === 'https://api.openai.com/v1/chat/completions', eps);
    ok('以 /v4 收尾的也补对（智谱）', eps.zhipu === 'https://open.bigmodel.cn/api/paas/v4/chat/completions', eps);
    ok('MiniMax 换它自己的文本路径；完整地址不再拼；空回空',
      eps.mm === 'https://api.minimaxi.com/v1/text/chatcompletion_v2' &&
      eps.full === 'https://x.example.com/v1/chat/completions' && eps.empty === '', eps);
    ok('带前缀的地址（Gemini/OpenRouter/Groq）都只补 /chat/completions',
      eps.gemini === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' &&
      eps.router === 'https://openrouter.ai/api/v1/chat/completions' &&
      eps.groq === 'https://api.groq.com/openai/v1/chat/completions', eps);
    ok('只有一个域名才补 /v1/chat/completions',
      eps.bare === 'https://api.anthropic.example/v1/chat/completions', eps.bare);

    const parsed = await ev(`(function(){
      var A=XZ.AskAI;
      var t='好的，这是题目：\\n\\u0060\\u0060\\u0060json\\n[{"type":"choice","text":"周末去哪？","opts":["A. 山里","B. 海边","C. 家里","D. 街上","E. 别处"],"max":5},' +
        '{"type":"text","text":"最近睡得好吗？"},' +
        '{"type":"multi","text":"周末去哪？","opts":["x","y"]},' +
        '{"type":"choice","text":"坏题","opts":["只有一个"]}]\\n\\u0060\\u0060\\u0060';
      var list=A.parseList(t);
      var items=A.cleanItems(list);
      var sat=A.cleanOne({type:'score', text:'今晚这顿饭吃得满意吗？', opts:['多余','选项']});
      return { isArr:Array.isArray(list), n:items.length, first:items[0], text:items[1],
        types:items.map(function(x){return x.type}),
        sat:{type:sat&&sat.type, opts:(sat&&sat.opts||[]).length, max:sat&&sat.max} };
    })()`);
    ok('代码块里的 JSON 也认', parsed.isArr === true, parsed);
    ok('5 个选项收到 4 个、去掉「A.」前缀（单选不要 max）',
      parsed.first && parsed.first.opts.length === 4 && parsed.first.opts[0] === '山里' &&
      parsed.first.max === null, parsed.first);
    ok('重题与缺选项的坏题丢掉（3 条留 choice+text 2 条）',
      parsed.n === 2 && parsed.types.join(',') === 'choice,text', parsed);
    ok('文字题不要选项', parsed.text && parsed.text.type === 'text' && parsed.text.opts.length === 0, parsed.text);
    ok('评分题：score/rating 都归 sat、选项丢掉、没有 max',
      parsed.sat && parsed.sat.type === 'sat' && parsed.sat.opts === 0 && parsed.sat.max === null, parsed.sat);

    console.log('\n[C] 出题入库（打桩 fetch，不发真请求）');
    const canned = JSON.stringify([
      { type: 'choice', text: '周末你更想出去走走还是待在家里？', opts: ['出去', '待着', '看天气'], max: 3 },
      { type: 'multi', text: '最近哪几件小事让你觉得踏实？', opts: ['晒到太阳', '把房间收拾干净', '和朋友说上话', '睡够'], max: 2 },
      { type: 'text', text: '如果明天不用早起，你最想做什么？' },
      { type: 'sat', text: '今晚这顿饭吃得满意吗？' }
    ]);
    await ev(`(function(){
      XZ.AskAI.set({ on:true, key:'sk-test', host:'https://api.deepseek.com/v1', model:'deepseek-chat',
        worldview:'近未来沿海小城，冬天很长，人们用字卡交换没说出口的话。', memory:'习惯熬夜到一点；不吃香菜。', pct:100, n:3, daily:6, ctx:true });
      XZ.AskAI.setPersona(${JSON.stringify(cid)}, '住你隔壁，话少但记得住小事，问话直来直去。');
      XZ.AskAI.setHabit(${JSON.stringify(cid)}, '早上六点去海边跑步。');
      XZ.AskAI.setExample(${JSON.stringify(cid)}, '今天画稿改第几遍了？');
      window.__aiCalls = [];
      window.__realFetch = window.fetch;
      window.fetch = function(url, opt){
        window.__aiCalls.push({ url:url, opt:opt, body:JSON.parse((opt&&opt.body)||'{}') });
        if (String(url).indexOf('/models') >= 0) {
          return Promise.resolve({ ok:true, status:200, text:function(){
            return Promise.resolve(JSON.stringify({ data:[{id:'deepseek-chat'},{id:'deepseek-reasoner'}] }));
          } });
        }
        return Promise.resolve({ ok:true, status:200, text:function(){
          return Promise.resolve(JSON.stringify({ choices:[{ message:{ content: ${JSON.stringify(canned)} } }] }));
        } });
      };
      return true;
    })()`);
    const fill1 = await ev(`XZ.AskAI.fill(${JSON.stringify(cid)}, 4)`);
    ok('出题成功：4 道都进题库（含一道评分）',
      fill1 && fill1.ok && fill1.added === 4 && fill1.dup === 0, fill1);
    const bank1 = await ev(`(function(){
      var b=XZ.askBank(${JSON.stringify(cid)});
      var grp=b.groups.filter(function(g){return g.name.indexOf('AI 出题')===0});
      return { n:b.items.length, gid:grp.length&&grp[0].id,
        items:b.items.map(function(x){return {t:x.text,from:x.from,gid:x.gid,
          perm:!!(x.perms&&x.perms[${JSON.stringify(cid)}]), on:x.on}}),
        permsN:b.items.map(function(x){return Object.keys(x.perms||{}).length}) };
    })()`);
    ok('题落在「AI 出题」分组、from=ai、默认只这一位可问、进池',
      bank1.n === 4 && bank1.gid && bank1.items.every(x => x.from === 'ai' && x.gid === bank1.gid && x.perm && x.on) &&
      bank1.permsN.every(n => n === 1), bank1);
    const satStored = await ev(`(function(){
      var it=XZ.askBank(${JSON.stringify(cid)}).items.filter(function(x){return x.type==='sat'})[0];
      return it?{type:it.type,opts:(it.opts||[]).length,text:it.text}:null;
    })()`);
    ok('AI 也能出评分题：入库存成 sat、没有选项',
      satStored && satStored.type === 'sat' && satStored.opts === 0 && /满意/.test(satStored.text || ''), satStored);
    const poolBank = await ev(`XZ.askPool(${JSON.stringify(cid)}).filter(function(x){return x.kind==='bank'}).length`);
    ok('AI 出的题进了可反问的统一题池', poolBank >= 4, poolBank);
    const call1 = await ev('window.__aiCalls[0]');
    const sysMsg = call1 && call1.body.messages && call1.body.messages[0] && call1.body.messages[0].content;
    ok('请求：走 /chat/completions、带 Bearer、模型与温度',
      /\/v1\/chat\/completions$/.test(call1.url) && call1.opt.headers.Authorization === 'Bearer sk-test' &&
      call1.body.model === 'deepseek-chat' && typeof call1.body.temperature === 'number', {
        url: call1 && call1.url, model: call1 && call1.body && call1.body.model });
    ok('提示词带世界观＋人设＋双方生活习惯＋示例题＋已有题面去重',
      /近未来沿海小城/.test(sysMsg) && /话少但记得住小事/.test(sysMsg) &&
      /习惯熬夜到一点/.test(sysMsg) && /六点去海边跑步/.test(sysMsg) &&
      /画稿改第几遍/.test(sysMsg) && /示例题（用户手写/.test(sysMsg) &&
      /不要与下面已有的题重复/.test(sysMsg), String(sysMsg || '').slice(0, 80));
    const fill2 = await ev(`XZ.AskAI.fill(${JSON.stringify(cid)}, 4)`);
    ok('同样的题再出一次：不进库、报重 4 道', fill2 && fill2.ok && fill2.added === 0 && fill2.dup === 4, fill2);

    console.log('\n[D] 当场问一道 / 一次只挂一张');
    const ask1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var before=XZ.chat(cid).msgs.length;
      return XZ.AskAI.askNow(cid, 1).then(function(r){
        var ms=XZ.chat(cid).msgs, m=null;
        for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
        return { ok:r.ok, added:r.added, asked:!!r.asked, grew:ms.length>before,
          by:m&&m.ask.by, wait:m&&m.ask.status, type:m&&m.ask.type, text:m&&m.text,
          pend:!!XZ.Ask.pendingInfo(cid) };
      });
    })()`);
    ok('askNow：模型重复了已有的题也能把现成的一道问出来（落一张等待卡）',
      ask1 && ask1.ok && ask1.asked && ask1.type && ask1.wait === 'waiting' && ask1.pend, ask1);
    const ask2 = await ev(`XZ.AskAI.askNow(${JSON.stringify(cid)}, 1)`);
    ok('已有待答时不再叠第二张（题照样进库，回一句说明）',
      ask2 && ask2.ok && !ask2.asked && /在等你答/.test(ask2.note || ''), ask2);
    ok('待答卡只有一张', (await ev(`XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(m){return m.kind==='ask'&&m.ask&&m.ask.by==='ta'&&m.ask.status==='waiting'}).length`)) === 1);
    await ev(`XZ.Ask.dropPending(${JSON.stringify(cid)}); true`);

    console.log('\n[E] 随机触发的闸');
    /* 无头 Chrome 的 navigator.webdriver 是 true（量具一律不自动触发）。
       先确认它拦得住；后面的闸用第二参 force 绕过这一道——其余闸照旧生效。 */
    await ev(`(function(){ try{ Object.defineProperty(navigator,'webdriver',{get:function(){return true},configurable:true}); }catch(e){} return navigator.webdriver; })()`);
    const gateWd = await ev(`XZ.AskAI.maybeAsk(${JSON.stringify(cid)}) === null`);
    ok('webdriver 里不掷', gateWd === true);

    const gateGroup = await ev(`(function(){
      var g=XZ.contacts().filter(function(c){return c.kind==='group'})[0];
      if(!g) return 'nogroup';
      return XZ.AskAI.maybeAsk(g.id, true) === null;
    })()`);
    ok('群聊不问', gateGroup === true || gateGroup === 'nogroup', gateGroup);

    const gates = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, A=XZ.AskAI;
      var out={};
      XZ.permSet('askBack', false, cid);
      out.perm = A.maybeAsk(cid, true) === null;
      XZ.permSet('askBack', true, cid);
      A.set({ pct:100 });
      A.cfg().atByCid[cid] = Date.now();
      out.gap = A.maybeAsk(cid, true) === null;
      A.cfg().atByCid[cid] = 0;
      A.cfg().day = { k: new Date().getFullYear()+'-'+(new Date().getMonth()+1)+'-'+new Date().getDate(), n: 6 };
      out.daily = A.maybeAsk(cid, true) === null;
      A.cfg().day = { k:'', n:0 };
      A.set({ on:false });
      out.off = A.maybeAsk(cid, true) === null;
      A.set({ on:true });
      return out;
    })()`);
    ok('权限关 / 10 分钟间隔 / 一天上限 / 总开关关 都拦住',
      gates.perm && gates.gap && gates.daily && gates.off, gates);

    const hit = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, A=XZ.AskAI;
      A.set({ pct:100 });
      A.cfg().atByCid[cid]=0; A.cfg().day={k:'',n:0};
      var ms0=XZ.chat(cid).msgs.length;
      return A.maybeAsk(cid, true).then(function(r){
        var ms=XZ.chat(cid).msgs, m=null;
        for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
        return { ok:r&&r.ok, added:r&&r.added, asked:!!(r&&r.asked), day:A.dayCount(),
          at:A.lastAt(cid)>0, grew:ms.length>ms0, by:m&&m.ask.by,
          item:XZ.askBank(cid).items.filter(function(x){return x.from==='ai'}).length };
      });
    })()`);
    ok('闸都放开、概率 100：真中一次——出题进库并问一道',
      hit && hit.ok && hit.asked && hit.by === 'ta' && hit.day === 1 && hit.at && hit.grew, hit);
    await ev(`XZ.Ask.dropPending(${JSON.stringify(cid)}); XZ.AskAI.set({ pct:0, n:3 }); true`);

    console.log('\n[F] 面板（提问记录 → 题型库 → AI 出题）');
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhBankBd')); i++) await sleep(100);
    await ev(`document.querySelector('[data-bankopen]').click(); true`);
    await sleep(200);
    const ui0 = await ev(`(function(){
      var hd=document.querySelector('[data-aiopen]');
      if(!hd) return null;
      hd.click();
      var bd=document.querySelector('#askhAIBd');
      return { open:bd&&!bd.hidden, sum:document.querySelector('#askhAISum').textContent,
        fields:['askAiOn','askAiHost','askAiModel','askAiKey','askAiWorld','askAiPersona',
                'askAiHabit','askAiMemory','askAiEx','askAiAvoid',
                'askAiPct','askAiN','askAiDaily','askAiTemp','askAiCtx',
                'askAiNoTrunc','askAiKeepMax','askAiAllowSeq','askAiQaCtx']
                .filter(function(id){return !!document.getElementById(id)}).length,
        world:document.getElementById('askAiWorld').value,
        persona:document.getElementById('askAiPersona').value,
        picks:document.querySelectorAll('#askhAIPicks [data-aipick]').length };
    })()`);
    ok('AI 出题块在、能展开、十九格字段齐全', ui0 && ui0.open && ui0.fields === 19, ui0);
    ok('世界观全站一份、人设按这一位带出来', /近未来沿海小城/.test(ui0.world) &&
      /话少但记得住小事/.test(ui0.persona), ui0);
    ok('面板报数（概率/今天/几道）', /% · 今天 \d+\/\d+ · \d+ 道/.test(ui0.sum || ''), ui0.sum);
    ok('一排预设（14 家，照言字卡清单）', ui0.picks === 14, ui0.picks);

    const ui1 = await ev(`(function(){
      var p=document.querySelector('#askhAIPicks [data-aipick="kimi"]');
      p.click();
      return { host:document.getElementById('askAiHost').value,
        model:document.getElementById('askAiModel').value,
        savedHost:XZ.AskAI.cfg().host, savedModel:XZ.AskAI.cfg().model };
    })()`);
    ok('点预设填地址与模型并落账',
      /moonshot/.test(ui1.host) && ui1.model === 'kimi-latest' &&
      ui1.savedHost === ui1.host && ui1.savedModel === ui1.model, ui1);

    const ui2 = await ev(`(function(){
      var el=document.getElementById('askAiPct');
      el.value='500';
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return { saved:XZ.AskAI.cfg().pct, shown:el.value };
    })()`);
    ok('越界的概率夹回 100 并写回框里', ui2.saved === 100 && String(ui2.shown) === '100', ui2);

    const ui3 = await ev(`(function(){
      var el=document.getElementById('askAiHost');
      el.value='https://api.deepseek.com/v1';
      el.dispatchEvent(new Event('change',{bubbles:true}));
      var el2=document.getElementById('askAiModel');
      el2.value='deepseek-chat';
      el2.dispatchEvent(new Event('change',{bubbles:true}));
      var n=document.getElementById('askAiN'); n.value='2';
      n.dispatchEvent(new Event('change',{bubbles:true}));
      return { host:XZ.AskAI.cfg().host, model:XZ.AskAI.cfg().model, n:XZ.AskAI.cfg().n };
    })()`);
    ok('改地址/模型/几道都落账', ui3.n === 2 && /deepseek/.test(ui3.host) && ui3.model === 'deepseek-chat', ui3);

    const ui3b = await ev(`(function(){
      var b=document.getElementById('askAiPull');
      if(!b) return null;
      b.click();
      return new Promise(function(res){
        var iv=setInterval(function(){
          var box=document.getElementById('askAiModels');
          var n=box?box.querySelectorAll('button').length:0;
          if(n){ clearInterval(iv); res({ n:n, hidden:box.hidden,
            note:(document.getElementById('askhAINote')||{}).textContent }); }
        },100);
        setTimeout(function(){ clearInterval(iv); res({ n:0, timed:true }); }, 3500);
      });
    })()`);
    ok('「读取模型」拉到清单、排成一排胶囊',
      ui3b && ui3b.n === 2 && !ui3b.hidden && /读到 2 个模型/.test(ui3b.note || ''), ui3b);
    const ui3c = await ev(`(function(){
      var box=document.getElementById('askAiModels');
      var b=box&&box.querySelectorAll('button')[1];
      if(!b) return null;
      b.click();
      return { model:XZ.AskAI.cfg().model, note:(document.getElementById('askhAINote')||{}).textContent };
    })()`);
    ok('点一枚把模型填上并落账',
      ui3c && ui3c.model === 'deepseek-reasoner' && /已填模型/.test(ui3c.note || ''), ui3c);

    const fullOpen = await ev(`(function(){
      var b=document.querySelector('[data-aiexp="world"]');
      if(!b) return null;
      b.click();
      var ov=document.querySelector('.ai-tx-ov');
      var tx=document.getElementById('aiFullTx');
      if(!ov||!tx) return { open:false };
      return { open:true, full:ov.classList.contains('ov-full'),
        sheetFull:!!ov.querySelector('.sheet-full'), before:tx.value };
    })()`);
    if (process.env.XZ_SHOT && fullOpen && fullOpen.open) {
      try {
        await sleep(420);
        const r = await send('Page.captureScreenshot', { format: 'png' });
        const out = path.join(ROOT, '_shots', 'probe', 'ask_ai_world_full.png');
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
        console.log('  · 截图：' + path.relative(ROOT, out));
      } catch (e) {}
    }
    const fullTx = await ev(`(function(){
      var tx=document.getElementById('aiFullTx');
      tx.value='全屏改过的世界观：海边小城，冬天很长。';
      tx.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('aiFullSave').click();
      return { after:document.getElementById('askAiWorld').value,
        cfg:XZ.AskAI.cfg().worldview,
        closed:!document.querySelector('.ai-tx-ov'),
        panelStill:!!document.querySelector('#askhAIBd') };
    })()`);
    ok('世界观「全屏写」：整页层、写完回填并落账，底下 AI 面板还在',
      fullOpen && fullOpen.open && fullOpen.full && fullOpen.sheetFull &&
      /全屏改过的世界观/.test(fullTx.after || '') &&
      /全屏改过的世界观/.test(fullTx.cfg || '') && fullTx.closed && fullTx.panelStill, fullTx);

    const ui4 = await ev(`(function(){
      var el=document.getElementById('askAiPersona');
      el.value='不爱客套，问话直。';
      el.dispatchEvent(new Event('change',{bubbles:true}));
      var c2=XZ.contacts().filter(function(c){return c.kind!=='group'})[1];
      if(!c2) return 'noc2';
      return { now:XZ.AskAI.personaOf(${JSON.stringify(cid)}), other:c2.id, otherPersona:XZ.AskAI.personaOf(c2.id) };
    })()`);
    ok('人设按联系人各一份（改这一位不影响别的）',
      ui4 === 'noc2' || (/不爱客套/.test(ui4.now) && !ui4.otherPersona), ui4);

    /* 出题先改再存（2026-12-07 用户「生成内容可编辑可放入题库」）：
       「出几道」摊开预览 → 改题面 / 取消勾 → 「存入题库」才入账。
       ⚠ 出几道读的是面板输入框（saveCommon 会落账），走输入框改 n，别直改 cfg。 */
    const bankBefore = await ev(`(function(){
      var n=document.getElementById('askAiN'); n.value='4';
      n.dispatchEvent(new Event('change',{bubbles:true}));
      return XZ.askBank(${JSON.stringify(cid)}).items.length;
    })()`);
    const ui5 = await ev(`(function(){
      var b=document.getElementById('askAiGen');
      b.click();
      return new Promise(function(res){
        var t=setTimeout(function(){ res({note:document.getElementById('askhAINote').textContent, timed:true}); }, 4000);
        var iv=setInterval(function(){
          var box=document.getElementById('askhAIPrev');
          if(box && !box.hidden && box.querySelectorAll('.askh-ai-prev-i').length){
            clearTimeout(t); clearInterval(iv);
            var rows=box.querySelectorAll('.askh-ai-prev-i').length;
            /* 改三道的题面（躲开库里的重），去掉一道，看勾选计数。 */
            ['0','2','3'].forEach(function(i){
              var tx=box.querySelector('[data-ptext="'+i+'"]');
              tx.value='改过的题面 '+i+'：今晚想吃什么？';
              tx.dispatchEvent(new Event('input',{bubbles:true}));
            });
            var u1=box.querySelector('[data-puse="1"]');
            u1.checked=false;
            u1.dispatchEvent(new Event('change',{bubbles:true}));
            res({note:document.getElementById('askhAINote').textContent, timed:false,
              rows:rows, nShown:document.getElementById('askhAIPrevN').textContent});
          }
        }, 100);
      });
    })()`);
    ok('「出几道」出题后摊开可改的预览（勾选计数同步）',
      !ui5.timed && ui5.rows === 4 && ui5.nShown === '3', ui5);
    const ui5b = await ev(`(function(){
      var box=document.getElementById('askhAIPrev');
      box.querySelector('[data-ipsave]').click();
      return { note:(document.getElementById('askhAINote')||{}).textContent,
        prevGone:!document.getElementById('askhAIPrev') ||
                 document.getElementById('askhAIPrev').hidden };
    })()`);
    const bankAfter = await ev(`(function(){
      var b=XZ.askBank(${JSON.stringify(cid)});
      return { n:b.items.length,
        edited:b.items.filter(function(x){return /改过的题面/.test(x.text)}).length };
    })()`);
    ok('预览改过的题面照存、取消勾的不入账：进库 3 道',
      bankAfter.n === bankBefore + 3 && bankAfter.edited === 3 && ui5b.prevGone &&
      /存进题库 3 道/.test(ui5b.note || ''), { before:bankBefore, after:bankAfter, ui:ui5b });
    /* 「存入并问一道」：这次四道全是库里已有的（记成重），也把现成的一道问出来。 */
    const ui5c = await ev(`(function(){
      document.getElementById('askAiGen').click();
      return new Promise(function(res){
        var t=setTimeout(function(){res({timed:true})},4000);
        var iv=setInterval(function(){
          var box=document.getElementById('askhAIPrev');
          if(box && !box.hidden && box.querySelector('[data-ipsaveask]')){
            clearTimeout(t); clearInterval(iv);
            box.querySelector('[data-ipsaveask]').click();
            setTimeout(function(){
              res({ note:document.getElementById('askhAINote').textContent,
                pend:!!XZ.Ask.pendingInfo(${JSON.stringify(cid)}) });
            }, 300);
          }
        }, 100);
      });
    })()`);
    ok('预览「存入并问一道」：全记重也把现成的一道问出来',
      ui5c && !ui5c.timed && ui5c.pend && /已问出一道/.test(ui5c.note || ''), ui5c);
    await ev(`XZ.Ask.dropPending(${JSON.stringify(cid)}); true`);

    if (process.env.XZ_SHOT) {
      /* 公告卡（.hello）0.7 秒后才挂上来，截图前再扫一遍，别让它盖住面板。 */
      await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);
      await ev(`(function(){var el=document.getElementById('askhAIBd'); if(el&&el.scrollIntoView) el.scrollIntoView({block:'start'}); return true;})()`);
      await sleep(420);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const out = path.join(ROOT, '_shots', 'probe', 'ask_ai_panel' + (process.env.XZ_VW ? '_' + process.env.XZ_VW : '') + '.png');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
      console.log('  · 截图：' + path.relative(ROOT, out));
    }
    const ui6 = await ev(`(function(){
      XZ.closeSheet();
      return { sheet:!!document.querySelector('.sheet'), exc:false };
    })()`);
    ok('关掉这一页不报错', true, ui6);

    console.log('\n[G] 正门：侧边栏「这一位 → AI 出题」与联系人资料里的人设');
    await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);
    await ev(`XZ.openDrawer('contacts'); true`);
    await sleep(400);
    const row = await ev(`(function(){
      var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){
        var t=x.querySelector('.dw-gt'); return t && t.textContent==='这一位';
      })[0];
      var it=g&&g.querySelector('[data-k="askai"]');
      return it?{text:(it.querySelector('.dl')||{}).textContent}:null;
    })()`);
    ok('「这一位」里有「AI 出题」一行（副标提到世界观与人设）',
      row && /提问的题库与AI出题扩充题库/.test(row.text || '') && /世界观/.test(row.text || '') && /人设/.test(row.text || ''), row);
    if (process.env.XZ_SHOT) {
      try {
        const it = await ev(`(function(){var e=document.querySelector('[data-k="askai"]'); if(e&&e.scrollIntoView) e.scrollIntoView({block:'center'}); return true;})()`);
        await sleep(420);
        const r = await send('Page.captureScreenshot', { format: 'png' });
        const out = path.join(ROOT, '_shots', 'probe', 'ask_ai_drawer.png');
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
        console.log('  · 截图：' + path.relative(ROOT, out));
      } catch (e) {}
    }
    await ev(`document.querySelector('[data-k="askai"]').click(); true`);
    await sleep(450);
    const panel = await ev(`(function(){
      var bd=document.querySelector('#askhAIBd');
      var sh=document.querySelector('.ov .sheet');
      return { open:!!(bd&&!bd.hidden), drawer:!!document.querySelector('.drawer-ov'),
        full:!!(sh&&sh.classList.contains('sheet-full')),
        world:!!document.getElementById('askAiWorld'), persona:!!document.getElementById('askAiPersona'),
        host:!!document.getElementById('askAiHost'), key:!!document.getElementById('askAiKey') };
    })()`);
    ok('点开即摊开同一套字段（世界观/人设/地址/Key 都在）',
      panel.open && !panel.drawer && panel.world && panel.persona && panel.host && panel.key, panel);
    ok('正门面板是全屏（.sheet-full）', panel.full === true, panel);
    /* 「打开题库」（2026-12-07 用户「没有直接点击进入提问功能的题库的功能」）：
       点了直接开提问记录，且题库块自动摊开。 */
    const goB = await ev(`(function(){
      var b=document.querySelector('[data-aibank]');
      if(!b) return { has:false };
      b.click();
      return new Promise(function(res){
        var t=setTimeout(function(){res({has:true,timed:true})},4000);
        var iv=setInterval(function(){
          var bd=document.getElementById('askhBankBd');
          if(bd && !bd.hidden){
            clearTimeout(t); clearInterval(iv);
            res({has:true,timed:false, hist:!!document.getElementById('askhBank')});
          }
        },100);
      });
    })()`);
    ok('正门「打开题库」：直接开提问记录且题库块自动摊开',
      goB && goB.has && !goB.timed && goB.hist, goB);
    await ev(`XZ.closeSheet(); true`);
    await sleep(250);

    const pe0 = await ev(`(function(){
      XZ.openContactEditor(${JSON.stringify(cid)});
      var el=document.getElementById('cdPersona');
      return { has:!!el, name:!!document.getElementById('cdName'), me:!!document.getElementById('cdMeName') };
    })()`);
    ok('联系人资料里没有人设框（人设只在 AI 出题面板里）',
      !pe0.has && pe0.name && pe0.me, pe0);
    await ev(`XZ.closeSheet(); true`);
    await sleep(200);
    const pe1 = await ev(`(function(){
      XZ.AskAI.openPanel();
      var el=document.querySelector('#askAiPersona');
      var had = el ? el.value : '';
      if (el) {
        el.value='新的人设：说话慢，爱问具体的小事。';
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }
      return { had:had, saved:XZ.AskAI.personaOf(${JSON.stringify(cid)}) };
    })()`);
    ok('AI 出题面板里有人设框、带出已存的那份，改完落进 data.askAI.personaByCid',
      /不爱客套|住你隔壁/.test(pe1.had || '') && /新的人设/.test(pe1.saved || ''), pe1);
    await ev(`XZ.closeSheet(); true`);
    await sleep(200);
    const pe2 = await ev(`(function(){
      XZ.AskAI.openPanel();
      var el=document.querySelector('#askAiPersona');
      return el ? el.value : '';
    })()`);
    ok('重开 AI 出题面板人设还在', /新的人设/.test(pe2 || ''), pe2);
    await ev(`XZ.closeSheet(); true`);

    console.log('\n[H] 第二轮：四项开关 / 配平解析 / 取消重试 / 维护 / 折叠');
    const sw = await ev(`(function(){
      var A=XZ.AskAI;
      var long='这'+new Array(130).join('题');
      var cut=A.cleanOne({type:'text',text:long});
      var full=A.cleanOne({type:'text',text:long},{noTrunc:true});
      var keep=A.cleanOne({type:'multi',text:'今晚吃什么好？',opts:['面','饭','汤'],max:3},{noTrunc:true,keepMax:true,allowSeq:true});
      var noKeep=A.cleanOne({type:'multi',text:'今晚吃什么好？',opts:['面','饭','汤'],max:3},{noTrunc:true,keepMax:false,allowSeq:true});
      var seq=A.cleanOne({type:'seq',text:'把今天的事排个序？',opts:['早饭','工作','散步']},{noTrunc:true,keepMax:true,allowSeq:true});
      var noSeq=A.cleanOne({type:'seq',text:'把今天的事排个序？',opts:['早饭','工作','散步']},{noTrunc:true,keepMax:true,allowSeq:false});
      var topic=A.cleanOne({type:'text',text:'今晚想吃什么？',topic:'晚饭'},{noTrunc:true});
      return {cut:cut&&cut.text.length, full:full&&full.text.length, keep:keep&&keep.max, noKeep:noKeep&&noKeep.max,
        seq:seq&&seq.type, noSeq:noSeq&&noSeq.type, topic:topic&&topic.topic};
    })()`);
    ok('① 题面不截断：开着原样 130 字、关掉截到 100', sw && sw.full === 130 && sw.cut === 100, sw);
    ok('② 多选上限：开着留 3、关掉写死 2', sw && sw.keep === 3 && sw.noKeep === 2, sw);
    ok('③ 排序题：开着出 seq、关掉收成 choice', sw && sw.seq === 'seq' && sw.noSeq === 'choice', sw);
    ok('⑦ topic 进条目（近重与话题去重用）', sw && sw.topic === '晚饭', sw);

    const bp = await ev(`(function(){
      var t='以下是题目[1]：\\n[{"type":"text","text":"你今天开心吗？"}]\\n希望[有帮助]';
      var l=XZ.AskAI.parseList(t);
      return { n:l&&l.length, text:l&&l[0]&&l[0].text };
    })()`);
    ok('⑥ 前后带方括号说明也能认出 JSON（配平扫描）', bp && bp.n === 1 && /开心/.test(bp.text || ''), bp);

    const nd = await ev(`(function(){
      var A=XZ.AskAI;
      var l=A.cleanItems([
        {type:'text',text:'你今晚打算几点睡呀？'},
        {type:'text',text:'你今晚打算几点睡呀'},
        {type:'text',text:'周末要不要一起去海边走走？'}
      ], A.cleanOpt(), []);
      return { n:l.length, texts:l.map(function(x){return x.text}) };
    })()`);
    ok('⑦ 同一批里近重的只留一道（换语气词也算重）',
      nd && nd.n === 2 && /海边/.test(nd.texts.join('|')), nd);

    const ctx = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, A=XZ.AskAI;
      A.set({noTrunc:true,keepMax:true,allowSeq:true,qaCtx:true});
      A.setAvoid(cid,'别问工作上的事');
      XZ.askBankAdd(cid,{type:'text',text:'你上次说的那家店还开着吗？',tag:'吃饭'});
      XZ.push('ta','最近还在熬夜吗？',{kind:'ask',ask:{type:'text',by:'ta',status:'answered',myText:'还好，十二点就睡了'}},cid);
      var p=A.promptOf(cid,2), sys=p[0].content;
      A.set({qaCtx:false});
      var sys2=A.promptOf(cid,2)[0].content;
      A.set({qaCtx:true});
      return { avoid:/别问工作上的事/.test(sys),
        topic:/已经问过的话题/.test(sys)&&/吃饭/.test(sys),
        qa:/最近还在熬夜吗/.test(sys)&&/十二点就睡了/.test(sys),
        qaOff:!/十二点就睡了/.test(sys2), seqIn:/"seq"/.test(sys), satIn:/"sat"/.test(sys) };
    })()`);
    ok('④ 问答记忆：提示词带题面与你的答案；关掉就不带', ctx && ctx.qa && ctx.qaOff, ctx);
    ok('⑧ 避雷清单进提示词', ctx && ctx.avoid, ctx);
    ok('⑦ 已问过的话题进提示词', ctx && ctx.topic, ctx);
    ok('③ 排序题开着时提示词带 seq，评分 sat 照旧', ctx && ctx.seqIn && ctx.satIn, ctx);

    const rt = await ev(`(function(){
      var calls=0, bodies=[];
      window.fetch=function(url,opt){
        calls++; try{ bodies.push(JSON.parse(opt.body)); }catch(e){}
        if(calls===1) return Promise.resolve({ok:false,status:500,text:function(){return Promise.resolve('{"error":{"message":"boom"}}');}});
        return Promise.resolve({ok:true,status:200,text:function(){
          return Promise.resolve(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'[{"type":"text","text":"重试之后出的题，窗外的雪停了吗？","topic":"天气"}]'}}]}));
        }});
      };
      return XZ.AskAI.generate(${JSON.stringify(cid)},1).then(function(items){
        return {calls:calls,n:items.length,text:items[0]&&items[0].text,maxTokens:bodies[0]&&bodies[0].max_tokens};
      }, function(e){ return {calls:calls,err:String(e&&e.message)}; });
    })()`);
    ok('⑫ 500 退避重试一次后成功；max_tokens 随 n 缩放',
      rt && rt.calls === 2 && rt.n === 1 && /雪停/.test(rt.text || '') && rt.maxTokens >= 900, rt);

    const top = await ev(`(function(){
      var calls=0, prompts=[];
      window.fetch=function(url,opt){
        calls++; var b=JSON.parse(opt.body); prompts.push(b.messages[1].content);
        var items=calls===1
          ? [{type:'text',text:'第一发只给了一道：楼下的猫还在吗？',topic:'猫'}]
          : [{type:'text',text:'补足的第二道：周末想怎么过？',topic:'周末'},
             {type:'text',text:'补足的第三道：冰箱里还剩什么？',topic:'冰箱'}];
        return Promise.resolve({ok:true,status:200,text:function(){
          return Promise.resolve(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(items)}}]}));
        }});
      };
      return XZ.AskAI.generate(${JSON.stringify(cid)},3).then(function(items){
        return {calls:calls,n:items.length,second:prompts[1]||'',texts:items.map(function(x){return x.text})};
      }, function(e){ return {calls:calls,err:String(e&&e.message)}; });
    })()`);
    ok('⑨ 少给题时自动补足一次（两发凑够 3 道，第二发带上已出的）',
      top && top.calls === 2 && top.n === 3 && /已经出了/.test(top.second || ''), top);

    const ccl = await ev(`(function(){
      window.fetch=function(){
        return new Promise(function(res){
          setTimeout(function(){
            res({ok:true,status:200,text:function(){
              return Promise.resolve(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'[{"type":"text","text":"取消测试题，今晚想喝什么？"}]'}}]}));
            }});
          }, 500);
        });
      };
      var A=XZ.AskAI;
      var p=A.generate(${JSON.stringify(cid)},1);
      A.cancel();
      return p.then(function(items){ return {ok:true,n:items.length}; },
        function(e){ return {ok:false,msg:String(e&&e.message)}; });
    })()`);
    ok('⑪ 出题可取消：cancel 之后这一发直接收口', ccl && ccl.ok === false && /取消/.test(ccl.msg || ''), ccl);

    const tr = await ev(`(function(){
      window.fetch=function(){
        return Promise.resolve({ok:true,status:200,text:function(){
          return Promise.resolve(JSON.stringify({choices:[{finish_reason:'length',message:{content:'好的，这是题目：\\n[{"type":"text","text":"今晚吃什么'}}]}));
        }});
      };
      return XZ.AskAI.generate(${JSON.stringify(cid)},1).then(function(items){ return {n:items.length}; },
        function(e){ return {msg:String(e&&e.message)}; });
    })()`);
    ok('⑫ 被 finish_reason=length 截断时如实报，不说「不是 JSON」', tr && /截断/.test(tr.msg || ''), tr);

    const rw = await ev(`(function(){
      window.fetch=function(){
        return Promise.resolve({ok:true,status:200,text:function(){
          return Promise.resolve(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'[{"type":"choice","text":"周末去山里还是海边？","opts":["山里","海边"],"topic":"周末"}]'}}]}));
        }});
      };
      return XZ.AskAI.rewrite(${JSON.stringify(cid)},{type:'text',text:'周末去哪？',opts:[]}).then(function(one){
        return {type:one&&one.type,text:one&&one.text,opts:(one&&one.opts||[]).length};
      }, function(e){ return {err:String(e&&e.message)}; });
    })()`);
    ok('⑨ 单题重写：同一道换成选择/新说法', rw && rw.type === 'choice' && /山里/.test(rw.text || ''), rw);

    await ev(`XZ.AskAI.openPanel(); true`);
    for (let i = 0; i < 30 && !(await has('#askhAIBd')); i++) await sleep(100);
    const uiH = await ev(`(function(){
      /* 2026-12-08：三段从折叠头改顶部 tag，判据跟着换 */
      var secs=document.querySelectorAll('[data-aitab]');
      var hd=document.querySelector('[data-aitab="cfg"]');
      hd.click();
      var bd=document.getElementById('askhAIPaneCfg');
      var temp=document.getElementById('askAiTemp');
      temp.value='1.2'; temp.dispatchEvent(new Event('change',{bubbles:true}));
      var sw=document.getElementById('askAiAllowSeq'); sw.checked=false;
      sw.dispatchEvent(new Event('change',{bubbles:true}));
      return {secs:secs.length, open:bd&&!bd.hidden, aria:hd.getAttribute('aria-selected'),
        temp:XZ.AskAI.cfg().temp, seq:XZ.AskAI.cfg().allowSeq,
        /* 正门（standalone）不再画题库里那行折头，总摘要不存在；
           同一句报数在「怎么问」那行（含「上次」），改读它。 */
        sum:document.getElementById('askhAISecPace').textContent,
        cfgSum:document.getElementById('askhAISecCfg').textContent,
        maint:document.getElementById('askhAIMaintN').textContent};
    })()`);
    ok('⑤ 温度格真落账（1.2）', uiH && uiH.temp === 1.2, uiH);
    ok('⑯ 面板折成四层、设定能摊开、摘要跟着字数走',
      uiH && uiH.secs === 4 && uiH.open && uiH.aria === 'true' && /世界观 \d+ 字/.test(uiH.cfgSum || ''), uiH);
    ok('⑰ 总摘要带「上次」；维护行报 AI 题数',
      uiH && /上次/.test(uiH.sum || '') && /共 \d+ 道/.test(uiH.maint || ''), uiH);
    ok('③ 拨开关落账（关掉排序题）', uiH && uiH.seq === false, uiH);

    const grp = await ev(`(function(){
      var gs=XZ.askBank(${JSON.stringify(cid)}).groups.filter(function(g){return g.name.indexOf('AI 出题')===0});
      var tagged=XZ.askBank(${JSON.stringify(cid)}).items.filter(function(x){return x.tag})[0];
      return { names:gs.map(function(g){return g.name}), tag:tagged&&tagged.tag,
        aiN:XZ.AskAI.aiItems(${JSON.stringify(cid)}).length };
    })()`);
    ok('⑮ AI 分组按天命名，题目带 tag', grp && grp.names.length === 1 &&
      /^AI 出题 \d+-\d+$/.test(grp.names[0]) && grp.tag === '吃饭', grp);

    await ev(`XZ.closeSheet(); XZ.Ask.history({bank:true}); true`);
    for (let i = 0; i < 40 && !(await has('#askhBankList')); i++) await sleep(100);
    /* {bank:true} 进来题库块已经摊开；只在收起时才点（再点会把摊开的收掉）。 */
    await ev(`(function(){var bd=document.getElementById('askhBankBd'); if(!bd) return false;
      if(bd.hidden){var h=document.querySelector('[data-bankopen]'); if(h) h.click();} return true;})()`);
    await sleep(250);
    const badge = await ev(`document.querySelectorAll('.askh-bank-aitag').length`);
    ok('⑩ 题库列表给 AI 出的题一枚徽标', badge >= 1, badge);
    await ev(`XZ.closeSheet(); true`);

    const sp = await ev(`(function(){
      var out=XZ.Ask.spreadPick([{type:'choice',tag:'a'},{type:'choice',tag:'b'},
        {type:'text',tag:'a'},{type:'sat',tag:'c'}],3);
      return {n:out.length,tags:out.map(function(x){return x.tag}),types:out.map(function(x){return x.type})};
    })()`);
    ok('⑩ 组卷按 tag/题型摊开（三个话题不撞）',
      sp && sp.n === 3 && new Set(sp.tags).size === 3 && sp.types.indexOf('sat') >= 0, sp);

    const off = await ev(`(function(){
      var A=XZ.AskAI, cid=${JSON.stringify(cid)};
      var n0=A.aiItems(cid).length, done=A.purgeAI(cid,false);
      var allOff=XZ.askBank(cid).items.filter(function(x){return x.from==='ai'})
        .every(function(x){return x.on===false});
      return {n0:n0,done:done,allOff:allOff};
    })()`);
    ok('⑮ 停用 AI 出的题：全部退出题池', off && off.n0 > 0 && off.done === off.n0 && off.allOff, off);

    const del = await ev(`(function(){
      var A=XZ.AskAI, cid=${JSON.stringify(cid)};
      var n=A.aiItems(cid).length, done=A.purgeAI(cid,true);
      return {n:n,done:done,left:A.aiItems(cid).length};
    })()`);
    ok('⑮ 删掉 AI 出的题：真清干净', del && del.n > 0 && del.done === del.n && del.left === 0, del);

    await ev(`try{ window.fetch = window.__realFetch; }catch(e){} true`);

    console.log('\n[H] 备份里的 AI Key 省略');
    ok('静态：两份导出都走 XZ.exportPayload', /XZ\.exportPayload = function/.test(coreSrc) &&
      /var payload = XZ\.exportPayload\(\)/.test(coreSrc) &&
      /var payload = XZ\.exportPayload\(\)/.test(appSrc),
      { core: /XZ\.exportPayload/.test(coreSrc), app: /XZ\.exportPayload/.test(appSrc) });
    ok('静态：导入认 keyOmitted 并保留本机 Key', /raw\.askAI\.keyOmitted === true/.test(appSrc) &&
      /keepAiKey/.test(appSrc) && /delete raw\.askAI\.keyOmitted/.test(appSrc));
    const keyExp = await ev(`(function(){
      XZ.data.askAI = XZ.data.askAI || {};
      XZ.data.askAI.key = 'sk-live-123';
      var p = XZ.exportPayload();
      var mem = XZ.data.askAI.key;
      XZ.data.askAI.key = '';
      var p2 = XZ.exportPayload();
      XZ.data.askAI.key = 'sk-live-123';
      return {key:p.askAI.key, omitted:p.askAI.keyOmitted===true, mem:mem,
        noMarker:!(p2.askAI && p2.askAI.keyOmitted)};
    })()`);
    ok('导出副本省略 Key、带「已省略」标记，内存里那把不动',
      keyExp && keyExp.key === '' && keyExp.omitted && keyExp.mem === 'sk-live-123' && keyExp.noMarker, keyExp);
    const keyFull = await ev(`XZ.backupBundle().then(function(p){
      var o=JSON.parse(p.text);
      return {key:o.askAI&&o.askAI.key, omitted:o.askAI&&o.askAI.keyOmitted===true};
    })`);
    ok('完整备份的文字账里也没有 Key', keyFull && keyFull.key === '' && keyFull.omitted, keyFull);

    /* MiniMax 那把 Key 同一性质（2026-12-08 补）：备份里也省略，导入时保留本机那把。 */
    ok('静态：MiniMax Key 也走同一套省略/保留', /raw\.minimax\.keyOmitted === true/.test(appSrc) &&
      /keepMmKey/.test(appSrc) && /payload\.minimax\.keyOmitted = true/.test(coreSrc));
    const mmExp = await ev(`(function(){
      XZ.data.minimax = XZ.data.minimax || {};
      XZ.data.minimax.key = 'mm-live-456';
      var p = XZ.exportPayload();
      var mem = XZ.data.minimax.key;
      XZ.data.minimax.key = '';
      var p2 = XZ.exportPayload();
      XZ.data.minimax.key = 'mm-live-456';
      return {key:p.minimax.key, omitted:p.minimax.keyOmitted===true, mem:mem,
        noMarker:!(p2.minimax && p2.minimax.keyOmitted)};
    })()`);
    ok('MiniMax Key：导出副本省略、带标记，内存那把不动',
      mmExp && mmExp.key === '' && mmExp.omitted && mmExp.mem === 'mm-live-456' && mmExp.noMarker, mmExp);
    const mmFull = await ev(`XZ.backupBundle().then(function(p){
      var o=JSON.parse(p.text);
      return {key:o.minimax&&o.minimax.key, omitted:o.minimax&&o.minimax.keyOmitted===true};
    })`);
    ok('完整备份里也没有 MiniMax Key', mmFull && mmFull.key === '' && mmFull.omitted, mmFull);

    ok('全程零控制台异常：' + exceptions.slice(0, 2).join(' | '), exceptions.length === 0);

    console.log('\n结果：' + pass + '/' + (pass + fail) + (fail ? '  FAIL ' + fail : ' 全部通过'));
    ws.close(); chrome.kill(); server.close();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.log('量具崩了：' + (e && e.message));
    try { ws.close(); } catch (x) {}
    try { chrome.kill(); } catch (x) {}
    try { server.close(); } catch (x) {}
    process.exit(2);
  }
})();

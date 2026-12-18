/* ===========================================================
   _smoke_ask_ai_survey.cjs — AI 问卷：按聊天范围出卷 / 存题库 / 随机触发（2026-12-09）
   跑法：node tools/_smoke_ask_ai_survey.cjs（自起随机端口 + 无头 Chrome；不需要外网）
   XZ_SERVE=dist 时量构建产物（与其它支同口径）。

   用户口径：「ai提问功能，还需要可以根据聊天内容生成问卷存入题库 /
   随机概率触发根据某范围生成问卷并存入题库 / 或用户自选范围，自定义生成问卷并存入题库」。

   守这些：
     A 静态：rangeChat / promptOfSurvey / generateSurvey / maybeGenSurvey / sendSurvey、
       cfg 六格、固定「AI 问卷」分组、view-chuanxun 接线、问卷面板入口、四页签、CSS v423
     B 取材范围：「今天」只取今天、「全部聊天」把旧消息也带上
     C 生成：请求体只带范围内聊天、要求「同一份问卷/递进」、题数按区间取
     D 入库：题目进「AI 问卷」分组、from=ai、只给这一位权限、tag 带话题
     E 随机触发：概率 100 真生成且不落聊天；发出概率 100 落一张 TA 的问卷卡；
       有待答卡时不再生成；群聊/权限/间隔/日上限/总开关/webdriver 都拦住
     F 面板：四页签、切到「问卷」、改范围落账、生成出可编辑预览、
       「存入题库」不动聊天、「存入并让 TA 问我」落卷卡
     G 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-ai-svy-' + Date.now());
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
const svySrc = src('js/survey.js');
const cxSrc = src('js/view-chuanxun.js');
const cssSrc = src('css/muse-views.css');

console.log('[A] 静态接线');
ok('ask-ai：取材/提示词/生成/入库/触发/发送六个口都在',
  /function rangeChat\(/.test(aiSrc) && /function promptOfSurvey\(/.test(aiSrc) &&
  /function generateSurvey\(/.test(aiSrc) && /function store\(cid, items, kind\)/.test(aiSrc) &&
  /function sendSurvey\(/.test(aiSrc) && /function maybeGenSurvey\(/.test(aiSrc));
ok('cfg 收下取材范围/题数区间/生成概率/一天上限/发出概率五格',
  /v\.svyRange/.test(aiSrc) && /v\.svyNMin/.test(aiSrc) && /v\.svyNMax/.test(aiSrc) &&
  /v\.svyPct/.test(aiSrc) && /v\.svyDaily/.test(aiSrc) && /v\.svySendPct/.test(aiSrc) &&
  /\(30\|100\|day\|3d\|7d\|all\)/.test(aiSrc));
ok('问卷组卷一格：固定「AI 问卷」分组、from=ai、tag 带话题',
  /kind === 'svy'\) return 'AI 问卷'/.test(aiSrc) && /from: 'ai'/.test(aiSrc) && /tag: it\.topic/.test(aiSrc));
ok('随机触发守群聊/权限/待答/间隔/日上限/webdriver',
  /permOn\('askBack'/.test(aiSrc) && /svyGapOk/.test(aiSrc) &&
  /svyDayCount\(\) >= v\.svyDaily/.test(aiSrc) && /navigator\.webdriver/.test(aiSrc));
ok('view-chuanxun：单题没掷中时再掷问卷',
  /maybeGenSurvey/.test(cxSrc) && /!aiFired/.test(cxSrc));
ok('问卷面板有「AI 生成」入口，接去 openPanel(\'svy\')',
  /data-act="svy-ai"/.test(svySrc) && /openPanel\('svy'\)/.test(svySrc));
ok('AI 面板四个页签，openPanel 支持带页签',
  /aiTab\('svy', '问卷'\)/.test(aiSrc) && /function openPanel\(tab\)/.test(aiSrc));
ok('CSS v423：取材下拉与题数区间排版',
  /v423 · AI 出题多一格/.test(cssSrc) && /#askAiSvyRange\{/.test(cssSrc) &&
  /\.askh-ai-svy-n\{/.test(cssSrc));
ok('预览分叉：问卷模式换「存入并让 TA 问我」',
  /prevMode === 'svy'/.test(aiSrc) && /data-ipsavesend/.test(aiSrc));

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
    ok('页面起来了：XZ.AskAI 在', await ev('!!(XZ.AskAI && XZ.AskAI.generateSurvey)'));

    console.log('\n[B] 取材范围');
    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ms = XZ.chat(cid).msgs;
      ms.length = 0;
      var day = 86400000, now = Date.now();
      function put(from, text, t){ ms.push({ id:XZ.uid('m'), from:from, text:text, t:t }); }
      put('ta', '五天前的旧消息：那阵子在改一份旧稿。', now - 5*day);
      put('me', '五天前我也在加班。', now - 5*day + 60000);
      put('me', '今天刚开完周会，头有点疼。', now - 60000);
      put('ta', '今天要不要早点睡？', now - 30000);
      put('me', '今晚想煮点面吃。', now - 10000);
      XZ.touch();
      return ms.length;
    })()`);
    const rgDay = await ev(`XZ.AskAI.rangeChat(${JSON.stringify(cid)}, 'day')`);
    const dayTxt = rgDay && rgDay.lines.join('|');
    ok('「今天」只取今天的消息，旧消息不进',
      rgDay && rgDay.key === 'day' && /周会/.test(dayTxt) && /煮点面/.test(dayTxt) &&
      !/旧稿/.test(dayTxt) && !/五天前我也在加班/.test(dayTxt), rgDay);
    const rgAll = await ev(`XZ.AskAI.rangeChat(${JSON.stringify(cid)}, 'all')`);
    const allTxt = rgAll && rgAll.lines.join('|');
    ok('「全部聊天」把旧消息也带上', rgAll && rgAll.key === 'all' &&
      /旧稿/.test(allTxt) && /周会/.test(allTxt), rgAll);

    console.log('\n[C] 生成一份问卷（打桩 fetch）');
    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.AskAI.set({ on:true, key:'sk-test', host:'https://api.deepseek.com/v1', model:'deepseek-chat',
        worldview:'近未来沿海小城，冬天很长。', memory:'习惯熬夜到一点；不吃香菜。',
        svyRange:'day', svyNMin:2, svyNMax:2, svyPct:100, svyDaily:3, svySendPct:0 });
      XZ.AskAI.setPersona(cid, '住你隔壁，话少但记得住小事。');
      XZ.AskAI.setHabit(cid, '早上六点去海边跑步。');
      XZ.AskAI.cfg().svyAtByCid = {};
      XZ.AskAI.cfg().svyDay = { k:'', n:0 };
      window.__svyCalls = [];
      window.__svyRound = 0;
      window.__realFetch = window.fetch;
      var SETS = [
        [{ type:'choice', text:'今天开完周会，头还疼吗？', opts:['还疼','好点了','睡一觉再说'], max:3, topic:'周会' },
         { type:'text', text:'今晚那碗面打算煮什么浇头？', topic:'晚饭' }],
        [{ type:'choice', text:'海边跑步的时候，风大不大？', opts:['很大','还行','没注意'], max:3, topic:'跑步' },
         { type:'multi', text:'这周哪几天又加班到很晚？', opts:['周一','周三','周五','都没'], max:2, topic:'加班' }],
        [{ type:'sat', text:'给这个周末的休息质量打个分？', topic:'周末' },
         { type:'text', text:'如果明天能空出半天，你最想做什么？', topic:'休息' }],
        [{ type:'choice', text:'最近有没有哪顿饭吃得很舒服？', opts:['有','想不起来','都不错'], max:3, topic:'吃饭' },
         { type:'text', text:'下次想试着自己做点什么菜？', topic:'做饭' }],
        [{ type:'multi', text:'睡前这段时间，你一般在做什么？', opts:['刷手机','看书','发呆','听歌'], max:3, topic:'睡觉' },
         { type:'text', text:'要不要把睡觉时间往前挪半小时？为什么？', topic:'作息' }],
        [{ type:'choice', text:'早上出门前，你会先看一眼天气吗？', opts:['每天看','偶尔看','不看'], max:3, topic:'出门' },
         { type:'text', text:'下雨天你更愿意走路还是坐车？', topic:'通勤' }],
        [{ type:'sat', text:'给最近这一周的心情打个分？', topic:'心情' },
         { type:'text', text:'有没有哪件小事让你突然高兴了一下？', topic:'心情' }],
        [{ type:'multi', text:'周末在家时，你最常待在哪个角落？', opts:['沙发','书桌','床上','阳台'], max:2, topic:'周末' },
         { type:'text', text:'想不想把那个角落收拾得更舒服一点？', topic:'收拾' }],
        [{ type:'choice', text:'手机里最近拍的一张照片是什么？', opts:['吃的','风景','人','截图'], max:3, topic:'照片' },
         { type:'text', text:'当时为什么想拍下来？', topic:'照片' }],
        [{ type:'multi', text:'这几天有没有好好喝水？', opts:['有','常常忘','想起来才喝'], max:2, topic:'喝水' },
         { type:'sat', text:'给这两天的睡眠打个分？', topic:'睡觉' }],
        [{ type:'choice', text:'通勤路上你一般在听什么？', opts:['歌','播客','什么都不听'], max:3, topic:'通勤' },
         { type:'text', text:'有没有一首最近反复听的歌？', topic:'音乐' }],
        [{ type:'text', text:'如果给自己放一天假，你会怎么过？', topic:'休息' },
         { type:'choice', text:'放假时你更想独处还是见朋友？', opts:['独处','见朋友','看心情'], max:3, topic:'休息' }]
      ];
      window.fetch = function(url, opt){
        var body = {};
        try { body = JSON.parse((opt&&opt.body)||'{}'); } catch(e){}
        window.__svyCalls.push({ url:String(url), body:body });
        if (String(url).indexOf('/models') >= 0) {
          return Promise.resolve({ ok:true, status:200, text:function(){
            return Promise.resolve(JSON.stringify({ data:[{id:'deepseek-chat'}] }));
          } });
        }
        var items = SETS[(window.__svyRound++) % SETS.length];
        return Promise.resolve({ ok:true, status:200, text:function(){
          return Promise.resolve(JSON.stringify({ choices:[{ message:{ content: JSON.stringify(items) } }] }));
        } });
      };
      return true;
    })()`);
    const gen = await ev(`XZ.AskAI.generateSurvey(${JSON.stringify(cid)}, { range:'day', hint:'这周加班的事' })`);
    ok('按「今天」生成一份 2 道题的问卷', gen && gen.n === 2 && gen.items.length === 2 && gen.range === 'day', gen);
    const call1 = await ev('window.__svyCalls[0]');
    const sys1 = call1 && call1.body.messages && call1.body.messages[0] && call1.body.messages[0].content;
    const user1 = call1 && call1.body.messages && call1.body.messages[1] && call1.body.messages[1].content;
    ok('提示词要求「同一份问卷 / 递进」，不是各问一件事',
      /同一份问卷/.test(sys1 || '') && /递进/.test(sys1 || '') && /先问发生了什么/.test(sys1 || ''),
      String(sys1 || '').slice(0, 120));
    ok('用户段只带「今天」的聊天，旧消息不在里面',
      /今天/.test(user1 || '') && /周会/.test(user1 || '') && /煮点面/.test(user1 || '') &&
      !/旧稿/.test(user1 || '') && /这次想问什么/.test(user1 || '') && /这周加班的事/.test(user1 || ''),
      String(user1 || '').slice(0, 160));
    ok('请求形制：/chat/completions + Bearer + 模型',
      call1 && /\/v1\/chat\/completions$/.test(call1.url) &&
      call1.body.model === 'deepseek-chat' && call1.body.messages.length === 2, call1 && call1.url);

    console.log('\n[D] 入库：拆成题目进「AI 问卷」分组');
    const stored = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var items=${JSON.stringify(gen.items)};
      var r=XZ.AskAI.store(cid, items, 'svy');
      var b=XZ.askBank(cid);
      var g=b.groups.filter(function(x){return x.name==='AI 问卷'})[0];
      var mine=b.items.filter(function(x){return x.gid===(g&&g.id)});
      return { added:r.added.length, gid:g&&g.id, gname:g&&g.name,
        n:mine.length, from:mine.map(function(x){return x.from}),
        perm:mine.map(function(x){return !!(x.perms&&x.perms[cid])}),
        permN:mine.map(function(x){return Object.keys(x.perms||{}).length}),
        tags:mine.map(function(x){return x.tag}) };
    })()`);
    ok('题目进「AI 问卷」分组、from=ai、只给这一位权限、带话题',
      stored && stored.added === 2 && stored.gname === 'AI 问卷' && stored.n === 2 &&
      stored.from.every(x => x === 'ai') && stored.perm.every(Boolean) &&
      stored.permN.every(n => n === 1) && stored.tags.every(Boolean), stored);

    console.log('\n[E] 随机触发的闸与发送');
    await ev(`(function(){ try{ Object.defineProperty(navigator,'webdriver',{get:function(){return true},configurable:true}); }catch(e){} return navigator.webdriver; })()`);
    ok('webdriver 里不掷', (await ev(`XZ.AskAI.maybeGenSurvey(${JSON.stringify(cid)}) === null`)) === true);
    const gateGroup = await ev(`(function(){
      var g=XZ.contacts().filter(function(c){return c.kind==='group'})[0];
      if(!g) return 'nogroup';
      return XZ.AskAI.maybeGenSurvey(g.id, true) === null;
    })()`);
    ok('群聊不生成', gateGroup === true || gateGroup === 'nogroup', gateGroup);
    const gates = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, A=XZ.AskAI, out={};
      XZ.permSet('askBack', false, cid);
      out.perm = A.maybeGenSurvey(cid, true) === null;
      XZ.permSet('askBack', true, cid);
      A.set({ svyPct:100 });
      A.cfg().svyAtByCid[cid] = Date.now();
      out.gap = A.maybeGenSurvey(cid, true) === null;
      A.cfg().svyAtByCid[cid] = 0;
      A.cfg().svyDay = { k: new Date().getFullYear()+'-'+(new Date().getMonth()+1)+'-'+new Date().getDate(), n: 3 };
      out.daily = A.maybeGenSurvey(cid, true) === null;
      A.cfg().svyDay = { k:'', n:0 };
      A.set({ svyPct:0 });
      out.pct = A.maybeGenSurvey(cid, true) === null;
      A.set({ svyPct:100, on:false });
      out.off = A.maybeGenSurvey(cid, true) === null;
      A.set({ on:true, svyPct:100, svySendPct:0 });
      A.cfg().svyAtByCid[cid] = 0;
      A.cfg().svyDay = { k:'', n:0 };
      return out;
    })()`);
    ok('权限关 / 10 分钟间隔 / 一天上限 / 概率 0 / 总开关关 都拦住',
      gates && gates.perm && gates.gap && gates.daily && gates.pct && gates.off, gates);

    const auto1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var before = XZ.chat(cid).msgs.length;
      return XZ.AskAI.maybeGenSurvey(cid, true).then(function(r){
        return { ok:r&&r.ok, added:r&&r.added, sent:r&&r.sent, grew:XZ.chat(cid).msgs.length !== before,
          day:XZ.AskAI.cfg().svyDay.n };
      });
    })()`);
    ok('概率 100：真生成进题库、不落聊天、记一天份数',
      auto1 && auto1.ok && auto1.added === 2 && auto1.sent === false && auto1.grew === false && auto1.day === 1, auto1);

    const auto2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, A=XZ.AskAI;
      A.cfg().svyAtByCid[cid] = 0;
      A.cfg().svyDay = { k:'', n:0 };
      A.set({ svySendPct:100 });
      XZ.Ask.dropPending(cid);
      var before = XZ.chat(cid).msgs.length;
      return A.maybeGenSurvey(cid, true).then(function(r){
        var pd = XZ.Ask.pendingInfo(cid);
        var ms = XZ.chat(cid).msgs;
        var last = null;
        for (var i = ms.length - 1; i >= 0; i--) { if (ms[i].kind === 'survey') { last = ms[i]; break; } }
        return { ok:r&&r.ok, added:r&&r.added, sent:r&&r.sent, grew:ms.length > before,
          kind: pd && pd.kind, by: last && last.survey && last.survey.by,
          status: last && last.survey && last.survey.status,
          bankIds: last ? (last.survey.qs || []).filter(function(q){return q.bankId}).length : -1 };
      });
    })()`);
    ok('发出概率 100：生成后落一张 TA 的问卷卡，题上挂了 bankId',
      auto2 && auto2.ok && auto2.added === 2 && auto2.sent === true && auto2.grew === true &&
      auto2.kind === 'survey' && auto2.by === 'ta' && auto2.status === 'waiting' && auto2.bankIds >= 2, auto2);
    const pendingGate = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, A=XZ.AskAI;
      A.cfg().svyAtByCid[cid] = 0;
      A.cfg().svyDay = { k:'', n:0 };
      A.set({ svySendPct:0 });
      return A.maybeGenSurvey(cid, true) === null;
    })()`);
    ok('已有待答卡时不再生成', pendingGate === true);
    await ev(`XZ.Ask.dropPending(${JSON.stringify(cid)}); true`);

    console.log('\n[F] 面板：问卷页签 → 生成 → 存储 / 发来');
    await ev(`XZ.AskAI.openPanel('svy'); true`);
    for (let i = 0; i < 40 && !(await has('#askAiSvyGen')); i++) await sleep(100);
    const ui = await ev(`(function(){
      var tabs=document.querySelectorAll('[data-aitab]');
      var pane=document.getElementById('askhAIPaneSvy');
      var sel=document.getElementById('askAiSvyRange');
      var tb=document.querySelector('[data-aitab="svy"]');
      return { tabs:tabs.length, svyOn: pane && !pane.hidden,
        aria: tb && tb.getAttribute('aria-selected'),
        range: sel && sel.value, opts: sel ? sel.options.length : 0,
        nmin:(document.getElementById('askAiSvyNMin')||{}).value,
        nmax:(document.getElementById('askAiSvyNMax')||{}).value,
        sum:(document.getElementById('askhAISecSvy')||{}).textContent };
    })()`);
    ok('问卷页签默认选中、取材下拉 6 项、题数区间与摘要都在',
      ui && ui.tabs === 4 && ui.svyOn && ui.aria === 'true' && ui.opts === 6 &&
      ui.nmin === '2' && ui.nmax === '2' && /取材/.test(ui.sum || ''), ui);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 2, mobile: true });
    await sleep(180);
    const fit320 = await ev(`(function(){
      var t=document.getElementById('askhAITabs');
      var n=document.querySelector('.askh-ai-svy-n');
      var row=n&&n.closest?n.closest('.askh-ai-row'):null;
      return { sw:t.scrollWidth, cw:t.clientWidth,
        rw:row?row.scrollWidth:0, rc:row?row.clientWidth:0 };
    })()`);
    ok('320 宽：四枚页签与「2 ~ 2 道」都不横溢',
      fit320 && fit320.sw <= fit320.cw + 1 && fit320.rw <= fit320.rc + 1, fit320);
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await sleep(120);
    const saved = await ev(`(function(){
      var s=document.getElementById('askAiSvyRange');
      s.value='3d'; s.dispatchEvent(new Event('change',{bubbles:true}));
      return XZ.AskAI.cfg().svyRange;
    })()`);
    ok('改取材范围当场落账', saved === '3d', saved);

    await ev(`document.getElementById('askAiSvyGen').click(); true`);
    for (let i = 0; i < 80 && !(await has('#askhAIPrev .askh-ai-prev-i')); i++) await sleep(100);
    const pv = await ev(`(function(){
      var b=document.getElementById('askhAIPrev');
      return { hidden:b.hidden, rows:b.querySelectorAll('.askh-ai-prev-i').length,
        hd:(b.querySelector('.askh-ai-prev-hd')||{}).textContent||'',
        send:!!b.querySelector('[data-ipsavesend]'), ask:!!b.querySelector('[data-ipsaveask]') };
    })()`);
    ok('问卷生成出可编辑预览（两道、动作换成「存入并让 TA 问我」）',
      pv && !pv.hidden && pv.rows === 2 && /这是一份问卷/.test(pv.hd || '') && pv.send && !pv.ask, pv);

    const beforeStore = await ev(`XZ.chat(${JSON.stringify(cid)}).msgs.length`);
    await ev(`document.querySelector('#askhAIPrev [data-ipsave]').click(); true`);
    await sleep(350);
    const afterStore = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var b=XZ.askBank(cid);
      var g=b.groups.filter(function(x){return x.name==='AI 问卷'})[0];
      return { n:b.items.filter(function(x){return x.gid===(g&&g.id)}).length,
        msgs:XZ.chat(cid).msgs.length,
        hidden:document.getElementById('askhAIPrev').hidden,
        aiN:XZ.AskAI.aiItems(cid).length,
        note:(document.getElementById('askhAINote')||{}).textContent,
        texts:b.items.filter(function(x){return x.from==='ai'}).map(function(x){return x.text}).slice(-6) };
    })()`);
    ok('「存入题库」：题目进分组、聊天不落卡、预览收起',
      afterStore && afterStore.n >= 4 && afterStore.msgs === beforeStore && afterStore.hidden && afterStore.aiN >= 6, afterStore);

    await ev(`document.getElementById('askAiSvyGen').click(); true`);
    for (let i = 0; i < 80 && !(await has('#askhAIPrev .askh-ai-prev-i')); i++) await sleep(100);
    await ev(`document.querySelector('#askhAIPrev [data-ipsavesend]').click(); true`);
    await sleep(500);
    const sentUi = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var pd=XZ.Ask.pendingInfo(cid);
      var ms=XZ.chat(cid).msgs, last=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].kind==='survey'){last=ms[i];break;} }
      return { kind: pd && pd.kind, n: pd && pd.n,
        by: last && last.survey && last.survey.by,
        status: last && last.survey && last.survey.status,
        first: last && last.survey && last.survey.qs && last.survey.qs[0] && last.survey.qs[0].text,
        note:(document.getElementById('askhAINote')||{}).textContent,
        round:window.__svyRound,
        texts:XZ.askBank(cid).items.filter(function(x){return x.from==='ai'}).map(function(x){return x.text}).slice(-4),
        bankIds: last ? (last.survey.qs||[]).filter(function(q){return q.bankId}).length : -1 };
    })()`);
    ok('「存入并让 TA 问我」：落一张 TA 的问卷卡，进入等待作答',
      sentUi && sentUi.kind === 'survey' && sentUi.n >= 2 && sentUi.by === 'ta' &&
      sentUi.status === 'waiting' && sentUi.bankIds >= 2, sentUi);
    await ev(`if(XZ.closeSheet) XZ.closeSheet(); true`);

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

/* 电台 A+B+C 冒烟量具（源码静态 + 无头 Chrome，带反向对照）
   A 会接话：当前句「回一句」/ 点播接话 / 节目单「接着这句聊」
   B 易用：生成进度与阶段文案 / 播放台来源徽标 / 当前句存字卡·发聊天
   C 留念：今日票根（存字卡 / 存 PNG）/ 收尾一问 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8875;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-radioabc-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? '  → ' + detail : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

const radio = fs.readFileSync(path.join(ROOT, 'js/view-radio.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
const lang = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

(function staticChecks() {
  console.log('[0] 静态：A/B/C 接线 / CSS v512 / 英译 / 清理（含反向对照）');
  const aOK = s =>
    /function hostReact\(line, userText, kind\)/.test(s) &&
    s.indexOf('id="rdReplyBar"') >= 0 && s.indexOf('id="rdReplyOpen"') >= 0 &&
    s.indexOf('data-qact="') >= 0 && s.indexOf("hostReact('点播：' + v") >= 0 &&
    /saveChat\(cid, h\.slice\(-16\)\)/.test(s) &&
    s.indexOf('state.reactAbort.abort()') >= 0;
  ok('A：会接话一条链（回一句 / 点播接话 / 每行 ↳ / 落聊天 / 清理）', aOK(radio));
  ok('反向对照：抽掉 hostReact 与点播接话的旧实现，判据抓出', !aOK(
    radio.replace(/function hostReact\(line, userText, kind\)[\s\S]*?function paintAI\(\)/, 'function paintAI()')
      .replace("hostReact('点播：' + v, '我想在这一台里听到：' + v, 'req');", '')));

  const bOK = s =>
    /function startAITick\(\)/.test(s) && /function stopAITick\(\)/.test(s) &&
    s.indexOf("id=\"rdAiProg\"") >= 0 && s.indexOf('id="rdAiProgBar"') >= 0 &&
    s.indexOf('id="rdAiProgTxt"') >= 0 && s.indexOf('id="rdAiSrc"') >= 0 &&
    s.indexOf('saveLineAsCard(curLine())') >= 0 && s.indexOf("XZ.push('me', t") >= 0 &&
    /一共 7~9 句/.test(s);
  ok('B：生成进度 / 来源徽标 / 当前句存字卡·发聊天 / 篇幅收短', bOK(radio));
  ok('反向对照：旧无进度无徽标的版本，B 判据抓出', !bOK(
    radio.replace(/function startAITick\(\)[\s\S]*?function stopAITick\(\)[\s\S]*?\n      \}/, '')
      .replace('一共 7~9 句', '一共 9~12 句')));

  const cOK = s =>
    /function ticketText\(ep\)/.test(s) && /function paintTicket\(\)/.test(s) &&
    /function ticketToPng\(\)/.test(s) && s.indexOf('id="rdTicket"') >= 0 &&
    s.indexOf('XZ.downloadBlob') >= 0 && s.indexOf('可以直接回一句的小问题') >= 0 &&
    /XZ\.newGroup\(\{ name: '电台句子'/.test(s);
  ok('C：今日票根 / 存字卡「电台句子」/ 存 PNG / 收尾一问', cOK(radio));
  ok('反向对照：旧无票根无收尾一问的版本，C 判据抓出', !cOK(
    radio.replace('可以直接回一句的小问题', '不煽情不总结')));

  const cssOK = s =>
    /v512 · 电台会接话/.test(s) &&
    /body\[data-view="radio"\] \.rd-replybar/.test(s) &&
    /\.rd-page \.rd-aiprog/.test(s) &&
    /\.rd-page \.rd-ticket/.test(s) &&
    /body\[data-view="radio"\] \.rd-sub \.rd-acts/.test(s);
  ok('CSS v512：回复条 / 动作组 / 进度条 / 票根样式', cssOK(css));
  ok('反向对照：只有 v511 多期回切样式的旧 CSS 被抓出', !cssOK(
    css.slice(0, css.indexOf('v512 · 电台会接话'))));

  ok('英译补齐：动作钮 / 票根 / 进度阶段正则',
    lang.indexOf("'回一句': 'Reply'") >= 0 &&
    lang.indexOf("'存字卡': 'Save card'") >= 0 &&
    lang.indexOf("'今 日 电 台 票 根': 'TODAY’S RADIO TICKET'") >= 0 &&
    lang.indexOf("'存为图片': 'Save image'") >= 0 &&
    lang.indexOf('[/^在读你们最近聊过的原话') >= 0 &&
    lang.indexOf('[/^已发到和「(.+)」的聊天。$') >= 0);
  ok('cleanup 清干净：reactSeq / reactAbort / stopAITick',
    /return function cleanup\(\)[\s\S]{0,400}state\.reactSeq\+\+[\s\S]{0,300}stopAITick\(\)[\s\S]{0,300}state\.reactAbort\.abort\(\)/.test(radio));
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ct = path.extname(fp) === '.html' ? 'text/html' : path.extname(fp) === '.js' ? 'text/javascript' : path.extname(fp) === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(100); }
      return false;
    };
    const clearOverlays = async () => {
      for (let i = 0; i < 40; i++) {
        const had = await ev(`(function(){
          var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
          var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
          var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
          return !!h;})()`).catch(() => false);
        if (had) return;
        await sleep(100);
      }
    };
    const enterRadio = async () => {
      await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(320); await clearOverlays();
    };
    const stubChat = (showReply, reactReply) => ev(`(function(){
      window.__abcShow=0; window.__abcReact=0; window.__abcMsgs=[];
      XZ.MiniMax.chatUsable=function(){return true;};
      XZ.MiniMax.usable=function(){return true;};
      XZ.MiniMax.why=function(e){return (e&&e.message)||'没接通';};
      document.dispatchEvent(new Event('xz:data'));
      XZ.MiniMax.chat=function(msgs,opts){
        window.__abcMsgs.push(msgs);
        var isReact=String(msgs[0].content).indexOf('此刻你在电台里正念着一句')>=0;
        if(isReact) window.__abcReact++; else window.__abcShow++;
        var out = isReact ? ${JSON.stringify(reactReply)} : ${JSON.stringify(showReply)};
        if (window.__abcHold && !isReact) {
          return new Promise(function(res){ window.__abcRelease=function(){ res(out); }; });
        }
        return Promise.resolve(out);
      };
      return 1;
    })()`);
    const S_SHOW = '今晚灯还亮着｜阳台那盆薄荷搬进了屋｜玻璃杯还在货架上‖风从窗缝里进来｜那只杯子后来买了吗？';

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'abc' + Date.now();
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_ms=' + tok + '#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('聊天页没起来');
    }
    await sleep(350); await clearOverlays();

    console.log('\n[1] 运行期：未接通态的入口 / 存字卡 / 发聊天');
    await enterRadio();
    ok('动作组三枚 + 来源徽标 + 回复条钩子都在', await ev(`(function(){
      return !!document.querySelector('.rd-sub .rd-acts') && !!document.querySelector('#rdReplyOpen') &&
        !!document.querySelector('#rdLineCard') && !!document.querySelector('#rdLineChat') &&
        !!document.querySelector('#rdReplyBar') && !!document.querySelector('#rdAiSrc');})()`));
    const beforeChatN = await ev(`(function(){var cid=XZ.contactId();return (XZ.data.chats[cid].msgs||[]).length})()`);
    await ev(`document.querySelector('#rdLineChat').click();1`); await sleep(80);
    ok('当前句一键发到聊天：消息落进这一位聊天记录', await ev(`(function(){var cid=XZ.contactId();
      var ms=XZ.data.chats[cid].msgs||[];return ms.length===${beforeChatN}+1 && ms[ms.length-1].from==='me' && ms[ms.length-1].text===document.querySelector('#rdLine').textContent;})()`));
    await ev(`document.querySelector('#rdLineCard').click();1`); await sleep(80);
    ok('当前句一键存字卡：落进「电台句子」主字卡组', await ev(`(function(){
      var g=(XZ.groups()||[]).filter(function(x){return x&&x.name==='电台句子'&&x.category==='主字卡'&&x.scope==='public'})[0];
      return !!(g && g.cards && g.cards.length>0);})()`));

    console.log('\n[2] 运行期：生成进度 / 来源徽标 / 票根 / 收尾一问');
    await stubChat(S_SHOW, '玻璃杯还在货架上，我路过时看了一眼。');
    await ev(`window.__abcHold=true;document.querySelector('#rdAiGen').click();1`); await sleep(120);
    const prog = await ev(`(function(){
      var p=document.querySelector('#rdAiProg'),t=document.querySelector('#rdAiProgTxt'),b=document.querySelector('#rdAiProgBar');
      return JSON.stringify({hidden:p.hidden, txt:t.textContent, width:b.style.width, show:window.__abcShow, hold:window.__abcHold, btn:document.querySelector('#rdAiGen').textContent});})()`);
    ok('生成中：进度条可见、阶段文案带已等秒数、进度条有宽度',
      await ev(`(function(){var p=document.querySelector('#rdAiProg'),t=document.querySelector('#rdAiProgTxt'),b=document.querySelector('#rdAiProgBar');
        return !p.hidden && /已等 \\d+ 秒/.test(t.textContent) && parseFloat(b.style.width)>0;})()`), prog);
    await ev(`window.__abcHold=false;window.__abcRelease();1`);
    if (!await waitFor(`document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('生成没回来');
    await sleep(120);
    ok('生成完：进度条收起、播放台来源徽标亮、票根显示日期/频道/首句/主播', await ev(`(function(){
      var p=document.querySelector('#rdAiProg'),s=document.querySelector('#rdAiSrc'),tk=document.querySelector('#rdTicket');
      return p.hidden && !s.hidden && !tk.hidden &&
        document.querySelector('#rdTkDate').textContent.length===10 &&
        document.querySelector('#rdTkMeta').textContent.indexOf('深夜台')>=0 &&
        document.querySelector('#rdTkLine').textContent.indexOf('今晚灯还亮着')>=0 &&
        document.querySelector('#rdTkBy').textContent.indexOf('主播')>=0;})()`));
    ok('提示词收短到 7~9 句且要求收尾一问', await ev(`(function(){
      var m=window.__abcMsgs[0] && window.__abcMsgs[0][0];return m && m.content.indexOf('7~9 句')>=0 && m.content.indexOf('可以直接回一句的小问题')>=0;})()`));
    await ev(`document.querySelector('#rdTkCard').click();1`); await sleep(80);
    ok('票根存字卡：文案含「电台票根」与本期首句', await ev(`(function(){
      var g=(XZ.groups()||[]).filter(function(x){return x&&x.name==='电台句子'})[0];
      return !!(g && g.cards.some(function(c){return String(c).indexOf('电台票根')>=0 && String(c).indexOf('今晚灯还亮着')>=0;}));})()`));
    await ev(`(function(){window.__abcPng=null;XZ.downloadBlob=function(n,b){window.__abcPng={name:n,type:b.type};return true};return 1})()`);
    await ev(`document.querySelector('#rdTkPng').click();1`); await sleep(250);
    ok('票根存 PNG：走 XZ.downloadBlob 出 image/png', await ev(`(function(){
      return !!(window.__abcPng && window.__abcPng.type==='image/png' && /序字卡电台-/.test(window.__abcPng.name));})()`));

    console.log('\n[3] 运行期：A 会接话（回一句 / 收尾一问 / 每行 ↳ / 点播接话）');
    /* 收尾问句成为当前句，点「回一句」直接接住那一问 */
    await ev(`(function(){var q=[].slice.call(document.querySelectorAll('#rdQueue .rd-qi'));
      q[q.length-1].click();return 1})()`); await sleep(100);
    await ev(`document.querySelector('#rdReplyOpen').click();1`); await sleep(80);
    ok('收尾一问：当前句是问句时点「回一句」，输入框直接带那一问', await ev(`(function(){
      var p=document.querySelector('#rdReplyIn').placeholder;
      return p.indexOf('那只杯子后来买了吗')>=0;})()`));
    const chatBefore = await ev(`(function(){var cid=XZ.contactId();
      return (JSON.parse(localStorage.getItem('xuzika-radio-chat-v1:'+cid)||'[]')).length})()`);
    const qBefore = await ev(`document.querySelectorAll('#rdQueue .rd-qi').length`);
    await ev(`(function(){document.querySelector('#rdReplyIn').value='买了，就在窗台上';
      document.querySelector('#rdReplyGo').click();return 1})()`);
    if (!await waitFor(`window.__abcReact>=1`, 8000)) throw new Error('接话没调 chat');
    await sleep(100);
    const rep = await ev(`(function(){
      var qs=[].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).map(function(n){return n.textContent;});
      var cid=XZ.contactId(),ms=JSON.parse(localStorage.getItem('xuzika-radio-chat-v1:'+cid)||'[]');
      var last=window.__abcMsgs[window.__abcMsgs.length-1];
      return JSON.stringify({qn:qs.length, qHas:qs.some(function(s){return s.indexOf('玻璃杯还在货架上')>=0;}),
        mn:ms.length, mPrev:ms[ms.length-2]&&ms[ms.length-2].t,
        u:last&&last[1].content.slice(0,220)});})()`);
    ok('回一句：主播回复插进节目单下一句、落进聊天记录、prompt 带当前句与我说的话', await ev(`(function(){
      var qs=[].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).map(function(n){return n.textContent;});
      var cid=XZ.contactId(),ms=JSON.parse(localStorage.getItem('xuzika-radio-chat-v1:'+cid)||'[]');
      var last=window.__abcMsgs[window.__abcMsgs.length-1];
      return qs.length===${qBefore}+1 && qs.some(function(s){return s.indexOf('玻璃杯还在货架上')>=0;}) &&
        ms.length>=${chatBefore}+2 && ms[ms.length-2].t==='买了，就在窗台上' &&
        last[1].content.indexOf('那只杯子后来买了吗')>=0 && last[1].content.indexOf('买了，就在窗台上')>=0;})()`), rep);
    /* 节目单任意句「↳」 */
    await ev(`(function(){var qa=document.querySelectorAll('#rdQueue .rd-qact')[1];qa.click();return 1})()`); await sleep(80);
    ok('节目单每行「↳」接着这句聊：展开回复条并带上那一句', await ev(`(function(){
      return !document.querySelector('#rdReplyBar').hidden &&
        document.querySelector('#rdReplyIn').placeholder.indexOf('阳台那盆薄荷')>=0;})()`));
    await ev(`(function(){document.querySelector('#rdReplyIn').value='薄荷长出新叶了';document.querySelector('#rdReplyGo').click();return 1})()`);
    if (!await waitFor(`window.__abcReact>=2`, 8000)) throw new Error('接着这句聊没调 chat');
    ok('接着这句聊：再插一句主播回复', await ev(`(function(){
      return [].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).some(function(n){
        return n.textContent.indexOf('玻璃杯还在货架上')>=0;});})()`));
    /* 点播升级 */
    const showBefore = await ev(`window.__abcShow`);
    await ev(`(function(){document.querySelector('#rdReqIn').value='薄荷';document.querySelector('#rdReqGo').click();return 1})()`);
    if (!await waitFor(`window.__abcReact>=3`, 8000)) throw new Error('点播没接话');
    ok('点播升级：原「点播：薄荷」仍是当前句，主播另外接话', await ev(`(function(){
      return document.querySelector('#rdLine').textContent.indexOf('点播：薄荷')>=0 &&
        window.__abcShow===${showBefore} &&
        [].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).some(function(n){
          return n.textContent.indexOf('玻璃杯还在货架上')>=0;});})()`));
    /* 反向对照：未接通时点播回落原句复读，不调 chat */
    await ev(`(function(){XZ.MiniMax.chatUsable=function(){return false};XZ.MiniMax.usable=function(){return false};
      document.dispatchEvent(new Event('xz:data'));return 1})()`); await sleep(80);
    const reactBefore = await ev(`window.__abcReact`);
    await ev(`(function(){document.querySelector('#rdReqIn').value='窗台';document.querySelector('#rdReqGo').click();return 1})()`); await sleep(150);
    ok('反向对照：未接通时点播只念原句、不调接口', await ev(`(function(){
      return document.querySelector('#rdLine').textContent.indexOf('点播：窗台')>=0 && window.__abcReact===${reactBefore};})()`));

    console.log('\n[4] 运行期：群聊禁用与零异常');
    await ev(`(function(){XZ.isGroup=function(){return true};
      document.querySelector('#rdReplyOpen').click();
      document.querySelector('#rdReplyIn').value='你好';
      document.querySelector('#rdReplyGo').click();return 1})()`); await sleep(100);
    ok('群聊里点回一句不调接口', await ev(`window.__abcReact===${reactBefore}`));
    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 挂');
    if (fail > 0) process.exitCode = 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { try { ws && ws.close(); } catch (e) {} chrome.kill(); server.close(); process.exit(process.exitCode || 0); }
})();

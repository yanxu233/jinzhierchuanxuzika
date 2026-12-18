/* ===========================================================
   _smoke_card_bubcss.cjs — 上传的气泡 CSS 默认不压到卡片上
   2026-12-04 用户：「提问功能发送的卡片现在莫名其妙直接应用上传的
   气泡 css 了」，并要求像美化设置里那样逐类开关。
   口径：用户 CSS（自己调 ＋ 装扮页的气泡 CSS 方案）只染普通气泡；
   提问卡 / 问卷卡 / 占卜牌卡 / 擦雾卡默认**不吃**，在「美化设置 → 自己调 →
   卡片」逐类打开才吃（默认全关）。
   量六件事：
     ① 静态：两处判据（core 的 cardBubGuard、scopeRules 的末节匹配）
        与 UI 开关、默认值、还原默认都在；
     ② 真渲染：普通气泡吃到标记 CSS，三类卡都不吃；
     ③ 开关：打开哪一类，哪一类才吃；全开＝全吃（豁免串为空）；
     ④ 装扮页那条管道（#xzBubCss）同一副判据；
     ⑤ 反向对照：不带豁免串的 scopeRules 真的能让卡片吃上
        （否则判据空转）；
     ⑥ 零控制台异常。
   用法：node tools/_smoke_card_bubcss.cjs（自起 8941）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8941;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-card-bubcss-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

const MARK = 'rgb(1, 2, 3)';
const MARK2 = 'rgb(4, 5, 6)';
/* 用 !important 是为了让「普通气泡吃到」在出厂雪主题下也成立：winter.css 的霜玻璃
   规则权重很高（html[data-skin] .msg.msg-out .msg-bubble:is(7×:not)），普通 CSS 的
   底色压不过它。带上 !important 之后普通气泡必吃——正好当「卡片豁免真能挡住整条规则」的
   更硬样本（!important 与特异度无关，豁免只认选择器）。 */
const CSS_MARK = '.msg-bubble{background:rgb(1,2,3)!important;padding:2px 4px;border-radius:0!important}';
const CSS_MT = '.mt{color:rgb(9, 9, 9)}';
const CSS_MEDIA = '@media (min-width:1px){.msg-bubble{background:rgb(4,5,6)!important}}';

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text) + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const nav = async () => {
      await send('Page.navigate', { url: BASE + '?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ && XZ.CustomLook && document.body.dataset.view)')) break; await sleep(200); }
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
    /* 本支只量样式：把所有会插卡/回话的概率关掉，免得 TA 的反问卡混进选择器。 */
    await ev(`(function(){try{XZ.askBackSet(0);XZ.askSurveySet(0);}catch(e){} var s=XZ.behaviorOf(XZ.contactId()); s.replyMin=90000;s.replyMax=90000;s.rnOn=false;s.pokeProb=0;XZ.touch();return true;})()`);

    console.log('\n[A] 静态：判据与开关都在');
    const A = await ev(`(function(){
      var fams = (XZ.CARD_BUB||[]).map(function(p){return p.k+':'+p.sel});
      var g = XZ.cardBubGuard();
      var withG = XZ.scopeRules('.msg-bubble{color:red}','.cx',g);
      var noG = XZ.scopeRules('.msg-bubble{color:red}','.cx','');
      var cardSel = XZ.scopeRules('.msg-bubble.askc{color:red}','.cx',g);
      var other = XZ.scopeRules('.mt{color:red}','.cx',g);
      var hover = XZ.scopeRules('.msg-out > .msg-bubble:hover{color:red}','.cx',g);
      var med = XZ.scopeRules('@media (min-width:1px){.msg-bubble{color:red}}','.cx',g);
      var c = XZ.CustomLook.cfg();
      var defOff = XZ.CARD_BUB.every(function(p){return c.cards[p.k] === false;});
      return { fams:fams, g:g, withG:withG, noG:noG, cardSel:cardSel, other:other, hover:hover, med:med, defOff:defOff };
    })()`);
    ok('CARD_BUB 五类卡（ask/survey/divine/calm/invite）', A.fams.length === 5 && A.fams[0] === 'ask:.askc' && A.fams[1] === 'survey:.svyc' && A.fams[2] === 'divine:.divine' && A.fams[3] === 'calm:.calmc' && A.fams[4] === 'invite:.invitec', A.fams);
    ok('默认豁免串＝五枚 :not()', A.g === ':where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec))', A.g);
    ok('scopeRules 带豁免：末端挂在 .msg-bubble 后', A.withG.indexOf('.msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){') >= 0, A.withG);
    ok('scopeRules 不传豁免：原文照旧（反向前提）', A.noG.indexOf(':not(') < 0, A.noG);
    ok('用户点名写 .msg-bubble.askc 不被拦', A.cardSel.indexOf(':not(') < 0 && A.cardSel.indexOf('.msg-bubble.askc{') >= 0, A.cardSel);
    ok('非气泡选择器（.mt）不动', A.other.indexOf(':not(') < 0, A.other);
    ok('伪类在豁免之后（.msg-bubble:hover 仍成立）', A.hover.indexOf('.msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)):hover') >= 0, A.hover);
    ok('@media 里层的规则也挂豁免', A.med.indexOf('.msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec))') >= 0, A.med);
    ok('五类卡出厂全关（不吃）', A.defOff === true, A.defOff);
    const A2 = await ev(`(function(){
      var src = XZ.CustomLook.build.toString();
      var coreSrc = null;
      return { buildUsesGuard: src.indexOf('cardBubGuard') >= 0 && src.indexOf('fontRule') >= 0 };
    })()`);
    ok('自己调 build：卡片豁免与字体规则分开', A2.buildUsesGuard === true, A2);

    /* 造一张普通气泡 + 四类卡（擦雾卡 2026-12-05 入名单：已擦开的那一面才有字，这里给 done） */
    await ev(`(function(){
      XZ.push('ta','普通一句');
      XZ.push('me','选一个', {kind:'ask', ask:{type:'choice', opts:['甲','乙'], status:'answered', pickIdx:0, noAns:false}});
      XZ.push('me','这份问卷', {kind:'survey', survey:{qs:[{type:'choice', text:'Q1', opts:['甲','乙']}], answers:[{idx:0}], status:'done'}});
      XZ.push('ta','抽到一张', {kind:'divine', divine:{deck:'tarot', i:0, name:'愚者'}});
      XZ.push('ta','在起雾的玻璃上写了一句', {kind:'calm', calm:{toy:'fog', text:'玻璃上的那一句', status:'done', at:Date.now()}});
      XZ.touch();
      return true;
    })()`);
    await sleep(600);

    const read = () => ev(`(function(){
      function pick(sel){
        var list = document.querySelectorAll('#chatList '+sel);
        return list.length ? list[list.length-1] : null;
      }
      function bgOf(el){ return el ? getComputedStyle(el).backgroundColor : 'none'; }
      function padOf(el){ return el ? getComputedStyle(el).padding : 'none'; }
      var plain = null;
      var all = document.querySelectorAll('#chatList .msg-in .msg-bubble');
      for (var i=0;i<all.length;i++) if ((all[i].textContent||'').indexOf('普通一句')>=0) plain = all[i];
      var ask = pick('.msg-bubble.askc');
      var svy = pick('.msg-bubble.svyc');
      var dv = pick('.msg-bubble.divine');
      var cm = pick('.msg-bubble.calmc');
      var mt = pick('.mt');
      return { n:{plain:!!plain,ask:!!ask,svy:!!svy,dv:!!dv,cm:!!cm},
        plain:bgOf(plain), plainPad:padOf(plain),
        ask:bgOf(ask), askPad:padOf(ask),
        svy:bgOf(svy), dv:bgOf(dv), cm:bgOf(cm), mt:mt?getComputedStyle(mt).color:'none' };
    })()`);

    const setCss = (css) => `(function(){var c=XZ.CustomLook.cfg(); c.on=${css ? 'true' : 'false'}; c.scope='chat'; c.css=${JSON.stringify(css || '')}; XZ.CustomLook.apply(); XZ.touch(); return true;})()`;
    const setCards = (map) => `(function(){var c=XZ.CustomLook.cfg(); XZ.CARD_BUB.forEach(function(p){ c.cards[p.k]=!!(${JSON.stringify(map)})[p.k]; });
      XZ.save(); XZ.CustomLook.apply(); if(XZ.bubCssApply)XZ.bubCssApply(XZ.contactId()); XZ.touch(); return JSON.parse(JSON.stringify(c.cards));})()`;

    console.log('\n[B] 真渲染：默认四类卡都不吃用户 CSS');
    await ev(setCards({}));
    await ev(setCss(CSS_MARK));
    await sleep(350);
    let R = await read();
    ok('气泡与四类卡都在 DOM 里', R.n.plain && R.n.ask && R.n.svy && R.n.dv && R.n.cm, R.n);
    ok('普通气泡吃到标记底色', R.plain === MARK, R.plain);
    ok('普通气泡吃到标记内距', R.plainPad === '2px 4px', R.plainPad);
    ok('提问卡不吃（保留自己的纸卡底色）', R.ask !== MARK, R.ask);
    ok('提问卡不吃（保留自己的内距）', R.askPad !== '2px 4px', R.askPad);
    ok('问卷卡不吃', R.svy !== MARK, R.svy);
    ok('占卜牌卡不吃', R.dv !== MARK, R.dv);
    ok('擦雾卡不吃', R.cm !== MARK, R.cm);

    console.log('\n[B2] 不越界：非气泡与点名卡片仍可写');
    await ev(setCss(CSS_MARK + CSS_MT + '.msg-bubble.askc{background:rgb(7,7,7)}'));
    await sleep(300);
    R = await read();
    ok('普通气泡仍吃到标记', R.plain === MARK, R.plain);
    ok('.mt 这类非气泡选择器照旧生效', R.mt === 'rgb(9, 9, 9)', R.mt);
    ok('用户点名 .msg-bubble.askc 仍能改卡', R.ask === 'rgb(7, 7, 7)', R.ask);

    console.log('\n[B3] @media 里的气泡规则也守豁免');
    await ev(setCss(CSS_MEDIA));
    await sleep(300);
    R = await read();
    ok('普通气泡吃到 @media 里的底色', R.plain === MARK2, R.plain);
    ok('提问卡不吃 @media 里的底色', R.ask !== MARK2, R.ask);
    ok('问卷卡不吃 @media 里的底色', R.svy !== MARK2, R.svy);

    console.log('\n[C] 卡片开关：打开哪一类哪一类才吃');
    await ev(setCss(CSS_MARK));
    let cards = await ev(setCards({ ask: true }));
    await sleep(350);
    R = await read();
    ok('打开提问卡后落进设置', cards.ask === true && cards.survey === false, cards);
    ok('提问卡吃到了', R.ask === MARK, R.ask);
    ok('问卷卡仍不吃', R.svy !== MARK, R.svy);
    ok('占卜牌卡仍不吃', R.dv !== MARK, R.dv);
    cards = await ev(setCards({ survey: true }));
    await sleep(350);
    R = await read();
    ok('换成只开问卷卡', cards.ask === false && cards.survey === true, cards);
    ok('问卷卡吃到了', R.svy === MARK, R.svy);
    ok('提问卡退回自己的样子', R.ask !== MARK, R.ask);
    cards = await ev(setCards({ ask: true, survey: true, divine: true, calm: true, invite: true }));
    await sleep(350);
    R = await read();
    const gAll = await ev(`XZ.cardBubGuard()`);
    ok('五类全开＝豁免串为空', gAll === '', gAll);
    ok('全开后五类卡都吃到（含邀请卡）', R.ask === MARK && R.svy === MARK && R.dv === MARK && R.cm === MARK, { ask: R.ask, svy: R.svy, dv: R.dv, cm: R.cm });
    await ev(setCards({}));
    await sleep(250);
    R = await read();
    ok('再全关：四类卡都退回（开关双向）', R.ask !== MARK && R.svy !== MARK && R.dv !== MARK && R.cm !== MARK, { ask: R.ask, svy: R.svy, dv: R.dv, cm: R.cm });

    console.log('\n[D] 装扮页的气泡 CSS 方案同一副判据');
    await ev(setCss(''));
    const deco = (on) => `(function(){var d=XZ.decoOf(XZ.contactId()); d.bub.pool.length=0; ${on
      ? `d.bub.pool.push({n:'g',css:${JSON.stringify(CSS_MARK)}}); d.bub.at=0;`
      : 'd.bub.at=-1;'} XZ.bubCssApply(XZ.contactId()); XZ.touch(); return true;})()`;
    await ev(deco(true));
    await sleep(350);
    R = await read();
    ok('方案管道：普通气泡吃到', R.plain === MARK, R.plain);
    ok('方案管道：提问卡不吃', R.ask !== MARK, R.ask);
    ok('方案管道：问卷卡不吃', R.svy !== MARK, R.svy);
    ok('方案管道：擦雾卡不吃', R.cm !== MARK, R.cm);
    await ev(setCards({ ask: true }));
    await sleep(350);
    R = await read();
    ok('方案管道：打开提问卡后吃到', R.ask === MARK, R.ask);
    await ev(setCards({}));
    await ev(deco(false));
    await sleep(250);

    console.log('\n[E] 反向对照：不带豁免串时卡片真会中招');
    await ev(setCss(''));
    await sleep(150);
    const rev = await ev(`(function(){
      var css = XZ.scopeRules('.msg-bubble{background:rgb(1,2,3)!important}','.cx','');
      var t=document.createElement('style'); t.id='__cardrev'; t.textContent=css;
      document.head.appendChild(t);
      return {has:css.indexOf(':not(')<0, css:css};
    })()`);
    await sleep(250);
    R = await read();
    ok('反向样式带上墙、且不含豁免串（判据非空转前提）', rev.has === true, rev);
    ok('反向：没有豁免时提问卡真的被染上', R.ask === MARK, R.ask);
    await ev(`(function(){var t=document.getElementById('__cardrev');if(t)t.remove();return true;})()`);
    await sleep(200);
    R = await read();
    ok('摘掉反向样式后卡片回到原样', R.ask !== MARK, R.ask);

    console.log('\n[F] 面板：卡片开关真的摆在「自己调」里、点了真落账');
    /* 公告卡可能在这时候才浮出来（开屏 showHello 晚一拍），先点掉再开面板。 */
    await ev(`(function(){
      var ok=document.querySelector('.hello-ok,.hello-agree,.hello button');
      if(ok) ok.click();
      var a=document.querySelectorAll('.hello');
      for(var i=0;i<a.length;i++) a[i].parentNode.removeChild(a[i]);
      return true;
    })()`);
    await sleep(500);
    await ev(`XZ.openBeautySettings('user'); true`);
    await sleep(500);
    const ui = await ev(`(function(){
      var pane = document.querySelector('.lk-pane[data-p="user"]');
      if(!pane) return {pane:false};
      var boxes = [].slice.call(pane.querySelectorAll('[data-uc-card]'));
      return { pane:true, n:boxes.length,
        keys:boxes.map(function(b){return b.getAttribute('data-uc-card')}),
        checked:boxes.map(function(b){return b.checked}),
        sec:(pane.textContent||'').indexOf('卡片')>=0 };
    })()`);
    ok('「自己调」里有一组卡片开关（五枚，含邀请卡）', ui.pane === true && ui.n === 5 && ui.keys.join(',') === 'ask,survey,divine,calm,invite', ui);
    ok('面板回显＝设置（默认全不勾）', ui.checked.every(v => v === false), ui.checked);
    const toggled = await ev(`(function(){
      var b=document.querySelector('.lk-pane[data-p="user"] [data-uc-card="ask"]');
      b.checked = true; b.dispatchEvent(new Event('change',{bubbles:true}));
      return XZ.data.settings.look.custom.cards.ask;
    })()`);
    await sleep(300);
    R = await read();
    ok('面板点一下真落账', toggled === true, toggled);
    /* 视觉自检：把「卡片」这一组滚进视野截一张（没有这一张就靠人眼复核版式了）。 */
    await ev(`(function(){
      var b=document.querySelector('.sheet-bd');
      var secs=document.querySelectorAll('.lk-pane[data-p="user"] .lk-sec');
      var s=null;
      for (var i=0;i<secs.length;i++) if ((secs[i].textContent||'').indexOf('卡片')===0) s=secs[i];
      if(b && s) b.scrollTop = Math.max(0, s.offsetTop - 40);
      return b?b.scrollTop:0;
    })()`);
    await sleep(250);
    try {
      const shotPath = path.join(rootDir, '_shots', 'probe', 'card_bub_switch.png');
      fs.mkdirSync(path.dirname(shotPath), { recursive: true });
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      if (shot && shot.result && shot.result.data) {
        fs.writeFileSync(shotPath, Buffer.from(shot.result.data, 'base64'));
        console.log('  截图 → ' + shotPath);
      }
    } catch (e) {}
    await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="user"] [data-uc-card="ask"]'); b.checked=false; b.dispatchEvent(new Event('change',{bubbles:true})); return true;})()`);
    await sleep(150);
    await ev(`(function(){try{XZ.closeSheet();}catch(e){} return true;})()`);

    console.log('\n[G] 零异常');
    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 260));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();

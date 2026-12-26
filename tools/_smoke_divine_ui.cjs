/* ===========================================================
   _smoke_divine_ui.cjs — 占卜页参考言字卡重排（2026-12-18 v467）
   跑法：node tools/_smoke_divine_ui.cjs（自起 8829；XZ_SERVE=dist 跑产物）
   用户：「占卜功能的页面ui还是非常莫名其妙，要帮我参考言字卡的占卜重新设计」。
   量：
     A 源码：起卦卡里问句在最前、下面牌副瓦片/谁来抽/抽几张/说明/通栏开始按钮；
       .dv-start（不叫 .dv-go）、syncGo、牌副副标、动作条 2×2 顺序、v467 CSS；
       夜间选中态反转（夜里 --paper 比 --tint 暗）；英译新词条。
     B 运行期（430×920）：起卦顺序、牌副瓦片（名＋副标、按钮文本仍只有名）、
       说明句随抽几张/谁来抽改写、通栏按钮「开始抽牌／让 TA 开始抽」、
       点 #dvStart 真开洗牌→挑牌 12 张、槽位仍 4 列 3 行、牌背倾角挂在 .dv-deal、
       结果读数纸 20px 圆角＋动作 2×2（再抽/记进聊天 先，复制/导出 后）、
       今日牌标签是胶囊、夜间选中/未选能分出来、320 宽不横溢、零异常。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8829;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-divine-ui-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {} try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {} } });

(async () => {
  const vxi = fs.readFileSync(path.join(ROOT, 'js/view-xinxun.js'), 'utf8');
  const div = fs.readFileSync(path.join(ROOT, 'js/divine.js'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const v467 = css.slice(css.indexOf('v467 · 占卜页：参考言字卡'));

  console.log('[A] 源码');
  ok('v467 段存在', v467.length > 400);
  const v492 = css.slice(css.indexOf('v492 · 占卜：四屏独立'));
  ok('v492 段存在（四屏独立／自由张数／随机区间）', v492.length > 500);
  ok('起卦卡里问句排在牌副/谁来抽/抽几张之前（照言字卡那一叠）',
    vxi.indexOf("'<div class=\"dv-askbar\">'") >= 0 &&
    vxi.indexOf("'<div class=\"dv-askbar\">'") < vxi.indexOf("'<div class=\"dv-deckbar dv-row\"><span class=\"dv-lb\">牌副</span>") &&
    vxi.indexOf('<div class="dv-decks" id="dvDecks">') >= 0);
  ok('起卦卡不再折叠：卡头静态、无折叠按钮／箭头／摘要钩子',
    !/id="dvSetupToggle"/.test(vxi) && !/class="dv-setup-arw"/.test(vxi) && !/id="dvSetupSum"/.test(vxi) &&
    /<div class="dv-setup-hd">/.test(vxi) && /id="dvSetupMeta"/.test(vxi));
  ok('四屏独立 CSS：wash/pick/result 收起起卦卡与今日牌',
    /data-dv-stage="pick"\] #dvSetup/.test(v492) && /data-dv-stage="result"\] #dvSetup/.test(v492) &&
    /data-dv-stage="pick"\] #dvToday/.test(v492) && /data-dv-stage="result"\] #dvToday/.test(v492));
  const v493 = css.slice(css.indexOf('v493 · 占卜收尾'));
  ok('v493 段存在（张数两态／随机结果标注／历史标签）', v493.length > 300);
  const v533 = css.slice(css.indexOf('v533 · 占卜结果读数纸'));
  ok('v533 段存在（读数纸牌签折行＋舞台禁横向滚动）',
    v533.length > 200 &&
    /\.dv-reading \.dv-hand\{[^}]*flex-wrap:wrap/.test(v533) &&
    /\.dv-page \.dv-stage\{overflow-x:hidden/.test(v533));
  ok('自由张数与随机区间两态：#dvCount/#dvRangeMin/#dvRangeMax + #dvCountMode 接线',
    /id="dvCount"/.test(vxi) && /id="dvCountMode"/.test(vxi) &&
    /id="dvRangeMin"/.test(vxi) && /id="dvRangeMax"/.test(vxi) &&
    /id="dvCountSet"/.test(vxi) && /id="dvRangeSet"/.test(vxi) &&
    /function rollDrawCount/.test(vxi) && /Math\.random\(\)/.test(vxi) &&
    /deckMax\(\)/.test(vxi));
  ok('张数两态与返回/随机结果标注接线（无旧快捷胶囊/勾选框）',
    !/id="dvCounts"/.test(vxi) && !/id="dvRangeOn"/.test(vxi) &&
    /function randText/.test(vxi) && /XZ\.backIntercept = myBack/.test(vxi) &&
    /dvhist-rand/.test(vxi) && /再随机一手/.test(vxi));
  ok('说明句与通栏主按钮接线（#dvModeUse / #dvStart / syncGo / 点它开抽）',
    /id="dvModeUse"/.test(vxi) && /id="dvStart"/.test(vxi) && /function syncGo\(\)/.test(vxi) &&
    /startBtn\.addEventListener\('click'[\s\S]{0,140}startDraw\(drawer === 'ta' \? 'ta' : 'me'\)/.test(vxi) &&
    /TA 来洗牌、抽牌 · 抽完直接发进聊天/.test(vxi) && /抽 ' \+ n \+ ' 张 · 每张给一段牌意/.test(vxi));
  ok('主按钮类名 .dv-start，没有撞上「这台设备」面板的 .dv-go',
    /class="dv-start"/.test(vxi) && /\.dv-start\{/.test(v467) && !/class="dv-go"/.test(vxi));
  ok('牌副瓦片（.dv-deck-opt + small 副标），按钮文本仍只有牌副名',
    /dv-deck-opt/.test(vxi) && /d\.sub \? '<small>'/.test(vxi) && /'<button type="button" data-d="' \+ d\.id/.test(vxi));
  ok('动作条 2×2：再抽 → 记进聊天（或去聊天看）→ 复制 → 导出',
    /data-a="again"[\s\S]{0,300}data-a="keep"[\s\S]{0,200}data-a="copy"[\s\S]{0,200}data-a="export"/.test(vxi));
  ok('v468：form 阶段舞台收掉、起卦卡脚注接线',
    /\.dv-page\[data-dv-stage="form"\] \.dv-stage\{display: none\}/.test(v467) &&
    /\.dv-foot\{/.test(v467) && /class="dv-foot"/.test(vxi));
  ok('CSS v467：起卦卡玻璃岛 / 通栏按钮 / 动作 2×2 / 夜间选中态反转',
    /\.dv-page \.dv-setup\{/.test(v467) && /\.dv-start\{/.test(v467) &&
    /grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/.test(v467) &&
    /html\[data-theme="night"\] \.dv-deck-opt\.on/.test(v467));
  ok('雷诺曼副标「四十张 · 不分正逆」＋英译新词条',
    div.indexOf("sub: '四十张 · 不分正逆'") >= 0 && en.indexOf("'四十张 · 不分正逆'") >= 0 &&
    en.indexOf("'开始抽牌'") >= 0 && en.indexOf("'让 TA 开始抽'") >= 0 &&
    /抽 \(\\d\+\) 张 · 每张给一段牌意/.test(en));

  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
    let dport = 0;
    for (let i = 0; i < 80 && !dport; i++) {
      try { dport = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dport) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dport, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 60; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(150); }
    const page = list.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push((d && d.exception && d.exception.description) || (d && d.text) || 'err');
      }
    });
    const send = (method, params) => new Promise(r => { const mid = ++id; waits.set(mid, r); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async e => {
      const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150); }
    await ev(`localStorage.clear(); 1`);
    await send('Page.navigate', { url: BASE + '?' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150); }
    await ev(`location.hash='#/divine'; 1`);
    for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('#dvBox')`)) break; await sleep(150); }
    for (let i = 0; i < 50; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break; await sleep(200);
    }
    await ev(`(function(){var a=document.querySelectorAll('.hello'); for(var i=0;i<a.length;i++) a[i].remove(); var q=document.querySelector('.confirm [data-r="off"]'); if(q) q.click(); return 1;})()`);
    await sleep(500);

    console.log('\n[B] 起卦屏：一叠照言字卡');
    const idle = await ev(`(function(){
      var body=document.querySelector('#dvSetupBody');
      var order=body?[].map.call(body.children,function(e){return e.id?('#'+e.id):('.'+e.className.split(' ').filter(Boolean).join('.'))}):[];
      var o={ order:order,
        mode:(document.querySelector('#dvModeUse')||{}).textContent||'',
        start:(document.querySelector('#dvStart')||{}).textContent||'',
        startDisabled:!!(document.querySelector('#dvStart')||{}).disabled,
        tiles:[].map.call(document.querySelectorAll('#dvDecks .dv-deck-opt'),function(e){
          return { on:e.classList.contains('on'), name:((e.querySelector('button')||{}).textContent||'').trim(),
                   sub:((e.querySelector('small')||{}).textContent||'').trim() };
        }),
        btnTexts:[].map.call(document.querySelectorAll('#dvDecks button'),function(b){return b.textContent.trim();}) };
      return o;
    })()`);
    ok('起卦卡顺序：问句 → 牌副 → 谁来抽 → 抽几张（两态）→ 说明 → 主按钮 → 脚注',
      JSON.stringify(idle.order) === JSON.stringify(['.dv-askbar', '.dv-deckbar.dv-row', '.dv-deckbar.dv-row', '.dv-deckbar.dv-countbar.dv-row', '#dvModeUse', '#dvStart', '#dvFoot']),
      JSON.stringify(idle.order));
    ok('起卦屏下面不挂牌背、舞台收掉（v468）',
      await ev(`(function(){var st=document.querySelector('.dv-stage'), bx=document.querySelector('#dvBox');return !document.querySelector('.dv-back') && !!st && getComputedStyle(st).display==='none' && !!bx && bx.innerHTML==='';})()`));
    ok('说明句：抽 1 张 · 就这一张说的；主按钮「开始抽牌」可点',
      idle.mode === '抽 1 张 · 就这一张说的' && idle.start === '开始抽牌' && !idle.startDisabled,
      idle.mode + ' / ' + idle.start);
    ok('牌副两枚瓦片带副标（七十八张 · 分正逆／四十张 · 不分正逆），按钮文本仍只有牌名',
      idle.tiles.length === 2 && idle.tiles[0].on && idle.tiles[0].name === '塔罗' &&
      idle.tiles[0].sub === '七十八张 · 分正逆' && idle.tiles[1].name === '雷诺曼' &&
      idle.tiles[1].sub === '四十张 · 不分正逆' && JSON.stringify(idle.btnTexts) === JSON.stringify(['塔罗', '雷诺曼']),
      JSON.stringify(idle.tiles));

    /* v468 缺陷修：点副标 <small> 也选中牌副（整枚瓦片可点） */
    await ev(`(function(){var s=document.querySelector('#dvDecks .dv-deck-opt:nth-child(2) small'); if(s) s.click(); return 1;})()`); await sleep(180);
    const subClick = await ev(`(function(){var a=document.querySelectorAll('#dvDecks .dv-deck-opt');return {on2:a[1]&&a[1].classList.contains('on'), deck:(XZ.data.xinxun.divDeck||(XZ.xinxunByCid&&0))};})()`);
    ok('点牌副瓦片副标也能切换牌副（整枚可点）', !!(subClick && subClick.on2), JSON.stringify(subClick));
    ok('选择组按钮带 aria-pressed（读屏听得到哪枚选中）',
      await ev(`(function(){
        var d=document.querySelectorAll('#dvDecks button');
        var w=document.querySelectorAll('#dvWho button');
        var m=document.querySelectorAll('#dvCountMode button');
        return d.length===2 && d[0].getAttribute('aria-pressed')==='false' && d[1].getAttribute('aria-pressed')==='true' &&
          w.length===2 && w[0].getAttribute('aria-pressed')==='true' && w[1].getAttribute('aria-pressed')==='false' &&
          m.length===2 && m[0].getAttribute('aria-pressed')==='true' && m[1].getAttribute('aria-pressed')==='false';
      })()`));
    await ev(`(function(){document.querySelector('#dvDecks [data-d="tarot"]').click();return 1;})()`); await sleep(180);
    ok('切回塔罗', await ev(`document.querySelectorAll('#dvDecks .dv-deck-opt')[0].classList.contains('on')`));

    await ev(`(function(){var c=document.querySelector('#dvCount');c.value='3';c.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`); await sleep(150);
    const m3 = await ev(`(document.querySelector('#dvModeUse')||{}).textContent||''`);
    ok('改抽 3 张：说明句跟着改成每张给一段牌意', /^抽 3 张 · 每张给一段牌意$/.test(m3), m3);
    await ev(`(function(){document.querySelector('#dvWho [data-w="ta"]').click();return 1;})()`); await sleep(150);
    const ta = await ev(`(function(){return {m:(document.querySelector('#dvModeUse')||{}).textContent||'', s:(document.querySelector('#dvStart')||{}).textContent||'', f:(document.querySelector('#dvFoot')||{}).textContent||''};})()`);
    ok('改让 TA 抽：说明、主按钮与脚注一起换词', /TA 来洗牌、抽牌/.test(ta.m) && ta.s === '让 TA 开始抽' && /当场发进聊天/.test(ta.f), JSON.stringify(ta));
    await ev(`(function(){document.querySelector('#dvWho [data-w="me"]').click();var c=document.querySelector('#dvCount');c.value='1';c.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`); await sleep(150);

    /* v492/v493：固定张数（自由输入＋步进）／随机张数区间两态 */
    await ev(`(function(){
      var c=document.querySelector('#dvCount'); c.value='8'; c.dispatchEvent(new Event('input',{bubbles:true})); c.dispatchEvent(new Event('change',{bubbles:true})); return 1;
    })()`); await sleep(160);
    const free = await ev(`(function(){
      return { mode:(document.querySelector('#dvModeUse')||{}).textContent||'', n:XZ.data.xinxun.divCount,
               val:document.querySelector('#dvCount').value,
               fixedOn:!!document.querySelector('#dvCountMode [data-m="fixed"].on'),
               cHidden:document.querySelector('#dvCountSet').hidden,
               rHidden:document.querySelector('#dvRangeSet').hidden };
    })()`);
    ok('自由填 8 张：说明句与存档跟着走、仍停在固定张数态',
      free.mode === '抽 8 张 · 每张给一段牌意' && free.n === 8 && free.val === '8' &&
      free.fixedOn && !free.cHidden && free.rHidden, JSON.stringify(free));
    await ev(`(function(){document.querySelector('#dvCountInc').click();return 1;})()`); await sleep(120);
    ok('步进 ＋ 把 8 张加到 9 张', (await ev(`document.querySelector('#dvCount').value`)) === '9' && (await ev(`XZ.data.xinxun.divCount`)) === 9);
    await ev(`(function(){document.querySelector('#dvCountDec').click();return 1;})()`); await sleep(120);
    ok('步进 − 把 9 张减回 8 张', (await ev(`document.querySelector('#dvCount').value`)) === '8');
    await ev(`(function(){
      var c=document.querySelector('#dvCount'); c.value='999'; c.dispatchEvent(new Event('change',{bubbles:true})); return 1;
    })()`); await sleep(140);
    ok('自由输入越界夹到整副牌数 78', (await ev(`document.querySelector('#dvCount').value`)) === '78' && (await ev(`XZ.data.xinxun.divCount`)) === 78);
    await ev(`(function(){
      var mn=document.querySelector('#dvRangeMin'), mx=document.querySelector('#dvRangeMax');
      mn.value='2'; mn.dispatchEvent(new Event('change',{bubbles:true}));
      mx.value='5'; mx.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#dvCountMode [data-m="rand"]').click(); return 1;
    })()`); await sleep(160);
    const rangeOn = await ev(`(function(){
      var mn=document.querySelector('#dvRangeMin'), mx=document.querySelector('#dvRangeMax'), c=document.querySelector('#dvCount');
      return { mode:(document.querySelector('#dvModeUse')||{}).textContent||'',
               cHidden:document.querySelector('#dvCountSet').hidden,
               rHidden:document.querySelector('#dvRangeSet').hidden,
               countDisabled:c.disabled, minDisabled:mn.disabled, maxDisabled:mx.disabled,
               randOn:!!document.querySelector('#dvCountMode [data-m="rand"].on'),
               fixedOn:!!document.querySelector('#dvCountMode [data-m="fixed"].on'),
               meta:(document.querySelector('#dvSetupMeta')||{}).textContent||'',
               r:XZ.data.xinxun.divRange };
    })()`);
    ok('切到随机区间 2~5：说明句/卡头改随机、固定张数整块收掉、区间可填',
      rangeOn.mode === '每次在 2~5 张里随机抽 · 每张给一段牌意' &&
      rangeOn.cHidden && !rangeOn.rHidden && rangeOn.randOn && !rangeOn.fixedOn &&
      rangeOn.countDisabled && !rangeOn.minDisabled && !rangeOn.maxDisabled &&
      /随机 2~5 张/.test(rangeOn.meta) && rangeOn.r && rangeOn.r.on && rangeOn.r.min === 2 && rangeOn.r.max === 5,
      JSON.stringify(rangeOn));
    await ev(`(function(){document.querySelector('#dvWho [data-w="ta"]').click();return 1;})()`); await sleep(140);
    ok('让 TA 抽 + 随机区间：说明句写明每次在 2~5 张里随机',
      (await ev(`(document.querySelector('#dvModeUse')||{}).textContent||''`)) === 'TA 来洗牌、抽牌 · 每次在 2~5 张里随机 · 抽完直接发进聊天');
    await ev(`(function(){
      document.querySelector('#dvWho [data-w="me"]').click();
      document.querySelector('#dvCountMode [data-m="fixed"]').click();
      var c=document.querySelector('#dvCount'); c.value='1'; c.dispatchEvent(new Event('change',{bubbles:true}));
      return 1;
    })()`); await sleep(180);
    ok('切回固定张数并不露区间：1 张', (await ev(`(document.querySelector('#dvModeUse')||{}).textContent||''`)) === '抽 1 张 · 就这一张说的' &&
      await ev(`document.querySelector('#dvRangeSet').hidden && !document.querySelector('#dvCountSet').hidden`));

    const fit430 = await ev(`(function(){
      function r(sel){var e=document.querySelector(sel); if(!e) return null; var b=e.getBoundingClientRect(); return {l:Math.round(b.left), r:Math.round(b.right), w:Math.round(b.width), t:Math.round(b.top), b:Math.round(b.bottom)};}
      var s=r('.dv-setup'), st=r('#dvStart'), who=r('#dvWho'), t1=r('#dvDecks .dv-deck-opt'), t2=r('#dvDecks .dv-deck-opt:nth-child(2)');
      return {vw:innerWidth, vh:innerHeight, s:s, st:st, who:who, t1:t1, t2:t2};
    })()`);
    ok('430 宽：起卦卡不出页、主按钮与瓦片不出卡',
      fit430.s.l >= 0 && fit430.s.r <= fit430.vw && fit430.st.l >= fit430.s.l && fit430.st.r <= fit430.s.r &&
      Math.abs(fit430.t1.t - fit430.t2.t) <= 1 && fit430.t2.r <= fit430.s.r, JSON.stringify(fit430));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await sleep(350);
    const fit320 = await ev(`(function(){
      var pg=document.querySelector('.dv-page');
      var s=document.querySelector('.dv-setup').getBoundingClientRect();
      var out=0; [].forEach.call(document.querySelectorAll('#dvSetupBody *'), function(e){ var r=e.getBoundingClientRect(); if(r.width>0 && (r.left<-1 || r.right>innerWidth+1)) out++; });
      var st=document.querySelector('#dvStart').getBoundingClientRect();
      var sh=pg.scrollHeight, ch=pg.clientHeight;
      pg.scrollTop = sh;
      var top=pg.scrollTop;
      var foot=document.querySelector('#dvFoot').getBoundingClientRect();
      return {vw:innerWidth, sl:Math.round(s.left), sr:Math.round(s.right), out:out, sw:Math.round(st.width), ssw:Math.round(s.width), sh:sh, ch:ch, top:top, footBottom:Math.round(foot.bottom), vh:innerHeight};
    })()`);
    ok('320 宽：起卦卡与控件不横溢', fit320.sl >= 0 && fit320.sr <= fit320.vw && fit320.out === 0 && fit320.sw < fit320.ssw, JSON.stringify(fit320));
    ok('320×568：卡片比屏高时整页可滚到脚注（不被裁死）',
      fit320.sh > fit320.ch && fit320.top > 0 && fit320.footBottom <= fit320.vh + 1, JSON.stringify(fit320));
    await ev(`document.querySelector('.dv-page').scrollTop=0; 1`);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true }); await sleep(300);

    console.log('\n[C] 点通栏「开始抽牌」→ 洗牌 → 挑牌');
    await ev(`(function(){document.querySelector('#dvStart').click();return 1;})()`);
    await sleep(180);
    ok('点 #dvStart 真开洗牌（.dv-back.busy）', await ev(`!!document.querySelector('.dv-back.busy')`));
    for (let i = 0; i < 50 && !(await ev(`!!document.querySelector('.dv-slot')`)); i++) await sleep(100);
    const pick = await ev(`(function(){
      var a=document.querySelectorAll('.dv-slot'); var tops={};
      for(var i=0;i<a.length;i++){tops[Math.round(a[i].getBoundingClientRect().top)]=1;}
      var d0=a[0]&&a[0].querySelector('.dv-deal');
      return { n:a.length, rows:Object.keys(tops).length,
        tf:d0?getComputedStyle(d0).transform:'', stage:document.querySelector('.dv-page').getAttribute('data-dv-stage'),
        overflow:(function(){var out=0;[].forEach.call(a,function(e){var r=e.getBoundingClientRect();if(r.left<-1||r.right>innerWidth+1)out++;});return out;})() };
    })()`);
    ok('挑牌 12 张 3 行不出页', pick.n === 12 && pick.rows === 3 && pick.overflow === 0 && pick.stage === 'pick', JSON.stringify(pick));
    ok('挑牌屏把起卦卡与今日牌整块收起（各屏独立）',
      await ev(`(function(){var s=document.querySelector('#dvSetup'),t=document.querySelector('#dvToday'),st=document.querySelector('.dv-stage');return getComputedStyle(s).display==='none' && getComputedStyle(t).display==='none' && getComputedStyle(st).display!=='none';})()`));
    ok('牌背倾角挂在 .dv-deal 上（不碰槽位矩形）', pick.tf && pick.tf !== 'none' && /matrix\(/.test(pick.tf), pick.tf);

    console.log('\n[D] 点一张 → 结果页读数纸与 2×2 动作');
    await ev(`(function(){document.querySelectorAll('.dv-slot')[0].click();return 1;})()`);
    for (let i = 0; i < 80 && !(await ev(`!!document.querySelector('.dv-face')`)); i++) await sleep(100);
    await sleep(500);
    const res = await ev(`(function(){
      var f=document.querySelector('.dv-face.is-text'), acts=document.querySelector('.dv-acts');
      var ab=acts?getComputedStyle(acts):null, fb=f?getComputedStyle(f):null;
      return { face:!!f, radius:fb?fb.borderRadius:'',
        dish:ab?ab.display:'', cols:ab?ab.gridTemplateColumns:'',
        btns:acts?[].map.call(acts.querySelectorAll('button'),function(b){return b.dataset.a+':'+b.textContent.trim();}):[],
        stage:document.querySelector('.dv-page').getAttribute('data-dv-stage') };
    })()`);
    ok('结果读数纸 20px 圆角、阶段 result', res.face && res.radius === '20px' && res.stage === 'result', JSON.stringify({ r: res.radius, s: res.stage }));
    ok('结果页起卦卡收起、下方有「改设置」回起卦屏',
      await ev(`(function(){var s=document.querySelector('#dvSetup'),b=document.querySelector('[data-a="setup"]');return getComputedStyle(s).display==='none' && !!b && /改设置/.test(b.textContent||'');})()`));
    ok('主作（记进聊天）与次作（ghost）视觉不同档',
      await ev(`(function(){var p=document.querySelector('.dv-acts .pbtn:not(.ghost)'), g=document.querySelector('.dv-acts .pbtn.ghost'); if(!p||!g)return false; var a=getComputedStyle(p), b=getComputedStyle(g); return a.backgroundImage!==b.backgroundImage || a.boxShadow!==b.boxShadow;})()`));
    ok('动作条 2×2：再抽一张／记进聊天 先，复制牌意／导出文本 后',
      res.dish === 'grid' && res.cols.split(' ').length === 2 &&
      JSON.stringify(res.btns) === JSON.stringify(['again:再抽一张', 'keep:记进聊天', 'copy:复制牌意', 'export:导出文本']),
      JSON.stringify(res.btns));

    console.log('\n[E] 今日牌标签与夜间选中态');
    await ev(`(function(){
      var cid=XZ.contactId(); var s=XZ.xinxunOf?XZ.xinxunOf(cid):XZ.data.xinxunByCid[cid];
      s.divToday={ day:new Date(Date.now()-86400000).toDateString(), deck:'tarot', by:'me', q:'',
        cards:[{deck:'tarot',i:'t00',name:'愚人',u:false,kw:'新开始',text:'先迈出去'}] };
      XZ.touch(); return 1;
    })()`); await sleep(300);
    ok('结果屏不显示今日牌卡（各屏独立）',
      await ev(`(function(){var t=document.querySelector('#dvToday');return getComputedStyle(t).display==='none' && t.innerHTML==='';})()`));
    await ev(`(function(){document.querySelector('[data-a="setup"]').click();return 1;})()`); await sleep(360);
    ok('点「改设置」回起卦屏、今日牌卡重新出现',
      await ev(`(function(){var s=document.querySelector('#dvSetup'),t=document.querySelector('#dvToday .dv-today-lab');return getComputedStyle(s).display!=='none' && !!t;})()`));
    const today = await ev(`(function(){
      var t=document.querySelector('#dvToday .dv-today-lab');
      if(!t) return { none:true };
      var cs=getComputedStyle(t);
      return { bg:cs.backgroundColor, radius:cs.borderRadius, fs:parseFloat(cs.fontSize), lab:t.textContent };
    })()`);
    ok('今日牌标签是小胶囊（非透明底、圆角 999、字号 ≥11）',
      !today.none && today.bg !== 'rgba(0, 0, 0, 0)' && /999px|9990px/.test(today.radius) && today.fs >= 11 && /的牌/.test(today.lab), JSON.stringify(today));
    await ev(`document.documentElement.dataset.theme='night'; 1`); await sleep(300);
    const night = await ev(`(function(){
      var on=document.querySelector('#dvDecks .dv-deck-opt.on'), off=document.querySelector('#dvDecks .dv-deck-opt:not(.on)');
      var wOn=document.querySelector('#dvWho button.on'), wOff=document.querySelector('#dvWho button:not(.on)');
      var g=function(e){var cs=getComputedStyle(e);return {bg:cs.backgroundColor,bc:cs.borderTopColor,color:cs.color};};
      return { dOn:g(on), dOff:g(off), wOn:g(wOn), wOff:g(wOff),
        cardBg:getComputedStyle(document.querySelector('.dv-setup')).backgroundColor };
    })()`);
    ok('夜间：选中瓦片比未选亮一档、描边更实（不再照白天 --paper 反转）',
      night.dOn.bg !== night.dOff.bg && /rgba\(255, 255, 255, 0\.15\)/.test(night.dOn.bg), JSON.stringify(night));
    ok('夜间：谁来抽选中/未选可分辨、字仍亮色', night.wOn.bg !== night.wOff.bg && /238/.test(night.wOn.color), JSON.stringify(night.wOn));
    await ev(`delete document.documentElement.dataset.theme; 1`); await sleep(200);

    console.log('\n[E2] 七张结果：牌签折行、整页不横向溢出');
    await ev(`(function(){
      var c=document.querySelector('#dvCount'); c.value='7'; c.dispatchEvent(new Event('change',{bubbles:true}));
      return 1;
    })()`); await sleep(160);
    await ev(`(function(){document.querySelector('#dvStart').click();return 1;})()`);
    for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll('.dv-slot').length >= 7`)); i++) await sleep(100);
    for (let i = 0; i < 7; i++) {
      await ev(`(function(){var s=document.querySelectorAll('.dv-slot')[${i}]; if(s) s.click(); return 1;})()`);
      await sleep(120);
    }
    for (let i = 0; i < 80 && !(await ev(`!!document.querySelector('.dv-reading')`)); i++) await sleep(100);
    await sleep(450);
    const many = await ev(`(function(){
      var rd=document.querySelector('.dv-reading'), hand=document.querySelector('.dv-reading .dv-hand');
      var st=document.querySelector('.dv-stage'), pg=document.querySelector('.dv-page');
      if(!rd||!hand) return { missing:true };
      var rb=rd.getBoundingClientRect(), hb=hand.getBoundingClientRect();
      var minis=[].map.call(hand.querySelectorAll('.dv-mini'),function(e){
        var r=e.getBoundingClientRect(); return {l:r.left,r:r.right,t:Math.round(r.top)};
      });
      var tops={}; minis.forEach(function(m){ tops[m.t]=1; });
      var out=minis.filter(function(m){ return m.l < rb.left-1 || m.r > rb.right+1; }).length;
      var stBefore=st.scrollLeft; st.scrollLeft=600; var stAfter=st.scrollLeft; st.scrollLeft=0;
      return { n:minis.length, rows:Object.keys(tops).length,
        wrap:getComputedStyle(hand).flexWrap,
        out:out, rdRight:Math.round(rb.right), vw:innerWidth,
        docSW:document.documentElement.scrollWidth, docCW:document.documentElement.clientWidth,
        stSW:st.scrollWidth, stCW:st.clientWidth, stScroll:stAfter, stBefore:stBefore,
        pageSW:pg.scrollWidth, pageCW:pg.clientWidth };
    })()`);
    ok('七张结果：七枚牌签都在读数纸内、排成多行（flex-wrap:wrap）',
      !many.missing && many.n === 7 && many.rows > 1 && many.wrap === 'wrap' && many.out === 0 &&
      many.rdRight <= many.vw + 1, JSON.stringify(many));
    ok('七张结果：舞台与文档都不横向溢出、拖不动',
      many.stSW <= many.stCW + 1 && many.stScroll === 0 &&
      many.docSW <= many.docCW + 1 && many.pageSW <= many.pageCW + 1, JSON.stringify(many));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await sleep(400);
    const many320 = await ev(`(function(){
      var rd=document.querySelector('.dv-reading'), st=document.querySelector('.dv-stage');
      if(!rd) return { missing:true };
      var rb=rd.getBoundingClientRect();
      var out=0; [].forEach.call(rd.querySelectorAll('.dv-mini'),function(e){var r=e.getBoundingClientRect(); if(r.left<rb.left-1 || r.right>rb.right+1) out++;});
      return { out:out, rdL:Math.round(rb.left), rdR:Math.round(rb.right), vw:innerWidth,
        stSW:st.scrollWidth, stCW:st.clientWidth,
        docSW:document.documentElement.scrollWidth, docCW:document.documentElement.clientWidth };
    })()`);
    ok('320 宽七张结果：牌签仍在纸内、无横向溢出',
      !many320.missing && many320.out === 0 && many320.rdL >= -1 && many320.rdR <= many320.vw + 1 &&
      many320.stSW <= many320.stCW + 1 && many320.docSW <= many320.docCW + 1, JSON.stringify(many320));
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true }); await sleep(300);

    console.log('\n[F] 收尾');
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();

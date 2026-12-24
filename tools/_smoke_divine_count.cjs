/* ===========================================================
   _smoke_divine_count.cjs — 占卜：自由张数 · 随机张数区间 · 四屏独立（2026-12-23 v492）
   用户：「输入文案的地方功能还能缩略起来。而且抽牌页面也不是独立。反而全部挤在
          同一个里面。也不能自由设置要抽多少张牌？也不能随机设置一个区间，
          让联系人抽牌」。
   量：
     A 源码：无折叠卡头；#dvCount / #dvRangeOn / #dvRangeMin / #dvRangeMax；
       rollDrawCount + deckMax + divRange；divine.js 不再把张数夹在 1~3；
       英译随机区间词条；CSS v492。
     B 运行期（430×920）：
       自由填 14 张（超过旧的 1~3 上限，也超过 12 张牌桌）→ 牌桌 14 槽可挑；
       越界 999 夹到 78；换雷诺曼夹到 40；随机区间 X~Y 落盘；
       固定 6 张手挑 6 张不重复；随机区间用可注入随机数验证两端（2 与 5）；
       让 TA 抽 + 随机区间 1~3（随机数 0.999）→ TA 抽 3 张进聊天；
       刷新后张数与随机区间回显；320 宽不横溢；零异常。
   跑法：node tools/_smoke_divine_count.cjs （自起 8837）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8837;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-divine-count-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const vxiSrc = fs.readFileSync(path.join(ROOT, 'js/view-xinxun.js'), 'utf8');
const divSrc = fs.readFileSync(path.join(ROOT, 'js/divine.js'), 'utf8');
const enSrc = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

console.log('[A] 源码');
ok('起卦卡头静态、不再折叠（无 #dvSetupToggle / .dv-setup-arw / fold 类）',
  !/id="dvSetupToggle"/.test(vxiSrc) && !/class="dv-setup-arw"/.test(vxiSrc) &&
  !/dv-setup--fold'/.test(vxiSrc) && /<div class="dv-setup-hd">/.test(vxiSrc));
ok('张数两态接线：#dvCount/#dvCountMode/#dvRangeMin/#dvRangeMax（无旧胶囊/勾选框）',
  /id="dvCount"/.test(vxiSrc) && /id="dvCountMode"/.test(vxiSrc) &&
  /id="dvRangeMin"/.test(vxiSrc) && /id="dvRangeMax"/.test(vxiSrc) &&
  /id="dvCountSet"/.test(vxiSrc) && /id="dvRangeSet"/.test(vxiSrc) &&
  !/id="dvCounts"/.test(vxiSrc) && !/id="dvRangeOn"/.test(vxiSrc) &&
  /function rollDrawCount/.test(vxiSrc) && /function deckMax/.test(vxiSrc) &&
  /divRange/.test(vxiSrc));
ok('返回层级与随机结果标注接线（begin BackIntercept / randText / 历史 dvhist-rand）',
  /XZ\.backIntercept = myBack/.test(vxiSrc) && /if \(phase !== 'form'\)/.test(vxiSrc) &&
  /function randText/.test(vxiSrc) && /class="dv-rand"/.test(vxiSrc) &&
  /dvhist-rand/.test(vxiSrc) && /再随机一手/.test(vxiSrc));
ok('CSS v493：两态张数控件 / 随机结果标注 / 历史随机标签',
  /v493 · 占卜收尾/.test(cssSrc) &&
  /\.dv-page \.dv-setup \.dv-countmode\{/.test(cssSrc) &&
  /\.dv-page \.dv-rand\{/.test(cssSrc) && /\.dvhist-rand\{/.test(cssSrc));
ok('抽牌按 rollDrawCount 定张数、牌桌槽位随张数扩展（spreadSize = max(12, n)）',
  /drawTarget = rollDrawCount\(\)/.test(vxiSrc) &&
  /spreadSize = Math\.max\(SPREAD_MIN, drawTarget\)/.test(vxiSrc) &&
  /for \(var i = 0; i < spreadSize; i\+\+\)/.test(vxiSrc));
ok('四屏独立：起卦卡与今日牌在 wash/pick/result 收起',
  /data-dv-stage="wash"\] #dvSetup/.test(cssSrc) &&
  /data-dv-stage="pick"\] #dvSetup/.test(cssSrc) &&
  /data-dv-stage="result"\] #dvSetup/.test(cssSrc) &&
  /data-dv-stage="result"\] #dvToday/.test(cssSrc) &&
  /\.dv-page \.dv-stage \.dv-tosetup\{/.test(cssSrc));
ok('divine.js 的张数上限改成整副牌数（不再 Math.min(3, …)）',
  /Math\.min\(pile\.length, parseInt\(n, 10\)/.test(divSrc) &&
  !/Math\.min\(3, parseInt\(n, 10\)/.test(divSrc));
ok('英译补随机区间/两态张数/随机结果词条',
  /'随机区间': 'Random range'/.test(enSrc) &&
  /'固定张数': 'Fixed'/.test(enSrc) &&
  /\/\^随机 \(\\d\+\)~\(\\d\+\) 张\$/.test(enSrc) &&
  /\/\^随机 \(\\d\+\)~\(\\d\+\) 张 · 实际抽到 \(\\d\+\) 张\$/.test(enSrc) &&
  /\/\^每次在 \(\\d\+\)~\(\\d\+\) 张里随机抽/.test(enSrc));
ok('CSS v492：自由张数/随机区间/结果页改设置',
  /v492 · 占卜：四屏独立/.test(cssSrc) &&
  /\.dv-page \.dv-setup \.dv-count-in\{/.test(cssSrc) &&
  /\.dv-page \.dv-setup \.dv-range-in\{/.test(cssSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const clickSel = sel => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(e) e.click(); return !!e;})()`);
    const setVal = async (sel, v, evt) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(evt || 'change')},{bubbles:true})); return 1;})()`);
    const boot = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/home' });
      for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ&&document.querySelector("#chatList"))')) break; await sleep(150); }
      await ev(`location.hash='#/divine'; 1`);
      for (let i = 0; i < 80; i++) { if (await has('#dvStart')) break; await sleep(150); }
      for (let i = 0; i < 50; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(200);
      }
      await ev(`(function(){var a=document.querySelectorAll('.hello'); for(var i=0;i<a.length;i++) a[i].remove(); var q=document.querySelector('.confirm [data-r="off"]'); if(q) q.click(); return 1;})()`);
      for (let i = 0; i < 20; i++) { const d = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`); if (!d) break; await sleep(120); }
      await sleep(350);
    };
    const waitPick = async (n) => {
      for (let i = 0; i < 60 && !(await has('.dv-slot')); i++) await sleep(100);
      await sleep(250);
      return ev(`document.querySelectorAll('.dv-slot').length`);
    };
    const waitResult = async (multi) => {
      const sel = multi ? '.dv-hand' : '.dv-face';
      for (let i = 0; i < 100 && !(await has(sel)); i++) await sleep(100);
      await sleep(300);
    };
    const backForm = async () => {
      if (await has('[data-a="setup"]')) await clickSel('[data-a="setup"]');
      else if (await has('.dv-abort')) await clickSel('.dv-abort');
      await sleep(280);
    };

    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await boot();
    await ev(`localStorage.clear(); 1`);
    await boot();

    console.log('\n[B] 起卦屏：自由张数 + 随机区间');
    const init = await ev(`(function(){
      var c=document.querySelector('#dvCount'), mode=document.querySelector('#dvCountMode'),
          mn=document.querySelector('#dvRangeMin'), mx=document.querySelector('#dvRangeMax');
      return { max:c.max, v:c.value,
               fixedOn:!!document.querySelector('#dvCountMode [data-m="fixed"].on'),
               randOn:!!document.querySelector('#dvCountMode [data-m="rand"].on'),
               cHidden:document.querySelector('#dvCountSet').hidden,
               rHidden:document.querySelector('#dvRangeSet').hidden,
               mnD:mn.disabled, mxD:mx.disabled,
               noFold:!document.querySelector('#dvSetupToggle') && !document.querySelector('.dv-setup-arw'),
               setupDisp:getComputedStyle(document.querySelector('#dvSetup')).display };
    })()`);
    ok('起卦屏摊开可写（无折叠）、固定张数 1~78、区间默认藏着',
      init.noFold && init.setupDisp !== 'none' && init.max === '78' && init.v === '1' &&
      init.fixedOn && !init.randOn && !init.cHidden && init.rHidden && init.mnD && init.mxD,
      JSON.stringify(init));
    ok('drawDivineN 自由张数：10 张不重复、78 张抽满整副',
      await ev(`(function(){
        var a=XZ.drawDivineN('tarot',10), b=XZ.drawDivineN('tarot',78);
        return a.length===10 && new Set(a.map(function(c){return c.i;})).size===10 && b.length===78 && new Set(b.map(function(c){return c.i;})).size===78;
      })()`));

    console.log('\n[C] 自由填 14 张：超过 1~3 上限、牌桌铺 14 槽');
    await setVal('#dvCount', 14);
    await sleep(180);
    const c14 = await ev(`(function(){return {mode:(document.querySelector('#dvModeUse')||{}).textContent||'', n:XZ.data.xinxun.divCount, val:document.querySelector('#dvCount').value};})()`);
    ok('填 14 张：说明句与存档跟着走', c14.mode === '抽 14 张 · 每张给一段牌意' && c14.n === 14 && c14.val === '14', JSON.stringify(c14));
    await clickSel('#dvStart');
    const n14 = await waitPick();
    ok('牌桌为 14 张铺出 14 个牌位（.dv-pile.many）', n14 === 14 && await has('.dv-pile.many'), 'n=' + n14);
    ok('挑牌计数写「挑 14 张」', /挑 14 张/.test(await ev(`(document.querySelector('.dv-pick-n')||{}).textContent||''`)));
    await backForm();
    ok('「不抽了」回起卦屏、起卦卡重新可见', await ev(`getComputedStyle(document.querySelector('#dvSetup')).display!=='none'`));

    console.log('\n[D] 越界与换牌副夹值');
    await setVal('#dvCount', 999);
    await sleep(160);
    ok('填 999 夹到塔罗 78 张', (await ev(`document.querySelector('#dvCount').value`)) === '78' &&
      (await ev(`(document.querySelector('#dvModeUse')||{}).textContent||''`)) === '抽 78 张 · 每张给一段牌意');
    await ev(`document.querySelector('#dvDecks [data-d="lenormand"]').click(); 1`);
    await sleep(220);
    ok('换雷诺曼：张数跟着夹到 40、输入上限变 40',
      (await ev(`document.querySelector('#dvCount').value`)) === '40' &&
      (await ev(`document.querySelector('#dvCount').max`)) === '40' &&
      (await ev(`(document.querySelector('#dvModeUse')||{}).textContent||''`)) === '抽 40 张 · 每张给一段牌意');
    await ev(`document.querySelector('#dvDecks [data-d="tarot"]').click(); 1`);
    await sleep(180);
    await setVal('#dvCount', 6);
    await sleep(150);

    console.log('\n[E] 固定 6 张手挑：结果 6 张互不重复');
    await clickSel('#dvStart');
    const n6 = await waitPick();
    ok('6 张时仍铺满 12 个牌位（可挑选）', n6 === 12, 'n=' + n6);
    for (let i = 0; i < 6; i++) {
      await ev(`(function(){var a=document.querySelectorAll('.dv-slot'); if(a[${i}]) a[${i}].click(); return 1;})()`);
      await sleep(90);
    }
    await waitResult(true);
    const r6 = await ev(`(function(){
      var d=XZ.data.xinxun.divine, names=(d.cards||[]).map(function(c){return c.i;});
      return { n:names.length, uniq:new Set(names).size, mini:document.querySelectorAll('.dv-hand .dv-mini').length,
               li:document.querySelectorAll('.dv-read li').length,
               cap:(document.querySelector('.dv-reading .cap')||{}).textContent||'' };
    })()`);
    ok('结果页 6 张、牌意 6 行、牌面小签 6 枚、互不重复',
      r6.n === 6 && r6.uniq === 6 && r6.mini === 6 && r6.li === 6 && /6 张/.test(r6.cap), JSON.stringify(r6));
    ok('固定张数的一手不挂随机标注（没有 .dv-rand、存档无 rand）',
      await ev(`(function(){return !document.querySelector('.dv-rand') && !XZ.data.xinxun.divine.rand;})()`));

    console.log('\n[F] 随机张数区间：落盘、两端与让 TA 抽');
    await backForm();
    await setVal('#dvRangeMin', 2);
    await setVal('#dvRangeMax', 5);
    await ev(`(function(){document.querySelector('#dvCountMode [data-m="rand"]').click();return 1;})()`);
    await sleep(180);
    const rng = await ev(`(function(){var c=document.querySelector('#dvCount'),mn=document.querySelector('#dvRangeMin'),mx=document.querySelector('#dvRangeMax');return {r:XZ.data.xinxun.divRange, cD:c.disabled, mnD:mn.disabled, mxD:mx.disabled, cHidden:document.querySelector('#dvCountSet').hidden, rHidden:document.querySelector('#dvRangeSet').hidden, randOn:!!document.querySelector('#dvCountMode [data-m="rand"].on'), mode:(document.querySelector('#dvModeUse')||{}).textContent||''};})()`);
    ok('切到随机区间 2~5 落盘：固定张数整块收起、区间可填、说明句改随机',
      rng.r && rng.r.on && rng.r.min === 2 && rng.r.max === 5 && rng.cD && !rng.mnD && !rng.mxD &&
      rng.cHidden && !rng.rHidden && rng.randOn &&
      rng.mode === '每次在 2~5 张里随机抽 · 每张给一段牌意', JSON.stringify(rng));

    /* 随机数 0.999 → 掷到上沿 5 张；随机数 0 → 掷到下沿 2 张 */
    await ev(`window.__rnd = Math.random; Math.random = function(){ return 0.999; }; 1`);
    await clickSel('#dvStart');
    await waitPick();
    const hi = await ev(`(document.querySelector('.dv-pick-n')||{}).textContent||''`);
    ok('随机数 0.999：区间 2~5 掷到 5 张（牌桌提示挑 5 张）', /挑 5 张/.test(hi), hi);
    await backForm();
    await ev(`Math.random = function(){ return 0; }; 1`);
    await clickSel('#dvStart');
    await waitPick();
    const lo = await ev(`(document.querySelector('.dv-pick-n')||{}).textContent||''`);
    ok('随机数 0：区间 2~5 掷到下沿 2 张', /挑 2 张/.test(lo), lo);
    await backForm();
    await ev(`Math.random = window.__rnd; delete window.__rnd; 1`);

    /* 让 TA 抽 + 随机区间 1~3 → 随机数 0.999 时 TA 抽 3 张并直接发进聊天 */
    await setVal('#dvRangeMin', 1);
    await setVal('#dvRangeMax', 3);
    await ev(`(function(){document.querySelector('#dvWho [data-w="ta"]').click();return 1;})()`);
    await sleep(180);
    ok('让 TA 抽 + 随机区间：说明句写明每次随机张数',
      (await ev(`(document.querySelector('#dvModeUse')||{}).textContent||''`)) === 'TA 来洗牌、抽牌 · 每次在 1~3 张里随机 · 抽完直接发进聊天');
    const beforeTa = await ev(`(function(){var m=XZ.data.chats[XZ.contactId()].msgs;return m.filter(function(x){return x.kind==='divine';}).length;})()`);
    await ev(`Math.random = function(){ return 0.999; }; 1`);
    await clickSel('#dvStart');
    await waitResult(true);
    await sleep(300);
    const ta = await ev(`(function(){
      var d=XZ.data.xinxun.divine;
      var m=XZ.data.chats[XZ.contactId()].msgs.filter(function(x){return x.kind==='divine';});
      return { n:d&&d.cards?d.cards.length:0, by:d&&d.by, chatN:m.length, lastN:m.length?m[m.length-1].divine.length:0 };
    })()`);
    ok('让 TA 随机抽 3 张：结果 3 张且当场落进聊天', ta.n === 3 && ta.by === 'ta' &&
      ta.chatN === beforeTa + 1 && ta.lastN === 3, JSON.stringify(ta));
    const taUi = await ev(`(function(){
      var note=(document.querySelector('.dv-rand')||{}).textContent||'';
      var again=(document.querySelector('[data-a="again"]')||{}).textContent||'';
      var s=(XZ.data.xinxun.sessions||[])[0]||{};
      return { note:note, again:again, rand:s.rand||null };
    })()`);
    ok('随机张数进结果抬头：「随机 1~3 张 · 实际抽到 3 张」+ 再随机一手',
      /随机 1~3 张 · 实际抽到 3 张/.test(taUi.note) && /再随机一手/.test(taUi.again) &&
      taUi.rand && taUi.rand.min === 1 && taUi.rand.max === 3, JSON.stringify(taUi));
    const copiedRand = await ev(`(function(){
      window.__dvCopied='';
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:function(t){window.__dvCopied=String(t);return Promise.resolve();}}});
      document.querySelector('[data-a="copy"]').click();
      return new Promise(function(res){ setTimeout(function(){res(window.__dvCopied||'');}, 60); });
    })()`);
    ok('复制/导出文本也写明「张数：随机 1~3 张 · 实际抽到 3 张」',
      /张数：随机 1~3 张 · 实际抽到 3 张/.test(copiedRand), copiedRand.slice(0, 160));
    await ev(`document.querySelector('[data-act="album"]').click(); 1`);
    await sleep(380);
    const histRand = await ev(`(document.querySelector('.dvhist-rand')||{}).textContent||''`);
    ok('历史记录那一手也标出「随机 1~3 张 · 实际抽到 3 张」',
      /随机 1~3 张 · 实际抽到 3 张/.test(histRand), histRand);
    await ev(`XZ.closeSheet(); 1`); await sleep(240);
    await ev(`Math.random = window.__rnd || Math.random; 1`);

    console.log('\n[G] 刷新后设置回显 + 320 窄屏不横溢');
    await boot();
    const saved = await ev(`(function(){
      var c=document.querySelector('#dvCount'), mn=document.querySelector('#dvRangeMin'), mx=document.querySelector('#dvRangeMax');
      return { v:c.value, cD:c.disabled, mode:(document.querySelector('#dvModeUse')||{}).textContent||'',
               randOn:!!document.querySelector('#dvCountMode [data-m="rand"].on'),
               fixedOn:!!document.querySelector('#dvCountMode [data-m="fixed"].on'),
               cHidden:document.querySelector('#dvCountSet').hidden,
               rHidden:document.querySelector('#dvRangeSet').hidden,
               mn:mn.value, mx:mx.value };
    })()`);
    ok('刷新后固定张数 6 与随机区间 1~3 仍在、停在随机态并回显',
      saved.v === '6' && saved.cD && saved.randOn && !saved.fixedOn &&
      saved.cHidden && !saved.rHidden && saved.mn === '1' && saved.mx === '3' &&
      /每次在 1~3 张里随机/.test(saved.mode), JSON.stringify(saved));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
    await sleep(350);
    const fit320 = await ev(`(function(){
      var pg=document.querySelector('.dv-page'), out=0;
      [].forEach.call(document.querySelectorAll('#dvSetupBody *'), function(e){ var r=e.getBoundingClientRect(); if(r.width>0 && (r.left<-1 || r.right>innerWidth+1)) out++; });
      var s=document.querySelector('#dvSetup').getBoundingClientRect();
      return { out:out, l:Math.round(s.left), r:Math.round(s.right), vw:innerWidth, sh:pg.scrollHeight, ch:pg.clientHeight };
    })()`);
    ok('320 宽：随机区间开着也不横溢、整页可滚', fit320.out === 0 && fit320.l >= 0 && fit320.r <= fit320.vw && fit320.sh > 0, JSON.stringify(fit320));

    console.log('\n[G2] 返回层级：挑牌/结果先回起卦屏，再退才回聊天页');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await sleep(280);
    await ev(`(function(){
      document.querySelector('#dvCountMode [data-m="fixed"]').click();
      var c=document.querySelector('#dvCount'); c.value='1'; c.dispatchEvent(new Event('change',{bubbles:true}));
      return 1;
    })()`); await sleep(180);
    await clickSel('#dvStart');
    await waitPick();
    ok('挑牌屏有系统返回拦截（XZ.backIntercept 非空）',
      await ev(`typeof XZ.backIntercept === 'function' && typeof XZ.backIntercept() === 'function'`));
    await ev(`document.querySelector('.topbar [data-go]').click(); 1`);
    await sleep(300);
    ok('挑牌屏点左上返回：回到起卦屏（没退出占卜页）',
      (await ev(`location.hash.indexOf('#/divine') >= 0 && document.querySelector('.dv-page').getAttribute('data-dv-stage') === 'form'`)) &&
      await ev(`document.querySelector('#dvSetup').getBoundingClientRect().height > 100 && document.querySelector('#dvAsk').getBoundingClientRect().height > 10`));
    ok('回起卦屏后返回拦截清空（下次返回才回聊天页）',
      await ev(`typeof XZ.backIntercept === 'function' && XZ.backIntercept() === null`));
    await clickSel('#dvStart');
    await waitPick();
    await ev(`(function(){document.querySelectorAll('.dv-slot')[0].click();return 1;})()`);
    await waitResult(false);
    ok('结果屏也有返回拦截',
      await ev(`typeof XZ.backIntercept() === 'function'`));
    await ev(`document.querySelector('.topbar [data-go]').click(); 1`);
    await sleep(320);
    ok('结果屏点左上返回：先回起卦屏、问句草稿仍在',
      await ev(`(function(){
        var a=document.querySelector('#dvAsk');
        return location.hash.indexOf('#/divine') >= 0 &&
          document.querySelector('.dv-page').getAttribute('data-dv-stage') === 'form' &&
          getComputedStyle(document.querySelector('#dvSetup')).display !== 'none' && a.getBoundingClientRect().height > 10;
      })()`));

    console.log('\n[H] 收尾');
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 3).map(e => String(e).slice(0, 120)));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();

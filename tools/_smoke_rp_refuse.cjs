/* ===========================================================
   _smoke_rp_refuse.cjs — 红包卡上那枚「拒收」假键（2026-12-20）
   用户：「红包没有和礼物一样的拒收功能」「假装可以拒收」。
   量七件事：
     ① 静态：core 有 rpNoRoll / rpRefuse / 三档话术、rpAutoCfg 夹 noPct+noRounds，
        view 画 [data-rpno]、点了 .is-away 把 pend 写进 payload，app 与红包背面有参数框，
        CSS 有 .rp-no / .is-away / .rp-bonus / .rp-card.is-thud / .rp-reps；
     ② 出厂与夹取：老档没有这两格 → 45% / 3 回；越界夹回；读两次不被抹；
     ③ 回复设置两框：出厂 45% / 3 回，改 35% / 2 回当场落账；
     ④ 出卡掷签：noPct=100 的自动红包卡带 no，noPct=0 的不带（反向对照）；
     ⑤ 假键第一拍：点后 600ms 键已收起、卡仍写「待领取」、钱不动；
        2.6s 后键回来、字变「还是不收」、卡下多一句哄的话；第二拍加码挂小物；
        第三拍强制收下：键消失、状态已领取、钱进我的余额、卡下留收尾话；
     ⑥ 价格分档与边界：300 元红包点一下直接收、台词换「退不了」；
        noRounds=1 一下收；我发的卡/没掷中的卡没有键；功能关闭时不掷不拒；
     ⑦ 安静期切走：到点仍照常记一拍、回来键是好的；零控制台异常。
   用法：node tools/_smoke_rp_refuse.cjs（自起 8957；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8957;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-rp-no-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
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

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const SRC = path.join(__dirname, '..');
  const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const core = readSrc('js/core.js');
  ok('core 有 rpNoRoll（出卡那一拍掷签）', /XZ\.rpNoRoll = function/.test(core));
  ok('core 有 XZ.rpRefuse', /XZ\.rpRefuse = function/.test(core));
  ok('三档话术都留着', /RP_NO_SAY = \{/.test(core) && /deaf:/.test(core) && /more:/.test(core) && /cling:/.test(core));
  ok('rpAutoCfg 夹 noPct', /noPct: isFinite\(noPct\)/.test(core));
  ok('rpAutoCfg 夹 noRounds', /noRounds: isFinite\(noRounds\)/.test(core));
  ok('rpRefuse 强制收下时钱进我的余额＋回执', /p\.forced = true/.test(core) &&
    /XZ\.rpWalletAdd\('my', fen, cid\)/.test(core) && /红包到账，余额 \+/.test(core));
  ok('贵价不哄、直接收', /fen >= 20000 \? 1 : cfg\.noRounds/.test(core) && /RP_NO_END_PRICE = \[/.test(core));
  ok('加码池在且按回数递进', /RP_NO_BONUS = \[/.test(core) && /kind = n === 1 \? 'deaf'/.test(core));
  const cx = readSrc('js/view-chuanxun.js');
  ok('自动红包出卡时掷签', /if \(XZ\.rpNoRoll && XZ\.rpNoRoll\(cid\)\) rpP\.no = \{ n: 0 \}/.test(cx));
  ok('view 画 [data-rpno]', /data-rpno=/.test(cx));
  ok('view 按 rp.no.pend 渲染收起态（不是靠 classList 硬加）', /rpNoPend \? ' is-away'/.test(cx));
  ok('view 点后把 pend 写进 payload 再重画', /m\.rp\.no\.pend = 1;[\s\S]{0,120}XZ\.touch\(\)/.test(cx));
  ok('view 键挡在整卡领取前面（stopPropagation）', /if \(noBtn\)[\s\S]{0,160}stopPropagation/.test(cx));
  ok('长按退回忽略拒收键上的按压', /closest\('\[data-rpno\]'\)\) return null/.test(cx));
  ok('红包背面设置两框', /id="rpNoPct"/.test(cx) && /id="rpNoRounds"/.test(cx) && /rpAutoCfg\(\)\.noPct/.test(cx));
  const app = readSrc('js/app.js');
  ok('回复设置面板两框', /id="stRpNo"/.test(app) && /id="stRpNoR"/.test(app));
  ok('RP_NUM 收了这两框', /stRpNo: \{ k: 'noPct'/.test(app) && /stRpNoR: \{ k: 'noRounds'/.test(app));
  ok('摘要显示小戏概率', /· 小戏 ' \+ a\.noPct \+ '%'/.test(app));
  const css = readSrc('css/muse-views.css');
  ok('CSS 有 .rp-no', /\.rp-no\{/.test(css));
  ok('CSS 有 .rp-no.is-away（透明且不接点击）', /\.rp-no\.is-away\{[^}]*pointer-events:none/.test(css));
  ok('CSS 不做位置躲避（没有 translateX 抖动）', !/\.rp-no\.is-away\{[^}]*translateX/.test(css));
  ok('CSS 有加码行、沉一下与卡下回话段', /\.rp-bonus\{/.test(css) && /\.rp-card\.is-thud\{/.test(css) &&
    /@keyframes giftThud/.test(css) && /\.rp-reps\{/.test(css) && /\.rp-rep\{/.test(css));
  ok('聊天红包容器改成竖排居中（卡下能放回话）', /\.msg\.rp\{flex-direction:column;align-items:center\}/.test(css));
  ok('CSS 有 .rp-rep 不换行覆盖保留', /\.rp-rep\{[\s\S]{0,160}white-space:pre-wrap/.test(css));
})();

(async () => {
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
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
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
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const mousePressed = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    const clearVeil = () => ev(`(function(){
      document.querySelectorAll('.hello-ok,.hello-card,.hello,#boot,.boot,.xz-upd,.confirm').forEach(function(n){
        if (n && n.parentNode) n.parentNode.removeChild(n);
      });
      return true;
    })()`);
    const clickAt = async (expr) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        await clearVeil();
        const has = await ev(`(function(){ var n=${expr}; if(!n) return false; n.scrollIntoView({block:'center'}); return true; })()`);
        if (!has) return false;
        await sleep(attempt ? 460 : 260);
        const p = await ev(`(function(){ var n=${expr}; if(!n) return null; var r=n.getBoundingClientRect();
          return { x:r.left+r.width/2, y:r.top+r.height/2,
                   inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; })()`);
        if (!p || !p.inside) continue;
        const hit = await ev(`(function(){ var n=${expr}; var r=n.getBoundingClientRect();
          var e=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
          return e && (e === n || n.contains(e)) ? true : (e ? (e.tagName + '.' + String(e.className)) : 'null'); })()`);
        if (hit !== true) { console.log('  (点击被挡：' + hit + ')'); continue; }
        await mousePressed(p.x, p.y);
        await mouseReleased(p.x, p.y);
        return true;
      }
      return false;
    };
    const stubRand = (v) => ev(`(function(){if(!window.__mrReal)window.__mrReal=Math.random;Math.random=function(){return ${v};};return true;})()`);
    const restoreRand = () => ev(`(function(){if(window.__mrReal){Math.random=window.__mrReal;window.__mrReal=null;}return true;})()`);

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'rpno' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(120);
    }
    await ev(`(function(){
      try{ XZ.closeSheet(); }catch(e){}
      ['.hello-ok','.hello-card','.hello','#boot','.boot','.confirm'].forEach(function(s){
        document.querySelectorAll(s).forEach(function(n){ if (n && n.parentNode) n.parentNode.removeChild(n); });
      });
      return true;
    })()`);
    await sleep(200);
    await ev(`XZ.go('chuanxun')`);
    await sleep(600);
    const cid = await ev(`XZ.contactId()`);
    ok('落到聊天页且有当前联系人', !!cid, String(cid));

    console.log('\n[1] 出厂与夹取：老档 → 45% / 3 回；越界夹回；读两次不被抹');
    const c1 = await ev(`(function(){
      delete XZ.settingsOf(XZ.contactId()).rpAuto;
      var a = XZ.rpAutoCfg();
      return { noPct:a.noPct, noRounds:a.noRounds, pct:a.pct, daily:a.daily, coverPct:a.coverPct };
    })()`);
    ok('老档没有这两格 → 45% / 3 回', c1.noPct === 45 && c1.noRounds === 3, JSON.stringify(c1));
    const c2 = await ev(`(function(){
      XZ.rpAutoCfg().noPct = 999;
      XZ.rpAutoCfg().noRounds = 9;
      XZ.save();
      var a = XZ.rpAutoCfg();
      return { noPct:a.noPct, noRounds:a.noRounds };
    })()`);
    ok('越界夹回 100 / 4', c2.noPct === 100 && c2.noRounds === 4, JSON.stringify(c2));
    const c3 = await ev(`(function(){
      XZ.rpAutoCfg().noPct = 45;
      XZ.rpAutoCfg().noRounds = 3;
      XZ.save();
      var a = XZ.rpAutoCfg(); var b = XZ.rpAutoCfg();
      return { a:a.noPct, b:b.noPct, r:a.noRounds };
    })()`);
    ok('读两次不把这两格抹回默认（settingPatch 合并没有吃掉）', c3.a === 45 && c3.b === 45 && c3.r === 3, JSON.stringify(c3));

    console.log('\n[2] 回复设置两框：出厂 45% / 3 回，改值落账');
    await ev(`XZ.openTaPanel()`);
    await sleep(420);
    const ui = await ev(`(function(){
      var r=document.querySelector('.ta-row[data-ta="rpAuto"]');
      if(!r) return null;
      var q=function(id){ var e=document.getElementById(id); return e ? e.value : null; };
      return { row:true, no:q('stRpNo'), noR:q('stRpNoR'), sum:(r.querySelector('.ta-sum')||{}).textContent||'' };
    })()`);
    ok('回复设置里有 TA 自动发红包的拒收两格，出厂 45% / 3 回、摘要写小戏 45%',
      !!ui && ui.no === '45' && ui.noR === '3' && ui.sum.indexOf('小戏 45%') >= 0, JSON.stringify(ui));
    const uiSet = await ev(`(function(){
      function setV(id,v){ var e=document.getElementById(id); e.value=String(v); e.dispatchEvent(new Event('change',{bubbles:true})); }
      setV('stRpNo', 35);
      setV('stRpNoR', 2);
      var a = XZ.rpAutoCfg();
      var r=document.querySelector('.ta-row[data-ta="rpAuto"]');
      return { no:a.noPct, noR:a.noRounds, sum:(r.querySelector('.ta-sum')||{}).textContent||'' };
    })()`);
    ok('两格改 35% / 2 回落账且摘要跟着改',
      uiSet.no === 35 && uiSet.noR === 2 && uiSet.sum.indexOf('小戏 35%') >= 0, JSON.stringify(uiSet));
    await ev(`(function(){
      function setV(id,v){ var e=document.getElementById(id); e.value=String(v); e.dispatchEvent(new Event('change',{bubbles:true})); }
      setV('stRpNo', 45);
      setV('stRpNoR', 3);
      try{ XZ.closeSheet && XZ.closeSheet(); }catch(e){}
      return true;
    })()`);
    await sleep(250);
    await ev(`XZ.go('chuanxun')`);
    await sleep(450);

    console.log('\n[3] 出卡掷签：noPct=100 带 no，noPct=0 不带（反向对照）');
    await ev(`(function(){
      var a = XZ.rpAutoCfg(); a.pct = 100; a.daily = 0; a.noPct = 100; a.noRounds = 3; XZ.save();
      return true;
    })()`);
    await stubRand(0);
    await ev(`XZ.rpAutoTry(XZ.contactId())`);
    await sleep(2400);
    const g1 = await ev(`(function(){
      var ms = XZ.chat().msgs, m = null;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].kind === 'rp' && ms[i].from === 'ta') { m = ms[i]; break; }
      if (!m) return null;
      return { id:m.id, no:!!m.rp.no, n:(m.rp.no||{}).n, status:m.rp.status,
               btn:!!document.querySelector('[data-rpno="' + m.id + '"]') };
    })()`);
    ok('掷中的卡带 no:{n:0} 且卡上有拒收键', !!g1 && g1.no === true && g1.n === 0 && g1.status === 'pending' && g1.btn === true, JSON.stringify(g1));

    await ev(`(function(){ var a=XZ.rpAutoCfg(); a.noPct=0; XZ.save(); return true; })()`);
    await ev(`XZ.rpAutoTry(XZ.contactId())`);
    await sleep(2400);
    const g2 = await ev(`(function(){
      var ms = XZ.chat().msgs, m = null;
      for (var i = ms.length - 1; i >= 0; i--)
        if (ms[i].kind === 'rp' && ms[i].from === 'ta' && ms[i].id !== ${JSON.stringify(g1 && g1.id)}) { m = ms[i]; break; }
      if (!m) return null;
      return { id:m.id, no:!!m.rp.no, btn:!!document.querySelector('[data-rpno="' + m.id + '"]') };
    })()`);
    ok('noPct=0 的卡不带 no、也没有键（这张只能点卡领）', !!g2 && g2.no === false && g2.btn === false, JSON.stringify(g2));
    await restoreRand();
    await ev(`(function(){ var a=XZ.rpAutoCfg(); a.noPct=45; a.noRounds=3; XZ.save(); return true; })()`);

    console.log('\n[4] 假键第一拍：点了就收起，卡片仍写「待领取」、钱不动');
    const g3 = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('ta', '拿着买杯热的。', { kind:'rp', rp:{ fen:520, wish:'买杯热的', status:'pending', ts:Date.now(), cover:0, no:{ n:0 } } }, cid);
      XZ.touch();
      return m.id;
    })()`);
    await sleep(600);
    const wallet0 = await ev(`XZ.rpWallet().my`);
    const btn0 = await ev(`(function(){ var b=document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]'); return b?{txt:b.textContent.trim()}:null; })()`);
    ok('待领的 TA 红包卡上摆着「拒收」', !!btn0, JSON.stringify(btn0));
    ok('第一回键上写「拒收」', !!btn0 && btn0.txt === '拒收', btn0 && btn0.txt);
    await clickAt(`document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]')`);
    await sleep(600);
    const mid = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]');
      var card = document.querySelector('[data-rp="' + ${JSON.stringify(g3)} + '"]');
      var st = card ? card.querySelector('.rp-state') : null;
      return { away: !!b && b.classList.contains('is-away'),
               dis: !!b && b.disabled,
               pend: m && m.rp.no ? m.rp.no.pend : -1,
               op: b ? getComputedStyle(b).opacity : '',
               pe: b ? getComputedStyle(b).pointerEvents : '',
               state: st ? st.textContent : '',
               n: m && m.rp.no ? m.rp.no.n : -1,
               status: m && m.rp.status,
               wallet: XZ.rpWallet().my };
    })()`);
    ok('600ms 时键已收起（no.pend=1 + .is-away + opacity 0 + 不接点击）',
       mid.pend === 1 && mid.away === true && mid.dis === true && mid.op === '0' && mid.pe === 'none',
       JSON.stringify(mid));
    ok('骗感：这时候卡还写着「待领取」', mid.state === '待领取', mid.state);
    ok('安静期不写 payload、钱还没动', mid.n === 0 && mid.status === 'pending' && mid.wallet === wallet0, JSON.stringify(mid));

    console.log('\n[5] 到点回来：键回、字变、卡下多一句；连点到上限 → 强制收下');
    await sleep(2200);
    const back1 = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]');
      var last = (m.rp.reps||[]).length ? m.rp.reps[m.rp.reps.length-1] : {};
      var repEl = document.querySelector('[data-mid="' + ${JSON.stringify(g3)} + '"] .rp-rep');
      return { has: !!b, txt: b ? b.textContent.trim() : '',
               away: b ? b.classList.contains('is-away') : null,
               pend: m.rp.no.pend || 0,
               n: m.rp.no.n, reps: (m.rp.reps||[]).length,
               last: last.text || '', kind: last.no || '',
               status: m.rp.status,
               repDom: repEl ? repEl.textContent : '',
               wallet: XZ.rpWallet().my };
    })()`);
    ok('2.8s 后键回来了（pend 清掉、不再是 is-away）',
       back1.has === true && back1.away === false && back1.pend === 0, JSON.stringify(back1));
    ok('回数 +1、卡下画出了他哄的话', back1.n === 1 && back1.reps >= 1 && back1.last.length > 0 && back1.repDom.indexOf(back1.last) >= 0, JSON.stringify(back1));
    ok('第 1 拍固定是「装没听见」（按回数递进，不是每拍重掷）', back1.kind === 'deaf', back1.kind);
    ok('键上字跟着改成「还是不收」', back1.txt === '还是不收', back1.txt);
    ok('这一拍还没收下、钱没动', back1.status === 'pending' && back1.wallet === wallet0);

    /* 第 2 下 */
    await clickAt(`document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]')`);
    await sleep(2800);
    const b2 = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]');
      var last = (m.rp.reps||[]).length ? m.rp.reps[m.rp.reps.length-1] : {};
      var bon = document.querySelector('[data-rp="' + ${JSON.stringify(g3)} + '"] .rp-bonus');
      return { txt: b ? b.textContent.trim() : '', n: m.rp.no.n, reps:(m.rp.reps||[]).length,
               kind: last.no || '', bonus: m.rp.bonus || null,
               bonusTxt: bon ? bon.textContent : '', status:m.rp.status,
               wallet: XZ.rpWallet().my };
    })()`);
    ok('第 2 下之后仍待领、字变「真的不收」', b2.status === 'pending' && b2.n === 2 && b2.txt === '真的不收', JSON.stringify(b2));
    ok('第 2 拍固定是「加码」', b2.kind === 'more', b2.kind);
    ok('「另搭一件」真搭了：payload 有 bonus、卡上有一行小物',
       !!b2.bonus && !!b2.bonus.name && b2.bonusTxt.indexOf(b2.bonus.name) >= 0, JSON.stringify(b2));
    ok('两拍都还没动钱', b2.wallet === wallet0);

    /* 第 3 下 = 上限 */
    await clickAt(`document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]')`);
    let thud = null;
    for (let i = 0; i < 18; i++) {
      await sleep(200);
      thud = await ev(`(function(){
        var card = document.querySelector('[data-rp="' + ${JSON.stringify(g3)} + '"]');
        return { thud: card ? card.classList.contains('is-thud') : null,
                 anim: card ? getComputedStyle(card).animationName : '' };
      })()`);
      if (thud && thud.thud) break;
    }
    ok('收下那一下卡片沉一下（.is-thud + giftThud 动画）',
       thud && thud.thud === true && thud.anim === 'giftThud', JSON.stringify(thud));
    await sleep(1200);
    const done = await ev(`(function(){
      var cid = XZ.contactId();
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-rpno="' + ${JSON.stringify(g3)} + '"]');
      var card = document.querySelector('[data-rp="' + ${JSON.stringify(g3)} + '"]');
      var st = card ? card.querySelector('.rp-state') : null;
      var last = (m.rp.reps||[]).length ? m.rp.reps[m.rp.reps.length-1] : {};
      var repEls = document.querySelectorAll('[data-mid="' + ${JSON.stringify(g3)} + '"] .rp-rep');
      var sys = null;
      for (var i = XZ.chat(cid).msgs.length - 1; i >= 0; i--) {
        var x = XZ.chat(cid).msgs[i];
        if (x.from === 'system' && x.text.indexOf('红包到账，余额 +') >= 0) { sys = x.text; break; }
      }
      return { has: !!b, status: m.rp.status, forced: !!m.rp.forced, n: m.rp.no.n,
               state: st ? st.textContent : '', pend: card ? card.classList.contains('pend') : null,
               opened: card ? card.classList.contains('opened') : null,
               kind: last.no || '', repDom: repEls.length,
               wallet: XZ.rpWallet(cid).my, sys: sys || '' };
    })()`);
    ok('第 3 下之后键整枚消失', done.has === false);
    ok('状态转 received 且记了 forced', done.status === 'received' && done.forced === true, JSON.stringify(done));
    ok('卡上写「已领取」、不再 pend、转 opened', done.state === '已领取' && done.pend === false && done.opened === true, JSON.stringify(done));
    ok('最后一拍是「收尾」话，卡下留着哄话', done.kind === 'end' && done.repDom >= 3, JSON.stringify(done));
    ok('钱真的进了我的余额（+520 分）', done.wallet === wallet0 + 520, wallet0 + ' -> ' + done.wallet);
    ok('补了「红包到账，余额 +…」回执', done.sys.indexOf('红包到账，余额 +') >= 0, done.sys);

    console.log('\n[6] 价格分档与边界');
    const price = await ev(`(function(){
      var cid = XZ.contactId();
      var before = XZ.rpWallet(cid).my;
      var m = XZ.push('ta', '给你。', { kind:'rp', rp:{ fen:30000, wish:'给你', status:'pending', ts:Date.now(), cover:0, no:{ n:0 } } }, cid);
      XZ.touch();
      return { id:m.id, before:before };
    })()`);
    await sleep(600);
    await clickAt(`document.querySelector('[data-rpno="' + ${JSON.stringify(price.id)} + '"]')`);
    await sleep(2800);
    const priceRes = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(price.id)}) m = x; });
      var last = (m.rp.reps||[]).length ? m.rp.reps[m.rp.reps.length-1] : {};
      return { status:m.rp.status, n:m.rp.no.n, forced:!!m.rp.forced, kind:last.no||'',
               say:last.text||'', wallet:XZ.rpWallet().my };
    })()`);
    ok('贵的（300 元）点一下就直接收下，不哄', priceRes.status === 'received' && priceRes.n === 1 && priceRes.kind === 'end', JSON.stringify(priceRes));
    ok('台词换成了「退不了」那一档', priceRes.say.indexOf('退') >= 0 || priceRes.say.indexOf('不行') >= 0, priceRes.say);
    ok('钱进我的余额（+30000 分）', priceRes.wallet === price.before + 30000, price.before + ' -> ' + priceRes.wallet);

    /* 反向：noRounds=1 → 一下就到头 */
    const one = await ev(`(function(){
      var cid = XZ.contactId();
      var a = XZ.rpAutoCfg(); a.noRounds = 1; XZ.save();
      var m = XZ.push('ta', '拿着。', { kind:'rp', rp:{ fen:100, wish:'拿着', status:'pending', ts:Date.now(), cover:0, no:{ n:0 } } }, cid);
      XZ.touch();
      return m.id;
    })()`);
    await sleep(500);
    await clickAt(`document.querySelector('[data-rpno="' + ${JSON.stringify(one)} + '"]')`);
    await sleep(2800);
    const oneRes = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(one)}) m=x; });
      return { status:m.rp.status, n:m.rp.no.n, forced:!!m.rp.forced,
               btn: !!document.querySelector('[data-rpno="' + ${JSON.stringify(one)} + '"]') };
    })()`);
    ok('noRounds=1：点一下就收下（不再哄）', oneRes.status === 'received' && oneRes.n === 1 && oneRes.forced === true, JSON.stringify(oneRes));
    ok('那一枚键也随之消失', oneRes.btn === false);

    /* 边界：我送的卡 / 没掷中的卡都没有键 */
    const edge = await ev(`(function(){
      var cid = XZ.contactId();
      var mine = XZ.push('me', '给你。', { kind:'rp', rp:{ fen:100, wish:'', status:'pending', ts:Date.now(), cover:0, no:{ n:0 } } }, cid);
      var plain = XZ.push('ta', '心意', { kind:'rp', rp:{ fen:100, wish:'心意', status:'pending', ts:Date.now(), cover:0 } }, cid);
      XZ.touch();
      return { mine:mine.id, plain:plain.id };
    })()`);
    await sleep(500);
    const edgeRes = await ev(`(function(){
      return { mineCard: !!document.querySelector('[data-rp="' + ${JSON.stringify(edge.mine)} + '"]'),
               mineBtn: !!document.querySelector('[data-rpno="' + ${JSON.stringify(edge.mine)} + '"]'),
               plainBtn: !!document.querySelector('[data-rpno="' + ${JSON.stringify(edge.plain)} + '"]') };
    })()`);
    ok('我送出的红包卡没有拒收键', edgeRes.mineCard === true && edgeRes.mineBtn === false, JSON.stringify(edgeRes));
    ok('没掷中（没有 rp.no）的卡没有拒收键', edgeRes.plainBtn === false);

    const orphan = await ev(`(function(){
      var btns = [].slice.call(document.querySelectorAll('.rp-no')), bad = [];
      btns.forEach(function(b){
        var id = b.getAttribute('data-rpno'), m = null;
        XZ.chat().msgs.forEach(function(x){ if (x.id === id) m = x; });
        if (!(m && m.from === 'ta' && m.kind === 'rp' && m.rp && (m.rp.status || 'pending') === 'pending' && m.rp.no)) bad.push(id);
      });
      return { n: btns.length, bad: bad };
    })()`);
    ok('页面上没有「无主」的拒收键', orphan.bad.length === 0, JSON.stringify(orphan));

    const guard = await ev(`(function(){
      var cid = XZ.contactId();
      var r1 = XZ.rpRefuse(cid, ${JSON.stringify(edge.mine)});
      var r2 = XZ.rpRefuse(cid, ${JSON.stringify(edge.plain)});
      var r3 = XZ.rpRefuse(cid, 'nope');
      var m = XZ.push('ta', '拿着。', { kind:'rp', rp:{ fen:100, wish:'拿着', status:'pending', ts:Date.now(), cover:0, no:{ n:0 } } }, cid);
      XZ.touch();
      XZ.featSet('rp', false);
      var off = XZ.rpRefuse(cid, m.id);
      var roll = XZ.rpNoRoll(cid);
      XZ.featSet('rp', true);
      return { mine:r1, plain:r2, none:r3, off:off, roll:roll };
    })()`);
    ok('rpRefuse 对我送的卡 / 没掷中的卡 / 不存在的消息返回 null', guard.mine === null && guard.plain === null && guard.none === null, JSON.stringify(guard));
    ok('功能开关 rp 关：不掷签也不演拒收', guard.off === null && guard.roll === false, JSON.stringify(guard));

    console.log('\n[7] 安静期切走：到点仍照常记一拍（不会卡在 pend）');
    await ev(`(function(){ var a = XZ.rpAutoCfg(); a.noRounds = 3; XZ.save(); return true; })()`);
    const cut = await ev(`(function(){
      var cid = XZ.contactId();
      var other = XZ.addContact({ name: '阿二' });
      var m = XZ.push('ta', '拿着。', { kind:'rp', rp:{ fen:200, wish:'拿着', status:'pending', ts:Date.now(), cover:0, no:{ n:0 } } }, cid);
      XZ.touch();
      return { id:m.id, cid:cid, other:other.id };
    })()`);
    await sleep(600);
    await clickAt(`document.querySelector('[data-rpno="' + ${JSON.stringify(cut.id)} + '"]')`);
    await sleep(120);
    await ev(`XZ.switchContact(${JSON.stringify(cut.other)})`);
    await sleep(3200);
    const cutRes = await ev(`(function(){
      var m = null; (XZ.chat(${JSON.stringify(cut.cid)}).msgs || []).forEach(function(x){ if (x.id === ${JSON.stringify(cut.id)}) m = x; });
      return { n: m.rp.no.n, pend: m.rp.no.pend || 0, status: m.rp.status };
    })()`);
    ok('切走之后到点照样记了一拍、pend 清掉', cutRes.n === 1 && cutRes.pend === 0 && cutRes.status === 'pending', JSON.stringify(cutRes));
    await ev(`XZ.switchContact(${JSON.stringify(cut.cid)})`);
    await sleep(500);
    const cutBack = await ev(`(function(){
      var b = document.querySelector('[data-rpno="' + ${JSON.stringify(cut.id)} + '"]');
      return { has: !!b, txt: b ? b.textContent.trim() : '', away: b ? b.classList.contains('is-away') : null };
    })()`);
    ok('切回来键是好的（不是一枚永远不出现的死键）', cutBack.has === true && cutBack.away === false && cutBack.txt === '还是不收', JSON.stringify(cutBack));

    console.log('\n[8] 红包背面设置两框也在并可保存');
    await ev(`XZ.rpAutoSettings()`);
    await sleep(450);
    const backUi = await ev(`(function(){
      var no=document.querySelector('#rpNoPct'), nr=document.querySelector('#rpNoRounds');
      return { no:no?no.value:null, noR:nr?nr.value:null };
    })()`);
    ok('红包背面显示当前 45% / 3 回', backUi.no === '45' && backUi.noR === '3', JSON.stringify(backUi));
    const backSet = await ev(`(function(){
      document.querySelector('#rpNoPct').value='20';
      document.querySelector('#rpNoRounds').value='4';
      document.querySelector('[data-act="rp-set-save"]').click();
      var a = XZ.rpAutoCfg();
      return { no:a.noPct, noR:a.noRounds };
    })()`);
    ok('背面改 20% / 4 回并保存落账', backSet.no === 20 && backSet.noR === 4, JSON.stringify(backSet));
    await ev(`(function(){ var a=XZ.rpAutoCfg(); a.noPct=45; a.noRounds=3; XZ.save(); try{ document.querySelector('#rpPanel [data-act="rp-close"]').click(); }catch(e){} return true; })()`);
    await sleep(300);

    console.log('\n[9] 零控制台异常');
    const errs = errors.filter(e => e && !/favicon|ERR_FILE|net::/i.test(e));
    ok('无 JS 异常', errs.length === 0, errs.slice(0, 3).join(' | '));

    console.log('\n' + (fail ? 'FAIL ' + fail + ' / ' : '') + 'PASS ' + pass);
  } catch (e) {
    fail++;
    console.log('  FAIL 运行出错：' + (e && e.message ? e.message : e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
    await sleep(200);
    process.exit(fail ? 1 : 0);
  }
})();

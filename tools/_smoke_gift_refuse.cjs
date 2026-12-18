/* ===========================================================
   _smoke_gift_refuse.cjs — 礼物卡上那枚「拒收」假键（2026-12-05）
   量六件事：
     ① 静态：core 有 giftNoRoll / giftRefuse / 三档话术，giftAutoCfg 夹着
        noPct+noRounds，view 画 [data-giftno]、点了加 .is-away，app 面板有两框，
        CSS 有 .gift-no 与 .is-away；
     ② 出厂与夹取：老档没有这两格 → 45% / 3 回；越界夹回；读两次不被抹；
     ③ 出卡掷签：noPct=100 的礼物卡带 no，noPct=0 的不带（反向对照）；
     ④ 假键第一拍：真点之后 600ms 时键已收起（opacity 0、不接点击），
        而卡片仍写「待你收」——这一段就是骗感，写早了会闪回来；
     ⑤ 到点回来：2.6s 后键回来、字变「还是不收」、卡上多一句他哄的话；
        连点到上限 → 状态转「已收」、印变「收」、键整枚消失；
     ⑥ 反向对照与边界：noRounds=1 时一下就到头；我送的卡、没掷中的卡都没有这枚键；
        零控制台异常。
   用法：node tools/_smoke_gift_refuse.cjs（自起 8956；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8956;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gift-no-' + Date.now());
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
  ok('core 有 giftNoRoll（出卡那一拍掷签）', /function giftNoRoll\(cid\)/.test(core));
  ok('core 有 XZ.giftRefuse', /XZ\.giftRefuse = function/.test(core));
  ok('三档话术都留着', /GIFT_NO_SAY = \{/.test(core) && /deaf:/.test(core) && /more:/.test(core) && /cling:/.test(core));
  ok('giftAutoCfg 夹 noPct', /noPct: isFinite\(noPct\)/.test(core));
  ok('giftAutoCfg 夹 noRounds', /noRounds: isFinite\(noRounds\)/.test(core));
  ok('两处出卡都掷签（自动送 + 求购应下）', (core.match(/if \(giftNoRoll\(cid\)\)/g) || []).length >= 2);
  const cx = readSrc('js/view-chuanxun.js');
  ok('view 画 [data-giftno]', /data-giftno=/.test(cx));
  ok('view 按 no.pend 渲染收起态（不是靠 classList 硬加）', /gNoPend \? ' is-away'/.test(cx));
  ok('view 点后把 pend 写进 payload 再重画', /p\.no\.pend = 1;[\s\S]{0,120}XZ\.touch\(\)/.test(cx));
  ok('view 键挡在整卡领取前面（stopPropagation）', /if \(noBtn\)[\s\S]{0,120}stopPropagation/.test(cx));
  const app = readSrc('js/app.js');
  ok('设置面板两框', /id="stGiftNo"/.test(app) && /id="stGiftNoR"/.test(app));
  ok('GIFT_NUM 收了这两框', /stGiftNo: \{ k: 'noPct'/.test(app) && /stGiftNoR: \{ k: 'noRounds'/.test(app));
  const css = readSrc('css/muse-views.css');
  ok('CSS 有 .gift-no', /\.gift-no\{/.test(css));
  ok('CSS 有 .is-away（透明且不接点击）', /\.gift-no\.is-away\{[^}]*pointer-events:none/.test(css));
  ok('CSS 不做位置躲避（没有 translateX 抖动）', !/\.gift-no\.is-away\{[^}]*translateX/.test(css));
  ok('加码池与贵价收尾池都在', /GIFT_NO_BONUS = \[/.test(core) && /GIFT_NO_END_PRICE = \[/.test(core));
  ok('出卡按回数递进（不再每拍重掷）', /kind = n === 1 \? 'deaf'/.test(core));
  ok('两百以上不哄', /fen >= 20000 \? 1 : cfg\.noRounds/.test(core));
  ok('CSS 有加码行与「沉一下」', /\.gift-bonus\{/.test(css) && /\.gift-card\.is-thud\{/.test(css) && /@keyframes giftThud/.test(css));
  ok('礼物柜渲染读 forced 并挂 gb-forced', /gb-forced/.test(readSrc('js/view-profile.js')) && /x\.forced/.test(readSrc('js/view-profile.js')));
  ok('CSS 有 .gb-forced', /\.gb-forced\{/.test(css));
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
    /* 真点：滚到中间 → 等布局稳 → 确认这一点**真的**落在目标上（elementFromPoint）
       才按下去。聊天页有贴底跟随，scrollIntoView 之后列表还会被拉回底部，
       不等稳就按，坐标会落到输入框上——本量具第 2 下就是这么假红的。 */
    const clearVeil = () => ev(`(function(){
      document.querySelectorAll('.hello-ok,.hello-card,.hello,#boot,.boot,.xz-upd').forEach(function(n){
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

    const tok = 'gn' + Date.now();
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
    /* 开屏那几层必须全摘掉：`.hello-ok` 是固定在底部的一枚实心按钮，
       留着它会盖住卡片下缘的「拒收」（elementFromPoint 一测就露），
       真鼠标点到的是它——本量具第 2 下假红就出在这里。 */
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
      delete XZ.settingsOf(XZ.contactId()).giftAutoCfg;
      var a = XZ.giftAutoCfg();
      return { noPct:a.noPct, noRounds:a.noRounds, pct:a.pct, daily:a.daily };
    })()`);
    ok('老档没有这两格 → 45% / 3 回', c1.noPct === 45 && c1.noRounds === 3, JSON.stringify(c1));
    const c2 = await ev(`(function(){
      XZ.giftAutoCfg().noPct = 999;
      XZ.giftAutoCfg().noRounds = 9;
      XZ.save();
      var a = XZ.giftAutoCfg();
      return { noPct:a.noPct, noRounds:a.noRounds };
    })()`);
    ok('越界夹回 100 / 4', c2.noPct === 100 && c2.noRounds === 4, JSON.stringify(c2));
    const c3 = await ev(`(function(){
      XZ.giftAutoCfg().noPct = 45;
      XZ.giftAutoCfg().noRounds = 3;
      XZ.save();
      var a = XZ.giftAutoCfg(); var b = XZ.giftAutoCfg();
      return { a:a.noPct, b:b.noPct, r:a.noRounds };
    })()`);
    ok('读两次不把这两格抹回默认（settingPatch 合并没有吃掉）', c3.a === 45 && c3.b === 45 && c3.r === 3, JSON.stringify(c3));

    console.log('\n[2] 出卡掷签：noPct=100 带 no，noPct=0 不带（反向对照）');
    /* 把两条会分叉的支路按住，让 giftAutoTry 一定走到「买一件送出」。 */
    await ev(`(function(){
      XZ.wishTaShare = function(){ return false; };
      XZ.wishTaTry = function(){ return false; };
      var a = XZ.giftAutoCfg(); a.pct = 100; a.daily = 0; a.noPct = 100; XZ.save();
      return true;
    })()`);
    await stubRand(0);
    await ev(`XZ.giftAutoTry(XZ.contactId())`);
    await sleep(2400);
    const g1 = await ev(`(function(){
      var ms = XZ.chat().msgs, m = null;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].kind === 'gift' && ms[i].from === 'ta') { m = ms[i]; break; }
      if (!m) return null;
      return { id:m.id, no:!!m.gift.no, n:(m.gift.no||{}).n, status:m.gift.status };
    })()`);
    ok('掷中的卡带 no:{n:0}', !!g1 && g1.no === true && g1.n === 0 && g1.status === 'pending', JSON.stringify(g1));

    await ev(`(function(){ var a=XZ.giftAutoCfg(); a.noPct=0; XZ.save(); return true; })()`);
    await ev(`XZ.giftAutoTry(XZ.contactId())`);
    await sleep(2400);
    const g2 = await ev(`(function(){
      var ms = XZ.chat().msgs, m = null;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].kind === 'gift' && ms[i].from === 'ta' && ms[i].id !== ${JSON.stringify(g1 && g1.id)}) { m = ms[i]; break; }
      if (!m) return null;
      return { id:m.id, no:!!m.gift.no };
    })()`);
    ok('noPct=0 的卡不带 no（这张只能收）', !!g2 && g2.no === false, JSON.stringify(g2));
    await restoreRand();

    console.log('\n[3] 假键第一拍：点了就收起，卡片仍写「待你收」');
    await ev(`(function(){ var a=XZ.giftAutoCfg(); a.noPct=45; a.noRounds=3; XZ.save(); return true; })()`);
    /* 造一张在列表末尾的卡再点：聊天页贴底跟随会把列表拉回底部，
       挑中间那张会被滚出视口，真鼠标就落到别处去了（本量具第一版就这么假红过）。 */
    const g3 = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('ta', '这件你拿着。', { kind:'gift', gift:{ id:'', cat:'', imgRef:'', lid:'',
        name:'一束花', emoji:'🌸', fen:0, wish:'给你买的', ts:Date.now(), status:'pending', reps:[], no:{ n:0 } } }, cid);
      XZ.touch();
      return m.id;
    })()`);
    await sleep(600);
    const btn0 = await ev(`(function(){ var b=document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]'); return b?{txt:b.textContent.trim()}:null; })()`);
    ok('待收的卡上摆着「拒收」', !!btn0, JSON.stringify(btn0));
    ok('第一回键上写「拒收」', !!btn0 && btn0.txt === '拒收', btn0 && btn0.txt);
    await clickAt(`document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]')`);
    await sleep(600);
    const mid = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]');
      var card = document.querySelector('[data-gift="' + ${JSON.stringify(g3)} + '"]');
      var st = card ? card.querySelector('.gift-state') : null;
      return { away: !!b && b.classList.contains('is-away'),
               dis: !!b && b.disabled,
               pend: m && m.gift.no ? m.gift.no.pend : -1,
               op: b ? getComputedStyle(b).opacity : '',
               pe: b ? getComputedStyle(b).pointerEvents : '',
               state: st ? st.textContent : '',
               n: m && m.gift.no ? m.gift.no.n : -1,
               status: m && m.gift.status };
    })()`);
    ok('600ms 时键已收起（no.pend=1 + .is-away + opacity 0 + 不接点击）',
       mid.pend === 1 && mid.away === true && mid.dis === true && mid.op === '0' && mid.pe === 'none',
       JSON.stringify(mid));
    ok('骗感：这时候卡还写着「待你收」', mid.state === '待你收', mid.state);
    ok('安静期不写 payload（n 还是 0、状态还是 pending）', mid.n === 0 && mid.status === 'pending', JSON.stringify(mid));

    console.log('\n[4] 到点回来：键回、字变、多一句；连点到上限 → 强制收下');
    await sleep(2200);
    const back1 = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]');
      var last = (m.gift.reps||[]).length ? m.gift.reps[m.gift.reps.length-1] : {};
      return { has: !!b, txt: b ? b.textContent.trim() : '',
               away: b ? b.classList.contains('is-away') : null,
               pend: m.gift.no.pend || 0,
               n: m.gift.no.n, reps: (m.gift.reps||[]).length,
               last: last.text || '', kind: last.no || '',
               status: m.gift.status };
    })()`);
    ok('2.6s 后键回来了（pend 清掉、不再是 is-away）',
       back1.has === true && back1.away === false && back1.pend === 0, JSON.stringify(back1));
    ok('回数 +1、卡上多一句他哄的话', back1.n === 1 && back1.reps >= 1 && back1.last.length > 0, JSON.stringify(back1));
    ok('第 1 拍固定是「装没听见」（按回数递进，不是每拍重掷）', back1.kind === 'deaf', back1.kind);
    ok('键上字跟着改成「还是不收」', back1.txt === '还是不收', back1.txt);
    ok('这一拍还没收下', back1.status === 'pending');

    /* 第 2 下 */
    await clickAt(`document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]')`);
    await sleep(2800);
    const b2 = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]');
      var last = (m.gift.reps||[]).length ? m.gift.reps[m.gift.reps.length-1] : {};
      var bon = document.querySelector('[data-gift="' + ${JSON.stringify(g3)} + '"] .gift-bonus');
      return { txt: b ? b.textContent.trim() : '', n: m.gift.no.n, reps:(m.gift.reps||[]).length,
               kind: last.no || '', bonus: m.gift.bonus || null,
               bonusTxt: bon ? bon.textContent : '', status:m.gift.status };
    })()`);
    ok('第 2 下之后仍待收、字变「真的不收」', b2.status === 'pending' && b2.n === 2 && b2.txt === '真的不收', JSON.stringify(b2));
    ok('第 2 拍固定是「加码」', b2.kind === 'more', b2.kind);
    ok('「再搭一件」真搭了：payload 有 bonus、卡上有一行小物',
       !!b2.bonus && !!b2.bonus.name && b2.bonusTxt.indexOf(b2.bonus.name) >= 0, JSON.stringify(b2));

    /* 第 3 下 = 上限 */
    await clickAt(`document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]')`);
    /* 安静期是 1.2~2.4 秒，所以这里不能定睡——轮询等「重画带上了 is-thud」那一帧。 */
    let thud = null;
    for (let i = 0; i < 18; i++) {
      await sleep(200);
      thud = await ev(`(function(){
        var card = document.querySelector('[data-gift="' + ${JSON.stringify(g3)} + '"]');
        return { thud: card ? card.classList.contains('is-thud') : null,
                 anim: card ? getComputedStyle(card).animationName : '' };
      })()`);
      if (thud && thud.thud) break;
    }
    ok('收下那一下卡片沉一下（.is-thud + giftThud 动画）',
       thud && thud.thud === true && thud.anim === 'giftThud', JSON.stringify(thud));
    await sleep(1200);
    const done = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(g3)}) m = x; });
      var b = document.querySelector('[data-giftno="' + ${JSON.stringify(g3)} + '"]');
      var card = document.querySelector('[data-gift="' + ${JSON.stringify(g3)} + '"]');
      var st = card ? card.querySelector('.gift-state') : null;
      var seal = card ? card.querySelector('.gift-seal') : null;
      return { has: !!b, status: m.gift.status, forced: !!m.gift.forced, n: m.gift.no.n,
               state: st ? st.textContent : '', seal: seal ? seal.textContent : '',
               pend: card ? card.classList.contains('pend') : null };
    })()`);
    ok('第 3 下之后键整枚消失', done.has === false);
    ok('状态转 received 且记了 forced', done.status === 'received' && done.forced === true, JSON.stringify(done));
    ok('卡上写「已收」（印只留读屏钩子，A－1 版式里看不见）', done.state === '已收' && done.seal === '收', JSON.stringify(done));
    ok('卡片不再是 pend 档', done.pend === false);

    console.log('\n[4b] 价格分档：两百以上不哄，点一下就收');
    const price = await ev(`(function(){
      var cid = XZ.contactId();
      var e = XZ.giftAdd(cid, 'in', '一台相机', '📷', '你上次说想要', 30000);
      var m = XZ.push('ta', '给你。', { kind:'gift', gift:{ id:'', cat:'数码', imgRef:'', lid:e.id,
        name:'一台相机', emoji:'📷', fen:30000, wish:'你上次说想要', ts:Date.now(), status:'pending', reps:[], no:{ n:0 } } }, cid);
      XZ.touch();
      return { id:m.id, lid:e.id };
    })()`);
    await sleep(600);
    await clickAt(`document.querySelector('[data-giftno="' + ${JSON.stringify(price.id)} + '"]')`);
    await sleep(2800);
    const priceRes = await ev(`(function(){
      var cid = XZ.contactId();
      var m = null; (XZ.chat(cid).msgs || []).forEach(function(x){ if (x.id === ${JSON.stringify(price.id)}) m = x; });
      var e = null; XZ.giftsOf(cid).forEach(function(x){ if (x.id === ${JSON.stringify(price.lid)}) e = x; });
      var last = (m.gift.reps||[]).length ? m.gift.reps[m.gift.reps.length-1] : {};
      return { status:m.gift.status, n:m.gift.no.n, forced:!!m.gift.forced, kind:last.no||'',
               say:last.text||'', rowForced: !!(e && e.forced) };
    })()`);
    ok('贵的（300 元）点一下就直接收下，不哄', priceRes.status === 'received' && priceRes.n === 1 && priceRes.kind === 'end', JSON.stringify(priceRes));
    ok('台词换成了「不能退」那一档', priceRes.say.indexOf('退') >= 0 || priceRes.say.indexOf('不行') >= 0, priceRes.say);
    ok('礼物册那一条带了 forced（柜子才标得出「硬塞的」）', priceRes.rowForced === true, JSON.stringify(priceRes));

    console.log('\n[5] 反向对照与边界');
    /* 反向：noRounds=1 → 一下就到头 */
    const one = await ev(`(function(){
      var cid = XZ.contactId();
      var a = XZ.giftAutoCfg(); a.noRounds = 1; XZ.save();
      var m = XZ.push('ta', '这件你拿着。', { kind:'gift', gift:{ id:'', cat:'', imgRef:'', lid:'', name:'一只杯子', emoji:'🍵',
        fen:0, wish:'给你买的', ts:Date.now(), status:'pending', reps:[], no:{ n:0 } } }, cid);
      XZ.touch();
      return m.id;
    })()`);
    await sleep(500);
    /* 点最新那枚（这张刚造出来，在列表末尾） */
    await clickAt(`(function(){var all=document.querySelectorAll('.gift-no');return all[all.length-1];})()`);
    await sleep(2800);
    const oneRes = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(one)}) m=x; });
      return { status:m.gift.status, n:m.gift.no.n, forced:!!m.gift.forced,
               btn: !!document.querySelector('[data-giftno="' + ${JSON.stringify(one)} + '"]') };
    })()`);
    ok('noRounds=1：点一下就收下（不再哄）', oneRes.status === 'received' && oneRes.n === 1 && oneRes.forced === true, JSON.stringify(oneRes));
    ok('那一枚键也随之消失', oneRes.btn === false);

    /* 边界：我送的卡 / 没掷中的卡都没有键 */
    const edge = await ev(`(function(){
      var cid = XZ.contactId();
      var mine = XZ.push('me', '给你。', { kind:'gift', gift:{ id:'', cat:'', imgRef:'', lid:'', name:'一束花', emoji:'🌸',
        fen:0, wish:'', ts:Date.now(), status:'pending', reps:[] } }, cid);
      XZ.touch();
      return mine.id;
    })()`);
    await sleep(400);
    const edgeRes = await ev(`(function(){
      var card = document.querySelector('[data-gift="' + ${JSON.stringify(edge)} + '"]');
      return { card: !!card, btn: !!document.querySelector('[data-giftno="' + ${JSON.stringify(edge)} + '"]'),
               no: !!document.querySelector('.gift-no') };
    })()`);
    ok('我送出的礼物卡没有拒收键', edgeRes.card === true && edgeRes.btn === false, JSON.stringify(edgeRes));
    /* 「无主键」判据：页面上每一枚 .gift-no 都必须对应一张还待收、且带 no 的 ta 卡。
       （不数总数——前面几张卡有的已经收下、有的本来没掷中，数量本就不固定。） */
    const orphan = await ev(`(function(){
      var btns = [].slice.call(document.querySelectorAll('.gift-no')), bad = [];
      btns.forEach(function(b){
        var id = b.getAttribute('data-giftno'), m = null;
        XZ.chat().msgs.forEach(function(x){ if (x.id === id) m = x; });
        if (!(m && m.from === 'ta' && (m.gift.status || 'pending') === 'pending' && m.gift.no)) bad.push(id);
      });
      return { n: btns.length, bad: bad };
    })()`);
    ok('页面上没有「无主」的拒收键', orphan.bad.length === 0, JSON.stringify(orphan));

    /* 直接调 core：自己送的卡 / 老卡一律 null */
    const guard = await ev(`(function(){
      var mine = ${JSON.stringify(edge)};
      var r1 = XZ.giftRefuse(XZ.contactId(), mine);
      var r2 = XZ.giftRefuse(XZ.contactId(), 'nope');
      return { mine: r1, none: r2 };
    })()`);
    ok('giftRefuse 对我送的卡返回 null', guard.mine === null);
    ok('giftRefuse 对不存在的消息返回 null', guard.none === null);

    console.log('\n[5b] 安静期切走：到点仍照常记一拍（不会卡在 pend）');
    /* 上一段把 noRounds 改成 1 做反向对照了，这里改回来——不然这一下直接收下，
       就量不到「切走之后 pend 有没有卡住」。 */
    await ev(`(function(){ var a = XZ.giftAutoCfg(); a.noRounds = 3; XZ.save(); return true; })()`);
    const cut = await ev(`(function(){
      var cid = XZ.contactId();
      var other = XZ.addContact({ name: '阿二' });
      var m = XZ.push('ta', '拿着。', { kind:'gift', gift:{ id:'', cat:'', imgRef:'', lid:'',
        name:'一盒糖', emoji:'🍬', fen:0, wish:'给你', ts:Date.now(), status:'pending', reps:[], no:{ n:0 } } }, cid);
      XZ.touch();
      return { id:m.id, cid:cid, other:other.id };
    })()`);
    await sleep(600);
    await clickAt(`document.querySelector('[data-giftno="' + ${JSON.stringify(cut.id)} + '"]')`);
    await sleep(120);
    /* 点完立刻切到别人：安静期里的 setTimeout 必须还认得出这张卡在谁的会话里 */
    await ev(`XZ.switchContact(${JSON.stringify(cut.other)})`);
    await sleep(3200);
    const cutRes = await ev(`(function(){
      var m = null; (XZ.chat(${JSON.stringify(cut.cid)}).msgs || []).forEach(function(x){ if (x.id === ${JSON.stringify(cut.id)}) m = x; });
      return { n: m.gift.no.n, pend: m.gift.no.pend || 0, status: m.gift.status };
    })()`);
    ok('切走之后到点照样记了一拍、pend 清掉', cutRes.n === 1 && cutRes.pend === 0 && cutRes.status === 'pending', JSON.stringify(cutRes));
    await ev(`XZ.switchContact(${JSON.stringify(cut.cid)})`);
    await sleep(500);
    const cutBack = await ev(`(function(){
      var b = document.querySelector('[data-giftno="' + ${JSON.stringify(cut.id)} + '"]');
      return { has: !!b, txt: b ? b.textContent.trim() : '', away: b ? b.classList.contains('is-away') : null };
    })()`);
    ok('切回来键是好的（不是一枚永远不出现的死键）', cutBack.has === true && cutBack.away === false && cutBack.txt === '还是不收', JSON.stringify(cutBack));

    console.log('\n[6] 零控制台异常');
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

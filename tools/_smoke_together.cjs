/* 量具：一起（js/together.js）——TA 来邀你 ＋ 一起两分钟 ＋ 打雪仗 ＋ 泡泡里「他在场」。
   跑法：node tools/_smoke_together.cjs（自起随机端口；XZ_SHOT=1 出 _shots/probe/together_*.png）
   口径：静态判据逐条对着源码；运行期全部走真 DOM／真点击，反向对照单列。
   ⚠ 这一段最容易「假绿」的地方是直接改 sess 里的数字；这里一律走真入口
     （XZ.Calm.onStep / 真点「来」/ 真点雪地），只把「等多久」这类时间收短。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, '_shots', 'probe');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-together-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
process.on('exit', function () { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {} try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {} } });

let pass = 0, fail = 0;
const ok = (name, cond, info) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (info !== undefined ? ' → ' + JSON.stringify(info) : '')); }
};

/* ---------- 静态 ---------- */
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const tg = read('js/together.js');
const calm = read('js/calm.js');
const wtr = read('js/winter.js');
const snd = read('js/sound.js');
const bub = read('js/bubbles.js');
const paper = read('js/paper.js');
const core = read('js/core.js');
const vx = read('js/view-chuanxun.js');
const app = read('js/app.js');
const mvc = read('css/muse-views.css');
const shell = read('tools/shell-manifest.json');
const idx = read('index.html');
const sw = read('sw.js');

console.log('\n=== A. 静态 ===');
ok('一起模块登记齐了（index／sw／shell 清单）',
  /js\/together\.js/.test(idx) && /\.\/js\/together\.js/.test(sw) && /"js\/together\.js"/.test(shell) &&
  (JSON.parse(shell).scripts || []).length >= 52, (JSON.parse(shell).scripts || []).length);
ok('together：邀请卡有「来／等会儿」两枚真按钮（data-invite-act）',
  /data-invite-act="on"/.test(tg) && /data-invite-act="off"/.test(tg) && /class="ivc-yes"/.test(tg));
ok('together：三种状态都在卡上（wait／on／done／skip／ignored）',
  /state === 'wait'/.test(tg) && /'done'/.test(tg) && /state = 'skip'/.test(tg) && /state = 'ignored'/.test(tg));
ok('together：两分钟一场（DUR_MS 120000）＋ 停手 14 秒他催一句',
  /DUR_MS = 120000/.test(tg) && /IDLE_LINE_MS = 14000/.test(tg) && /function armIdle/.test(tg));
ok('together：TA 自己会踩（taTurn → walk → taPop／taStep）——不是只回一句',
  /function taTurn/.test(tg) && /XZ\.weather\.taPop/.test(tg) && /XZ\.sound\.taStep/.test(tg) && /sess\.theirs\+\+/.test(tg));
ok('together：雪仗三件都在（他挪位／他瞄着你扔、点地就跑开／点他扔过去打中算分）',
  /function wanderTa/.test(tg) && /function taThrow/.test(tg) && /function myThrow/.test(tg) &&
  /function moveMe/.test(tg) && /function hitTa/.test(tg) && /function hitMe/.test(tg) &&
  /is-at-you/.test(tg) && /fight\.dodges\+\+/.test(tg));
ok('together：TA 说话气泡只留一枚（taSay 先摘旧 .sf-bubble，不再两枚叠在同一位置）',
  /function taSay\(txt\)/.test(tg) && /querySelectorAll\('\.sf-bubble'\)/.test(tg) &&
  /olds\[i\]\.parentNode\.removeChild\(olds\[i\]\)/.test(tg));
ok('together：「等会儿」记 20 分钟冷却；邀请挂着 150 秒自己变「没接上」',
  /SKIP_COOL_MS = 20 \* 60000/.test(tg) && /INV_WAIT_MS = 150000/.test(tg) && /logTouch\('skip'/.test(tg));
ok('calm.js：会话期间让位（onStep 转给 Together、canJoin 拦）',
  /XZ\.Together\.sessionOn\(cid\)\) \{ XZ\.Together\.onMyStep\(cid, x, y\); return; \}/.test(calm) &&
  /if \(XZ\.Together && XZ\.Together\.sessionOn\(cid\)\) return false;/.test(calm));
ok('core：asTick 那一拍接上了（XZ.togetherTick，与擦雾同位置、落在落点之后）',
  /XZ\.togetherTick && XZ\.togetherTick\(who\)/.test(core) &&
  core.indexOf('XZ.togetherTick') > core.indexOf('var to = who;'));
ok('core：invitePct 出厂 5 ＋ 进了标量键表 ＋ 邀请卡进了卡片豁免名单',
  /invitePct: 5,/.test(core) && /'calmStepPct', 'calmFogPct', 'invitePct'/.test(core) &&
  /\{ k: 'invite', sel: '\.invitec'/.test(core));
ok('core：撤回会把 invite 一起摘掉；导出／引用给「[一起] …」',
  /'calm', 'invite'\]\.forEach/.test(core) && /else if \(k === 'invite'\) body = '\[一起\] '/.test(core) &&
  /else if \(k === 'invite'\) text = '\[一起\] '/.test(core));
ok('view-chuanxun：invite 这一类的分派齐了（渲染／签名／不并组／复制／引用／气泡 CSS 豁免／挂载）',
  /m\.kind === 'invite' && XZ\.Together\) return XZ\.Together\.render\(m\)/.test(vx) &&
  /m\.invite \? payloadSig\(m\.invite\)/.test(vx) && /m\.kind === 'calm' \|\| m\.kind === 'invite'/.test(vx) &&
  /if \(k === 'invite'\) return String\(m\.text \|\| ''\)/.test(vx) && /if \(k === 'invite'\) t = '\[一起\] '/.test(vx) &&
  /:not\(\.calmc\):not\(\.invitec\)/.test(vx) && /XZ\.Together\.mount\(root\)/.test(vx) && /XZ\.Together\.leave\(\)/.test(vx));
/* 2026-12-05 用户：「邀请联系人踩雪，我踩不了啊」——雪地整幅都能踩，
   不再要求正好点中那十几片雪花的 26px 圈（点十下九下没反应）。 */
ok('winter：点空白处下一帧就落一脚（滑动撤销，转给 calm.onStep）',
  /function groundKindOf\(t\)/.test(wtr) &&
  /requestAnimationFrame\(function \(\) \{[\s\S]{0,260}groundFire\(g\)/.test(wtr) &&
  /document\.addEventListener\('pointermove', onAtmoMove/.test(wtr) &&
  /Math\.abs\(e\.clientX - g\.x\) > 9 \|\| Math\.abs\(e\.clientY - g\.y\) > 9/.test(wtr) &&
  /XZ\.Calm\.onStep\(g\.k\.calm, g\.x, g\.y\)/.test(wtr) && /Date\.now\(\) - g\.at > 460/.test(wtr));
/* 邀请不再只等 asTick（那一拍本身先过 asChat 30%，两层一乘几小时才一次）；
   你发完话等几秒也掷一次——与 Knock（敲门）同一形制。 */
ok('together：发完话也掷一次邀请（onUserSend → place）＋聊天 send 那条报了「刚在聊」',
  /function onUserSend/.test(tg) && /onUserSend: onUserSend/.test(tg) &&
  /XZ\.Together\.onUserSend\(sendCid\)/.test(vx));
/* 会话里整块聊天铺一层透明「雪面」接点按：消息卡片不再吃掉「踩」这一下。 */
ok('together：一场里铺了透明雪面（.cx-step，收场摘掉）',
  /className = 'cx-step'/.test(tg) && /sess\.shield = sh/.test(tg) &&
  /s\.shield\.parentNode\.removeChild\(s\.shield\)/.test(tg));
/* 2026-12-07 用户：「踩脚印打开无法上下滑动，收工按钮点不动，倒计时结束才可以动」：
   ① 雪面不是 .chat-scroll 的后代，竖拖要自己转给列表；② 计分条的收工以前没有接点击。 */
ok('together：雪面把竖拖转给 .chat-scroll（touch-action:none + scrollTop 跟随）',
  /touch-action:none/.test(tg) && /sc\.scrollTop = drag\.top - dy/.test(tg) &&
  /addEventListener\('pointermove'/.test(tg) && /querySelector\('\.chat-scroll'\)/.test(tg));
ok('together：计分条的【收工】真有接点击（data-inv="stop" → endSession）',
  /\[data-inv="stop"\]/.test(tg) && /endSession\('stop'\)/.test(tg));
ok('bubbles：「他在场」——TA 伸手戳（taPop）＋计分条 TA 格＋结算句带上他',
  /function taPop\(\)/.test(bub) && /function taPopLoop/.test(bub) && /cx-bub-hud-ta/.test(bub) &&
  /game\.ta = \(game\.ta \|\| 0\) \+ 1/.test(bub) && /也戳了 /.test(bub) && /taPop: taPop,/.test(bub));
ok('paper：扔歪他捡回来的概率 18→30', /BACK_PCT = 30;/.test(paper));
ok('app：小册两行都有了（让 TA 来邀你／打雪仗）＋为什么点不了的文案',
  /actRow\('invite', DI\.calm, '让 TA 来邀你'/.test(app) && /actRow\('fight', DI\.snowball, '打雪仗'/.test(app) &&
  /XZ\.Together\.inviteNow\(cid, true\)/.test(app) && /XZ\.Together\.startFight\(cid\)/.test(app) &&
  /why === 'busy'/.test(app) && /why === 'night'/.test(app));
ok('app：回复设置多了「来邀你一起」一格（#stInvitePct → invitePct）',
  /id="stInvitePct"/.test(app) && /stInvitePct: 'invitePct'/.test(app));
ok('app：邀请卡的正文进得了搜索', /if \(k === 'invite' && m\.text\)/.test(app));
ok('CSS v366／v367：邀请卡／小条／雪仗层（两区说明／地面／准星／雪星／你的站位）／TA 格都在',
  /v366 · 一起/.test(mvc) && /\.invitec\{/.test(mvc) && /\.inv-hud\{/.test(mvc) && /\.cx-sf\{/.test(mvc) &&
  /\.sf-mark\{/.test(mvc) && /\.sf-you\{/.test(mvc) && /\.sf-zones\{/.test(mvc) && /\.sf-ground\{/.test(mvc) &&
  /\.sf-aim\{/.test(mvc) && /\.sf-speck\{/.test(mvc) && /\.sf-mark\.is-at-you\{/.test(mvc) &&
  /\.cx-bub-hud-ta\{/.test(mvc) && /@keyframes sf-shake/.test(mvc) && !/\.sf-tip\{/.test(mvc));
/* 2026-12-05 用户：「打雪仗的页面为什么没有隐藏聊天记录，没有设计专门的打雪仗的ui」。
   独立页：容器、底色的实色、页头、天空/雪丘/飘雪、雪地；JS 挂 #app 且进层栈。 */
ok('雪仗是一整页（.cx-sf 实色 z100 ＋ 页头 ＋ 天空／雪丘／飘雪 ＋ 雪地）',
  /\.cx-sf\{position:absolute;left:0;right:0;top:0;bottom:0;z-index:100/.test(mvc) &&
  /\.cx-sf\{[^}]*background-color:#c9dcee/.test(mvc) && /\.sf-head\{/.test(mvc) && /\.sf-hd\{/.test(mvc) &&
  /\.sf-scene\{/.test(mvc) && /\.sf-hill\{/.test(mvc) && /\.sf-flakes i\{/.test(mvc) &&
  /@keyframes sf-fall/.test(mvc) && /\.sf-ground\{position:absolute;left:-4%/.test(mvc) &&
  /html\[data-theme="night"\] \.cx-sf\{background-color:#1c2736/.test(mvc));
ok('together：雪仗挂在 #app（不是 .view.cx 里那层薄纱）＋进层栈（返回键先收它）',
  /document\.getElementById\('app'\) \|\| document\.body/.test(tg) &&
  /function fightClose\(\) \{ if \(fight\) endFight\('stop'\); \}/.test(tg) &&
  /XZ\.pushLayer\(fightClose, layer\)/.test(tg) && /XZ\.dropLayer\(fightClose\)/.test(tg) &&
  !/v\.appendChild\(layer\)/.test(tg));

/* ---------- 运行期 ---------- */
(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', URL], { stdio: 'ignore' });
  let ws, errs = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params.exceptionDetails.text)); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params = {}) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) { errs.push(String(r.result.exceptionDetails.text)); throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails) + ' ← ' + String(expr).slice(0, 180)); }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 3000)) { if (await ev('!!(' + expr + ')')) return true; await sleep(70); } return false; };
    const click = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    };
    const rectOf = sel => ev(`(function(){ var e = document.querySelector(${JSON.stringify(sel)}); if(!e) return null; var r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    const clickSel = async sel => {
      const r = await rectOf(sel);
      if (!r) throw new Error('点不到：' + sel);
      await click(r.x + r.w / 2, r.y + r.h / 2);
    };
    const shot = async name => {
      if (!process.env.XZ_SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(SHOTS, { recursive: true });
      fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.result.data, 'base64'));
      console.log('  shot ' + name);
    };
    await send('Runtime.enable'); await send('Page.enable');
    const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ==='object' && !!XZ.Together && !!document.querySelector('#chatList')`)) break; await sleep(150); }
    await sleep(500);
    /* 公告卡与开屏：量具起手先点掉（它会盖住 (x,y)；开屏问候卡是开屏后约 0.7 秒才挂上来的，
       所以这里先等它出来，再点、再扫残留）。 */
    const sweepHello = async () => {
      for (let i = 0; i < 22; i++) { if (await ev(`!!document.querySelector('.hello')`)) break; await sleep(150); }
      for (let i = 0; i < 24; i++) {
        if (await ev(`!!document.querySelector('.hello-ok, .hello-x')`)) {
          await ev(`(function(){ var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x'); if(x) x.click(); return 1; })()`);
          await sleep(260);
        }
        if (!(await ev(`!!document.querySelector('.hello-ov, .hello')`))) break;
        await sleep(200);
      }
      await ev(`(function(){ var b=document.getElementById('boot'); if(b) b.remove(); var hs=document.querySelectorAll('.hello, .hello-ov, .hello-note'); for(var i=0;i<hs.length;i++)hs[i].remove(); return 1; })()`);
      /* 夜里 23 点这台机器会自动弹「夜间免打扰」确认框（.confirm），它就压在聊天页上，
         下面所有真点击都会落到它身上。量具先把「先不用」点掉（时间无关的确定性）。 */
      for (let i = 0; i < 4; i++) {
        if (!(await ev(`!!document.querySelector('.confirm [data-r="off"]')`))) break;
        await ev(`(function(){ var b=document.querySelector('.confirm [data-r="off"]'); if(b) b.click(); return 1; })()`);
        await sleep(220);
      }
    };
    await sweepHello();
    /* 种一张字卡（对话里好歹有东西），冷天，权限开，清掉一起那本的冷却账。 */
    await ev(`(function(){
      if (!XZ.groups().length) { XZ.newGroup({name:'一起测试'}); XZ.addCards(XZ.groups()[0].id, ['今天辛苦了，我在。','窗外的雪停了，慢慢来。']); }
      XZ.permSet('calm', true, XZ.contactId());
      XZ.Together.reset(); localStorage.removeItem('xz-calm');
      XZ.season.setWeather('snow'); XZ.touch(); return 1;
    })()`);
    await sleep(900);

    await sweepHello();
    console.log('\n=== B. 邀请卡与「来／等会儿」 ===');
    const b0 = await ev(`(function(){
      var cid = XZ.contactId();
      var why0 = XZ.Together.inviteWhy(cid);
      var r = XZ.Together.inviteNow(cid, true);
      var ms = XZ.chat().msgs, m = ms[ms.length - 1];
      return { why0: why0, ok: r.ok, kind: m.kind, state: m.invite && m.invite.state, text: m.text, mid: m.id };
    })()`);
    ok('下雪天、单聊、权限开着：手动邀得起来（落一张 kind:invite 的卡）',
      b0.ok === true && b0.kind === 'invite' && b0.state === 'wait' && /雪|踩/.test(b0.text || ''), b0);
    const b1 = await ev(`(function(){
      var c = document.querySelector('#chatList .invitec');
      return { has: !!c, state: c && c.getAttribute('data-invite-state'),
        yes: c && c.querySelector('.ivc-yes') ? c.querySelector('.ivc-yes').textContent : '',
        no: c && c.querySelector('.ivc-no') ? c.querySelector('.ivc-no').textContent : '',
        line: c && c.querySelector('.ivc-line') ? c.querySelector('.ivc-line').textContent : '' };
    })()`);
    ok('卡面画出来了：TA 那句邀请＋「来／等会儿」两枚钮', b1.has && b1.state === 'wait' && b1.yes === '来' && b1.no === '等会儿' && b1.line.length > 4, b1);
    ok('同一拍再来一张：拦在「已经挂着一张」上',
      await ev(`XZ.Together.inviteWhy(XZ.contactId()) === 'pending'`));
    await shot('together_invite.png');

    /* 真点「来」：会话开起来 */
    await clickSel('#chatList .invitec .ivc-yes');
    await sleep(700);
    const b2 = await ev(`(function(){
      var st = XZ.Together.state();
      var hud = document.querySelector('.stage .inv-hud');
      return { on: st.on, mid: st.mid, mine: st.mine, theirs: st.theirs, left: st.left,
        hud: !!hud, hudHidden: hud && hud.hidden, hudTxt: hud ? hud.textContent.replace(/\\s+/g,' ').trim() : '',
        cardState: document.querySelector('#chatList .invitec').getAttribute('data-invite-state') };
    })()`);
    ok('真点「来」：会话开了（2 分钟）、计分条亮出来、卡变「一起踩着」',
      b2.on === true && b2.hud === true && b2.hudHidden === false && b2.cardState === 'on' &&
      /一起踩/.test(b2.hudTxt) && b2.left > 100000, b2);
    ok('他一开场就自己走过来踩了一脚（TA 的账 ≥1）', await until(`XZ.Together.state().theirs >= 1`, 3200), b2.theirs);

    /* 你踩：走真入口 calm.onStep（weather 层就是这么转的） */
    const b3 = await ev(`(function(){
      var v = document.querySelector('.stage > .view.cx').getBoundingClientRect();
      var x = v.left + v.width * .45, y = v.top + v.height * .62;
      XZ.Calm.onStep('snow', x, y);
      XZ.Calm.onStep('snow', x + 20, y + 10);
      var hud = document.querySelector('.stage .inv-hud');
      return { mine: XZ.Together.state().mine, hud: hud ? hud.textContent.replace(/\\s+/g,' ').trim() : '',
        calmOn: XZ.Calm.probe().step.on };
    })()`);
    ok('你踩两脚：记到你账上（calm 自己的自动跟随让位，不会冒出第二只 TA）',
      b3.mine === 2 && b3.calmOn === false && /你 2/.test(b3.hud), b3);

    /* 真手指点「空白雪地」（不在任何一片雪花上）：也应当算一脚。
       先找一个既不在交互件/气泡上、也不在雪花 26px 圈里的点。 */
    const gp = await ev(`(function(){
      var v = document.querySelector('.stage > .view.cx');
      var r = v.getBoundingClientRect();
      for (var i = 0; i < 300; i++) {
        var x = r.left + 10 + Math.random() * (r.width - 20);
        var y = r.top + 150 + Math.random() * (r.height - 300);
        var el = document.elementFromPoint(x, y);
        if (!el || !el.closest) continue;
        if (el.closest('button,a,input,textarea,select,label,summary,[role="button"],.msg-row,.msg-bubble,.c-row,.drawer-item,.pcard,.sheet-bd,.lib-item,.inv-hud,.composer')) continue;
        if (XZ.weather.flakeAt(x, y) || XZ.weather.hitAt(x, y)) continue;
        return { x: Math.round(x), y: Math.round(y), top: (el.className || el.tagName) };
      }
      return null;
    })()`);
    if (gp) await click(gp.x, gp.y);
    await sleep(320);
    const gs1 = await ev(`(function(){
      var st = XZ.Together.state();
      var hud = document.querySelector('.stage .inv-hud');
      return { mine: st.mine, pop: !!document.querySelector('.atmo-field'),
        hud: hud ? hud.textContent.replace(/\\s+/g, ' ').trim() : '' };
    })()`);
    ok('真点一块空白雪地：也算一脚（不用正好点中雪花）', gp && gs1.mine === 3 && /你 3/.test(gs1.hud), { gp: gp, gs1: gs1 });

    /* 更要紧的一条：点在消息气泡上（一屏字时最顺手的位置）也要踩得到——
       会话里那一层透明雪面就是为这个铺的。 */
    const mb = await ev(`(function(){
      var bs = document.querySelectorAll('#chatList .msg');
      var diag = { n: bs.length, seen: [] };
      for (var i = 0; i < bs.length; i++) {
        var r = bs[i].getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (diag.seen.length < 6) { var e0 = document.elementFromPoint(x, y); diag.seen.push(Math.round(y) + ':' + (e0 ? (e0.className || e0.tagName) : 'null')); }
        if (y < 190 || y > innerHeight - 110) continue;
        var el = document.elementFromPoint(x, y);
        if (el && el.classList && el.classList.contains('cx-step')) { diag.hitAt = Math.round(y); return { x: x, y: y, diag: diag }; }
      }
      diag.shield = !!document.querySelector('.cx-step');
      return { none: true, diag: diag };
    })()`);
    if (mb && mb.x) await click(mb.x, mb.y);
    await sleep(320);
    const gs5 = await ev(`(function(){ var st = XZ.Together.state(); var hud = document.querySelector('.stage .inv-hud'); return { mine: st.mine, hud: hud ? hud.textContent.replace(/\\s+/g,' ').trim() : '' }; })()`);
    ok('会话里点在消息气泡上也踩得到（透明雪面接住了这一下）', mb && !mb.none && gs5.mine >= 4 && /你 \d+/.test(gs5.hud), { mb: mb, gs5: gs5 });

    await sleep(1800);
    await shot('together_session.png');
    /* 停手催一句 */
    const idle = await until(`(function(){ var ms = XZ.chat().msgs; for (var i = ms.length - 1; i >= 0; i--) { var m = ms[i]; if (m.from === 'ta' && m.kind !== 'invite' && Date.now() - m.t < 20000) return true; } return false; })()`, 15500);
    ok('停手十几秒：他催一句（一句普通 TA 消息，不是卡）', idle === true);

    /* 到点结算 */
    await ev(`XZ.Together.endSession('time')`);
    await sleep(400);
    const b4 = await ev(`(function(){
      var ms = XZ.chat().msgs, last = ms[ms.length - 1];
      var c = document.querySelector('#chatList .invitec');
      return { st: c && c.getAttribute('data-invite-state'), live: c && c.querySelector('.ivc-live') ? c.querySelector('.ivc-live').textContent : '',
        hud: !!document.querySelector('.stage .inv-hud'), from: last && last.from, text: last && last.text,
        mine: last && last.invite ? last.invite.mine : null };
    })()`);
    ok('到点：卡改「一起踩完了 · 你 N · 他 M」、计分条收走、他报一句总结',
      b4.st === 'done' && /一起踩完了/.test(b4.live) && /你 \d+ · 他 \d+/.test(b4.live) &&
      b4.hud === false && b4.from === 'ta' && /\d/.test(b4.text || ''), b4);

    /* B2（2026-12-07 用户两报）：雪面上竖拖要能滚聊天；计分条的【收工】要真收场。
       起手先重新开一场（上一张已经 done），垫一段高内容让列表真能滚。 */
    console.log('\n--- B2. 雪面竖拖与收工 ---');
    await ev(`XZ.Together.inviteNow(XZ.contactId(), true)`);
    await sleep(300);
    await clickSel('#chatList .invitec[data-invite-state="wait"] .ivc-yes');
    await sleep(450);
    const z0 = await ev(`(function(){
      var sc = document.querySelector('.chat-scroll');
      var list = document.querySelector('#chatList');
      var sp = document.createElement('div'); sp.id = '__stepSpacer'; sp.style.height = '1400px'; sp.style.pointerEvents = 'none';
      if (list) list.appendChild(sp);
      if (sc) sc.scrollTop = 500;
      var sh = document.querySelector('.cx-step'); var r = sh ? sh.getBoundingClientRect() : null;
      return { on: XZ.Together.state().on, before: sc && sc.scrollTop, hud: !!document.querySelector('.stage .inv-hud'),
        x: r && r.left + r.width / 2, y: r && r.top + Math.min(r.height - 30, 220) };
    })()`);
    if (z0.x) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: z0.x, y: z0.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: z0.x, y: z0.y - 90, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: z0.x, y: z0.y - 90, button: 'left', buttons: 0, clickCount: 1 });
    }
    await sleep(220);
    const z1 = await ev(`(function(){ var sc = document.querySelector('.chat-scroll'); var out = { top: sc && sc.scrollTop }; var sp = document.getElementById('__stepSpacer'); if (sp) sp.remove(); return out; })()`);
    ok('雪面上竖拖：聊天列表跟着滚（不是拖不动）', !!z0.x && z0.on === true && z0.hud === true && z0.before >= 500 && z1.top > z0.before + 40, { z0: z0, z1: z1 });
    await clickSel('.stage .inv-hud-x');
    await sleep(420);
    const z2 = await ev(`(function(){
      var st = XZ.Together.state();
      var c = document.querySelector('#chatList .invitec');
      var ms = XZ.chat().msgs, last = ms[ms.length - 1];
      return { on: st.on, hud: !!document.querySelector('.inv-hud'), st: c && c.getAttribute('data-invite-state'),
        from: last && last.from, txt: last && last.text };
    })()`);
    ok('计分条的【收工】真点：这一场收掉、计分条收走、卡记 done、他报一句',
      z2.on === false && z2.hud === false && z2.st === 'done' && z2.from === 'ta' && /\d/.test(z2.txt || ''), z2);

    /* 反向：等会儿（记冷却）／群聊／天气／权限 */
    const c0 = await ev(`(function(){ var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { mid: m.id }; })()`);
    await ev(`XZ.Together.inviteNow(XZ.contactId(), true)`);
    await sleep(260);
    const c1 = await ev(`(function(){ var c = document.querySelector('#chatList .invitec[data-invite-state="wait"]'); return c ? c.querySelector('.ivc-no') ? true : false : false; })()`);
    await clickSel('#chatList .invitec[data-invite-state="wait"] .ivc-no');
    await sleep(400);
    const c2 = await ev(`(function(){
      var last = document.querySelector('#chatList .invitec[data-invite-state="skip"]');
      var lg = JSON.parse(localStorage.getItem('xz-together') || '{}');
      var cid = XZ.contactId();
      return { skip: !!last, cool: !!(lg.skip && lg.skip[cid]), why: XZ.Together.inviteWhy(cid),
        again: XZ.Together.inviteNow(cid, false) };
    })()`);
    ok('真点「等会儿」：卡记成 skip、落 20 分钟冷却、自动那一路当场被挡',
      c1 === true && c2.skip === true && c2.cool === true && c2.again.ok === false, c2);
    ok('群聊里邀不起来（why＝group）',
      await ev(`(function(){ var cur = XZ.contactId(); var G = XZ.addContact({kind:'group', name:'一起测试群', members:[{id:cur, name:'甲'}]}).id; var w = XZ.Together.inviteWhy(G); XZ.data.contacts = XZ.data.contacts.filter(function(c){ return c.id !== G; }); XZ.touch(); return w; })()`) === 'group');
    ok('晴天也能来邀你（不再挑天气）：手动点自动切雪天、落卡',
      await ev(`(function(){ var cid = XZ.contactId(); XZ.season.setWeather('clear'); var w0 = XZ.Together.inviteWhy(cid); var r = XZ.Together.inviteNow(cid, true); var w = XZ.weather.weather(); var ms = XZ.chat().msgs, m = ms[ms.length - 1]; var out = { w0: w0, ok: r && r.ok, w: w, kind: m && m.kind, st: m && m.invite && m.invite.state }; if (m && m.invite && m.invite.state === 'wait') m.invite.state = 'ignored'; XZ.touch(); return out; })()`).then(r => r.w0 === '' && r.ok === true && r.w === 'snow' && r.kind === 'invite' && r.st === 'wait'));
    ok('权限关（TA 陪你解压）：why＝perm',
      await ev(`(function(){ var cid = XZ.contactId(); XZ.permSet('calm', false, cid); var w = XZ.Together.inviteWhy(cid); XZ.permSet('calm', true, cid); return w; })()`) === 'perm');
    await ev(`XZ.Together.reset()`);

    await sweepHello();
    console.log('\n=== C. 打雪仗 ===');
    await sleep(400);
    const d0 = await ev(`(function(){ var r = XZ.Together.startFight(XZ.contactId()); return { r: r, layer: !!document.querySelector('.cx-sf'), hud: !!document.querySelector('.sf-hud'), ta: !!document.querySelector('.sf-ta .sf-ta-ava'), you: !!document.querySelector('.sf-you .sf-you-ava'), tip: !!document.querySelector('.sf-zones') }; })()`);
    ok('开局：雪仗层挂上、计分条、他、你自己那一枚与两个大区的说明都在', d0.r && d0.r.ok === true && d0.layer && d0.hud && d0.ta && d0.you && d0.tip, d0);
    await sleep(500);
    await shot('together_fight.png');
    /* 真点他一下（顺手把「那一点最上面是谁」一起量出来：点不动时先看这个） */
    const d1 = await ev(`(function(){
      var f = XZ.Together.fight(), r = document.querySelector('.cx-sf').getBoundingClientRect();
      var x = r.left + f.taX, y = r.top + f.taY, el = document.elementFromPoint(x, y);
      var t = document.querySelector('.sf-ta'), rr = t.getBoundingClientRect();
      return { x: x, y: y, mine: f.mine, taX: f.taX, taY: f.taY, px: f.px, py: f.py,
        layer: { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
        taC: { cx: Math.round(rr.left + rr.width / 2), cy: Math.round(rr.top + rr.height / 2) },
        top: el ? (String(el.className) || el.tagName) : '' };
    })()`);
    console.log('  [probe] ' + JSON.stringify(d1));
    await click(d1.x, d1.y);
    await sleep(420);
    const d2 = await ev(`(function(){ var f = XZ.Together.fight(); return { mine: f.mine, ouch: !!document.querySelector('.sf-ta.is-ouch') }; })()`);
    ok('真点他身上：打中 ＋1（他「嗷」一下）', d2.mine === d1.mine + 1, { before: d1.mine, after: d2.mine, ouch: d2.ouch });

    /* 他扔过来是「瞄着你站的地方」：圈落在你脚下，不是随便一块地 */
    const gotMark = await until(`!!document.querySelector('.sf-mark')`, 4600);
    const d3 = await ev(`(function(){
      var f = XZ.Together.fight();
      var mk = document.querySelector('.sf-mark'), atYou = mk ? mk.classList.contains('is-at-you') : false;
      return { got: !!mk, atYou: atYou, mx: f.mark && Math.round(f.mark.x), my: f.mark && Math.round(f.mark.y),
        px: Math.round(f.px), py: Math.round(f.py), theirs: f.theirs, dodges: f.dodges };
    })()`);
    ok('他扔的落点圈正压在你脚下（他瞄着你，不是随便扔一块地）',
      gotMark && d3.got && d3.atYou === true && Math.abs(d3.mx - d3.px) <= 2 && Math.abs(d3.my - d3.py) <= 2, d3);

    /* 真点别处＝跑开：这一颗打在你刚才站的地方，他的分不动，记一次躲开 */
    const away = await ev(`(function(){
      var r = document.querySelector('.cx-sf').getBoundingClientRect();
      return { x: r.left + r.width * 0.18, y: r.top + r.height * 0.86, theirs: XZ.Together.fight().theirs };
    })()`);
    await click(away.x, away.y);
    await sleep(160);
    const moved = await ev(`(function(){ var f = XZ.Together.fight(); return { px: Math.round(f.px), py: Math.round(f.py) }; })()`);
    const dodged = await until(`XZ.Together.fight().dodges >= 1`, 1800);
    const d4 = await ev(`(function(){ var f = XZ.Together.fight(); return { theirs: f.theirs, dodges: f.dodges, mark: !!document.querySelector('.sf-mark') }; })()`);
    ok('真点别处：人跑过去了（站位变了）', moved.px !== d3.px || moved.py !== d3.py, { from: { px: d3.px, py: d3.py }, to: moved });
    ok('跑开就躲掉了：这一颗砸在原来的位置，他的分不动、记一次躲开',
      dodged === true && d4.theirs === away.theirs && d4.dodges >= 1, d4);

    /* 站着不动：下一颗砸在身上（他的账 +1，整层抖一下） */
    const d5a = await ev(`(function(){ var f = XZ.Together.fight(); return { theirs0: f.theirs }; })()`);
    ok('站着不动就被糊一脸（他的账 +1）', await (async () => {
      const got = await until(`!!document.querySelector('.sf-mark')`, 5000);
      if (!got) return false;
      return await until(`XZ.Together.fight().theirs >= ${d5a.theirs0 + 1}`, 2400);
    })());
    /* 用户当场报：「打雪仗的页面为什么没有隐藏聊天记录」——整页之后这一条必须反向守着：
       挂在 #app、底色不透明（alpha 1）、顶栏与输入栏所在的点最上面都是它。 */
    ok('雪仗是一整页：挂在 #app、底是实色、顶栏与输入栏都被它盖住（z100）', await ev(`(function(){
      var l = document.querySelector('.cx-sf'); if (!l) return false;
      var cs = getComputedStyle(l), b = cs.backgroundColor, r = l.getBoundingClientRect();
      var top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(70, r.height * .1));
      var bot = document.elementFromPoint(r.left + r.width / 2, r.bottom - 24);
      var inside = function(el){ return !!el && !!el.closest && !!el.closest('.cx-sf'); };
      return { app: l.parentElement && l.parentElement.id, z: Number(cs.zIndex), bg: b,
        top: top ? String(top.className || top.tagName) : '', bot: bot ? String(bot.className || bot.tagName) : '',
        ok: l.parentElement && l.parentElement.id === 'app' && Number(cs.zIndex) >= 100 &&
          /^rgb\\(/.test(b) && !/rgba\\(.*,\\s*0\\)$/.test(b) && inside(top) && inside(bot) };
    })()`).then(v => v && v.ok === true), await ev(`(function(){ var l = document.querySelector('.cx-sf');
      var r = l.getBoundingClientRect(); return { parent: l.parentElement && l.parentElement.id,
        z: getComputedStyle(l).zIndex, bg: getComputedStyle(l).backgroundColor,
        w: Math.round(r.width), h: Math.round(r.height) }; })()`));
    /* 转屏／分屏换盒子大小：你自己那枚不能留在旧盒子的坐标上（会挤出屏外，320 实拍真踩过）。
       缩到 320×640 量一次，再恢复量具的 430×900。 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
    await sleep(360);
    const fl = await ev(`(function(){ var f = XZ.Together.fight(); var l = document.querySelector('.cx-sf');
      var r = l.getBoundingClientRect(); var you = document.querySelector('.sf-you'); var yr = you.getBoundingClientRect();
      return { px: Math.round(f.px), py: Math.round(f.py), w: Math.round(r.width), h: Math.round(r.height),
        yx: Math.round(yr.left + yr.width / 2 - r.left), yy: Math.round(yr.top + yr.height / 2 - r.top) }; })()`);
    ok('改尺寸后站位重新夹回场地（你自己那枚还在屏内）',
      fl.w === 320 && fl.px >= 30 && fl.px <= fl.w - 30 && fl.py >= fl.h * 0.52 + 7 && fl.py <= fl.h - 61 &&
      fl.yx >= 20 && fl.yx <= fl.w - 20 && fl.yy >= fl.h * 0.52 && fl.yy <= fl.h - 20, fl);
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await sleep(360);
    const d5 = await ev(`(function(){ var f0 = XZ.Together.fight(); XZ.Together.endFight('stop'); var ms = XZ.chat().msgs, sys = ''; for (var i = ms.length - 1; i >= 0; i--) { if (ms[i].from === 'system' && /雪仗 /.test(ms[i].text || '')) { sys = ms[i].text; break; } } return { f0: f0, layer: !!document.querySelector('.cx-sf'), sys: sys, last: ms[ms.length-1] && ms[ms.length-1].text }; })()`);
    ok('收工：层收走、聊天里留一条比分（系统行）与一句他的收场', d5.layer === false && /雪仗 \d+ : \d+/.test(d5.sys || '') && /不打了|雪仗/.test(d5.last || ''), d5);
    ok('雪仗不再挑天气：晴天自动切雪天直接开；群聊仍打不了',
      await ev(`(function(){
        var cid = XZ.contactId();
        XZ.season.setWeather('clear');
        var w1 = XZ.Together.fightWhy(cid);
        var r = XZ.Together.startFight(cid);
        var w = XZ.weather.weather();
        var layer = !!document.querySelector('.cx-sf');
        XZ.Together.endFight('stop');
        var cur = XZ.contactId();
        var G = XZ.addContact({kind:'group', name:'雪仗测试群', members:[{id:cur, name:'甲'}]}).id;
        var w2 = XZ.Together.fightWhy(G);
        XZ.data.contacts = XZ.data.contacts.filter(function(c){ return c.id !== G; });
        XZ.touch();
        return { weather: w1, ok: r && r.ok, w: w, layer: layer, group: w2 };
      })()`).then(r => r.weather === '' && r.ok === true && r.w === 'snow' && r.layer === true && r.group === 'group'));

    await sweepHello();
    console.log('\n=== D. 泡泡里「他在场」 ===');
    const e0 = await ev(`(function(){
      XZ.Bubbles.start(); XZ.Bubbles.spawn(4);
      return { playing: XZ.Bubbles.playing(), n: XZ.Bubbles.count(), ta0: XZ.Bubbles.taScore() };
    })()`);
    ok('吹泡泡开局：层里有泡泡、TA 的账从 0 起', e0.playing === true && e0.n >= 3 && e0.ta0 === 0, e0);
    const e1 = await ev(`(function(){ var ok = XZ.Bubbles.taPop(); return { ok: ok, ta: XZ.Bubbles.taScore(), score: XZ.Bubbles.score(),
      hudTa: (function(){ var x = document.querySelector('.cx-bub-hud-ta'); return x ? { hidden: x.hidden, txt: x.textContent.replace(/\\s+/g,' ').trim() } : null; })(),
      plus: !!document.querySelector('.cx-bub-plus.is-ta'), ring: !!document.querySelector('.cx-bub-burst.is-ta') }; })()`);
    ok('TA 伸手戳一个：他 +1、你不加分、计分条亮出「TA 1」、圈破与被戳的记号都是他那款',
      e1.ok === true && e1.ta === 1 && e1.score === 0 && e1.hudTa && e1.hudTa.hidden === false && /TA 1/.test(e1.hudTa.txt) && e1.plus, e1);
    const e2 = await ev(`(function(){ XZ.Bubbles.taPop(); return XZ.Bubbles.taScore(); })()`);
    ok('再戳一个：2', e2 === 2, e2);
    /* 结算句带上他（先自己戳一个，免得「0 分且不到 2.5 秒」那一闸把结算吞掉） */
    const e3 = await ev(`(function(){
      var b = document.querySelector('.cx-bub'); if (b) { var r = b.getBoundingClientRect(); XZ.Bubbles.mount; }
      return { score: XZ.Bubbles.score(), ta: XZ.Bubbles.taScore() };
    })()`);
    await ev(`(function(){
      var b = document.querySelector('.cx-bub');
      if (b) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 1, clientY: 1, pointerId: 9, isPrimary: true }));
      return XZ.Bubbles.score();
    })()`);
    await sleep(120);
    await ev(`XZ.Bubbles.stop()`);
    await sleep(320);
    const e4 = await ev(`(function(){ var ms = XZ.chat().msgs; for (var i = ms.length - 1; i >= 0; i--) if (ms[i].toy === 'bubbles') return ms[i].text; return ''; })()`);
    ok('一局收口那条系统行也报他的份（「…（TA 也戳了 N 个。）」）', /也戳了 \d+ 个/.test(e4), e4);

    await sweepHello();
    console.log('\n=== E. 小册入口 ===');
    await ev(`XZ.Together.reset(); XZ.season.setWeather('snow'); XZ.openDrawer(); 1`);
    await sleep(420);
    await ev(`document.querySelector('.drawer .dw-relax').click()`);
    await sleep(520);
    const f0 = await ev(`(function(){
      var acts = [].slice.call(document.querySelectorAll('.calm-sheet [data-calm-act]'));
      return { titles: acts.map(function (b) { return b.getAttribute('data-calm-act'); }),
        dis: acts.map(function (b) { return b.disabled; }) };
    })()`);
    ok('小册里五行动作：擦玻璃、让 TA 来邀你、打雪仗、踩一脚（雪天都可点）',
      f0.titles.join(',') === 'fog,invite,step,fight' && f0.dis.every(d => d === false), f0);
    await ev(`document.querySelector('.calm-sheet [data-calm-act="invite"]').click()`);
    await sleep(420);
    const f1 = await ev(`(function(){ var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { sheet: !!document.querySelector('.calm-sheet'), kind: m.kind, state: m.invite && m.invite.state }; })()`);
    ok('真点「让 TA 来邀你」：小册收起、聊天里落一张邀请卡', f1.sheet === false && f1.kind === 'invite' && f1.state === 'wait', f1);
    await ev(`XZ.Together.reset(); XZ.openDrawer(); 1`);
    await sleep(420);
    await ev(`document.querySelector('.drawer .dw-relax').click()`);
    await sleep(520);
    await ev(`document.querySelector('.calm-sheet [data-calm-act="fight"]').click()`);
    await sleep(520);
    const f2 = await ev(`(function(){ return { sheet: !!document.querySelector('.calm-sheet'), layer: !!document.querySelector('.cx-sf') }; })()`);
    ok('真点「打雪仗」：小册收起、雪仗层当场开', f2.sheet === false && f2.layer === true, f2);
    await ev(`XZ.Together.endFight('stop')`);
    await ev(`XZ.Together.reset()`);

    console.log('\n=== F. 换页收干净 ===');
    await ev(`(function(){ XZ.Together.inviteNow(XZ.contactId(), true); return 1; })()`);
    await sleep(300);
    await ev(`(function(){ document.querySelector('#chatList .invitec .ivc-yes').click(); return 1; })()`);
    await sleep(700);
    const g0 = await ev(`XZ.Together.state().on`);
    await ev(`XZ.go('cards')`);
    await sleep(900);
    const g1 = await ev(`(function(){ return { on: XZ.Together.state().on, hud: !!document.querySelector('.inv-hud'), layer: !!document.querySelector('.cx-sf') }; })()`);
    ok('会话开着时切页：会话收掉、计分条不留', g0 === true && g1.on === false && g1.hud === false, g1);
    await ev(`XZ.go('home')`);
    await sleep(700);
    const g2 = await ev(`(function(){ var c = document.querySelector('#chatList .invitec'); return { has: !!c, st: c && c.getAttribute('data-invite-state') }; })()`);
    ok('回到聊天页：那张卡还在（记成 done），不会又开一场', g2.has === true && g2.st === 'done', g2);

    console.log('\n=== G. 踩雪真入口与随机邀请 ===');
    /* G1：不进会话也一样能踩——三脚（真入口 calm.onStep，与 weather 层同一条路），
       TA 应当过来跟着踩（概率在测试里按住）。 */
    await ev(`(function(){
      XZ.Together.reset(); localStorage.removeItem('xz-calm');
      window.__r0 = Math.random; Math.random = function () { return 0; };
      return 1;
    })()`);
    const gs2 = await ev(`(function(){
      var v = document.querySelector('.stage > .view.cx').getBoundingClientRect();
      var x = v.left + v.width * .5, y = v.top + v.height * .6;
      XZ.Calm.onStep('snow', x, y);
      XZ.Calm.onStep('snow', x + 24, y + 12);
      XZ.Calm.onStep('snow', x - 18, y + 20);
      var p = XZ.Calm.probe();
      return { on: !!(p && p.step && p.step.on), steps: (p && p.step && p.step.steps) || 0,
        joins: (p && p.step && p.step.joins) || 0, hits: (p && p.step && p.step.hits) || 0, w: p && p.weather };
    })()`);
    ok('不进会话也能踩：连踩三下，TA 过来一起踩（calm 真入口）', gs2.on === true && gs2.joins >= 1, gs2);
    await ev(`(function(){ XZ.Calm.reset(); Math.random = window.__r0; return 1; })()`);

    /* G2：你发完一句话，随机邀请那一路应当把卡递过来（冷却清掉、概率按住）。 */
    await ev(`(function(){
      XZ.Together.reset();
      window.__r0 = Math.random; Math.random = function () { return 0; };
      try { Object.defineProperty(navigator, 'webdriver', { get: function () { return false; }, configurable: true }); } catch (e) {}
      XZ.Together.onUserSend(XZ.contactId());
      return 1;
    })()`);
    const gs3 = await until(`document.querySelector('#chatList .invitec[data-invite-state="wait"]') !== null`, 12000);
    ok('发完话也会来邀：等几秒落一张邀请卡（不再只等 asTick 那一拍）', gs3 === true, await ev(`(function(){ var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { kind: m && m.kind, st: m && m.invite && m.invite.state }; })()`));
    await ev(`(function(){ XZ.Together.reset(); Math.random = window.__r0; return 1; })()`);

    console.log('\n=== H. 雪光（glow）也能踩 · TA 脚步不再哑（2026-12-07） ===');
    /* 用户实报：「邀请让 ta 踩雪，联系人踩雪没有声音，而且我自己不能点击踩」。
       病根两条：① together 的 stepKindNow 认 glow（雪光天邀请照发、TA 照踩），
       但 winter 当时不认 glow、雪光又不铺雪地面——用户点哪儿都不算踩；
       ② taStep 的闸当时比 weatherTap 严一档：wxOn／底噪关＝TA 整段哑。
       2026-12-11 两声都归「天气互动音」wxTouch 那一本账了。 */
    ok('winter：雪光也算地上（groundKindOf 认 glow）',
      /function groundKindOf\(t\)[\s\S]{0,200}'glow'/.test(wtr));
    ok('winter：雪光没有雪地面时拿 .atmo 当雪面；涟漪层也回落（不跟着哑）',
      /雪光不铺 \.atmo-snowfield/.test(wtr) &&
      /atmoQ\('\.atmo-snowfield'\) \|\| document\.querySelector\('\.atmo'\)/.test(wtr));
    const tasrc = (snd.match(/XZ\.sound\.taStep = function[\s\S]*?\n  \};/) || [''])[0];
    ok('sound：TA 那一脚与天气互动音同一本账（wxTouch），不再看按钮音／底噪',
      /cfg\('wxTouch'\)/.test(tasrc) && !/cfg\('tap'\)/.test(tasrc) &&
      !/wxOn === false/.test(tasrc) && !/playTap\('boing'/.test(tasrc));
    /* 动态：雪光天开一场，真点空白——修复前点哪儿都不进账；现在一脚就该进（mine +1）。
       反向对照：同一记点在晴天里（整幅都是「sun」，sun 不算踩脚），mine 不动——
       证明量的是「是不是雪地」这道闸，不是永远绿。 */
    await ev(`(function(){
      XZ.Together.reset();
      var ms = XZ.chat().msgs;
      for (var i = ms.length - 1; i >= 0; i--) { var m = ms[i]; if (m && m.kind === 'invite' && m.invite && m.invite.state === 'wait') m.invite.state = 'ignored'; }
      XZ.season.setWeather('glow'); XZ.touch(); return 1;
    })()`);
    await sleep(700);
    const h0 = await ev(`(function(){
      var w = XZ.weather.weather();
      var r = XZ.Together.inviteNow(XZ.contactId(), true);
      if (!r.ok) return { w: w, ok: false, why: XZ.Together.inviteWhy(XZ.contactId()) };
      var ac = XZ.Together.accept(r.mid);
      var st = XZ.Together.state();
      return { w: w, ok: true, accepted: ac, on: st.on, mine: st.mine };
    })()`);
    ok('雪光天邀得起来、接了就开场', h0.ok === true && h0.w === 'glow' && h0.on === true, h0);
    const hv = await rectOf('.stage > .view.cx');
    await click(hv.x + hv.w * .5, hv.y + hv.h * .58);
    await sleep(320);
    const h1 = await ev(`XZ.Together.state().mine`);
    ok('雪光天真点空白＝踩一脚（会话 mine 进账）', h1 >= 1, h1);
    await ev(`XZ.season.setWeather('clear'); XZ.touch(); 1`);
    await sleep(500);
    await click(hv.x + hv.w * .5, hv.y + hv.h * .58);
    await sleep(320);
    const h2 = await ev(`XZ.Together.state().mine`);
    ok('反向：晴天里同一记不算踩脚（sun 不在 STEP_KIND，mine 不动）', h2 === h1, { glow: h1, clear: h2 });
    await ev(`(function(){ XZ.Together.endSession('stop'); XZ.Together.reset(); XZ.season.setWeather('snow'); XZ.touch(); return 1; })()`);
    await sleep(300);

    console.log('\n=== 零异常 ===');
    ok('运行期没有未捕获异常', errs.length === 0, errs.slice(0, 4));
  } catch (e) {
    fail++;
    console.log('  HARNESS ERROR ' + (e && e.message));
  } finally {
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); srv.close();
  }
})();

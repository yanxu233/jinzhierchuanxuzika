/* ===========================================================
   _smoke_redpacket.cjs — 红包（2026-11-21 礼帖重排，带反向对照）
   跑法：node tools/_smoke_redpacket.cjs（自起 8792 server）

   量这些：
    1. 入口：底栏第二行第三枚＝红包（data-act="rp"，信封图标），
       拍一拍钮已从底栏撤下；字卡抽屉里那枚（cd-poke）也删了（2026-11-18 用户），
       拍一拍面板改从「点 TA 头像」进，功能没丢（能打开、还有「只是拍一拍」）。
   2. 面板形制（2026-11-21 礼帖）：抬头「红包 · 名字」＋「写一张红包」／
      2026-12-04 起只有「我发」这一路（「我发 / TA 发」两枚页签撤掉，抬头写「给「X」的红包」）／
      金额是一个大输入框（#rpAmt，没有 #rpCustom）／中文大写跟着写／
      六枚常用数＋抽一个／留言一条书写线（2026-12-04 起不再有「从字卡库挑一句」）／
      余额小字／「寄出」；封面搬去设置背面（正面没有上传行）。
   3. 我发红包：点 5.2 元 ＋留言 → 发送 → 面板收起、my 扣 520 分、
      聊天多一张 .rp-card（data-side=out、待领取、留言在卡上）。
   4. TA 处置（XZ.rpRespond，钉住 Math.random）：
      0.5 → received 分支（ta 入账、卡 opened、聊天有「领取了你的红包」回执）；
      0.1 → returned 分支（my 退款、卡带 expired 态）。
   5. 我领 TA 发的：点卡 → received、my 入账、「红包到账，余额 +…」回执。
      【反向对照】把 XZ.rpWalletAdd 换成空函数再点 → 状态照样转、
      但钱包一分没动 —— 证明量具抓得住「领取没接线」。
   6. 长按退回：pointerdown 550ms → 站内确认框 → 退回 → returned、ta 入账。
   7. 过期：ts 落后 25h 的待领卡，重进聊天页（mount 跑 XZ.rpSweep）
      → expired、退款。【反向对照】没过期（刚发的）重进后仍是待领取。
   8. 申请余额 sheet：申请 10 元 → my +1000 分。
   9. 设置背面：概率/每日上限落进 settings.rpAuto（XZ.rpAutoCfg 读得回）；
      TA 的封面两格（随机封面 / 默认素纸）互相对齐，落盘只存 coverPct（2026-12-04）。
   10. TA 自动红包（XZ.rpAutoTry，钉概率=100）：
       调一次 → ~2s 内 TA 的红包卡落地、ta 扣款、当日计数 +1；
       【反向对照】pct=0 时调它 → 一条都不落。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8792;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-redpacket-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' +
          String((d && d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      const dbg = await ev(`location.href + ' :: XZ=' + typeof window.XZ + ' :: view=' + !!document.querySelector('.view.cx')`).catch(e => 'ev失败: ' + e.message);
      throw new Error('导航超时 :: ' + dbg);
    };
    const lastRpCard = `document.querySelector('#chatList .rp-card:last-of-type') || document.querySelector('#chatList .rp-card')`;
    const msgsOf = () => ev(`XZ.chat().msgs`);

    console.log('\n=== 红包（mochi 设计：面板 / 卡片 / 账本 / 自动红包） ===');
    await nav();
    /* 23 点后本地钟会触发「夜里免打扰」确认框，挡掉长按退回那两拍——测试里先把这档关掉。 */
    await ev(`XZ.nightSetMode && XZ.nightSetMode('off'); var b=document.querySelector('.confirm [data-r="off"]'); if(b) b.click(); var c=document.querySelector('.confirm'); if(c&&c.parentNode) c.parentNode.removeChild(c); 1`);
    await sleep(120);

    /* ---- 1. 入口：替换与保留 ---- */
    ok('底栏第三枚现在是红包（data-act="rp"，带信封 svg）',
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="rp"]');return !!b && !!b.querySelector('svg path') && !!b.querySelector('circle');})()`));
    ok('底栏里已没有拍一拍钮（data-act="poke" 撤下）',
      await ev(`!document.querySelector('.cx-nav [data-act="poke"]')`));
    ok('字卡抽屉里已没有拍一拍入口（2026-11-18 用户删掉那枚；#cdPanel 关着或开着都不得出现）',
      await ev(`(function(){var p=document.querySelector('#cdPanel');return !p || p.hidden || p.innerHTML === '' || !p.querySelector('[data-act="cd-poke"]');})()`));
    await sleep(200);
    ok('拍一拍面板没删：点 TA 头像照常打开（「只是拍一拍」还在）',
      await ev(`(async function(){XZ.push('ta', '拍一拍从头像进'); XZ.touch(); await new Promise(function(r){var c=document.querySelector('.msg.msg-in .mav'); c&&c.click(); setTimeout(r,300);}); var p=document.querySelector('#pokePanel'); return !p.hidden && !!p.querySelector('.pk-i .pk-say') && p.querySelector('.pk-i .pk-say').textContent==='只是拍一拍';})()`));
    await ev(`(function(){var b=document.querySelector('#pokePanel [data-act="pk-close"]'); if(b) b.click(); return true;})()`);
    await sleep(200);

    /* ---- 2. 红包面板形制（2026-11-21 礼帖重排） ---- */
    await ev(`document.querySelector('.cx-nav [data-act="rp"]').click()`);
    await sleep(300);
    ok('红包面板开着', await ev(`!document.querySelector('#rpPanel').hidden`));
    ok('抬头是「红包 · 联系人」',
      await ev(`(function(){var t=document.querySelector('#rpPanel .stk-t');return !!t && t.textContent.indexOf('红包 · ')===0;})()`));
    ok('余额行在（余额 X 元 · TA 的余额 · 点这里申请）',
      await ev(`(function(){var b=document.querySelector('#rpPanel .rp-balance');return !!b && b.textContent.indexOf('余额 ')===0 && b.textContent.indexOf('的余额 ')>=0 && b.textContent.indexOf(' · 点这里申请')>=0 && b.textContent.indexOf('元')>=0 && b.textContent.indexOf('心意币')<0;})()`));
    ok('全站文案不再出现「心意币」',
      await ev(`document.body.textContent.indexOf('心意币')<0`));
    ok('「我发 / TA 发」两枚页签已撤（2026-12-04 用户：这一页只写我发的帖）',
      await ev(`(function(){var p=document.querySelector('#rpPanel');var t=p.querySelector('#rpTo');return !p.querySelector('[data-rpside]') && t.textContent.indexOf('给「')===0 && t.textContent.indexOf('以「')<0;})()`));
    ok('六枚常用数（5.2 元 … 5200 元，一排小字）',
      await ev(`document.querySelectorAll('#rpPanel .rp-amt[data-rpfen]').length===6`));
    ok('抽一个／留言／发送 都在（金额不再是「预览 + 自定义」两套）',
      await ev(`(function(){var p=document.querySelector('#rpPanel');return !!p.querySelector('.rp-amt.rand') && !!p.querySelector('#rpWish') && !!p.querySelector('[data-act="rp-send"]') && !!p.querySelector('#rpAmt') && p.querySelector('#rpAmt').tagName==='INPUT' && !p.querySelector('#rpCustom');})()`));
    ok('礼帖抬头写「写一张红包」、发送钮写「寄出」',
      await ev(`(function(){var t=document.querySelector('#rpPanel .stk-t b');var s=document.querySelector('#rpPanel [data-act="rp-send"]');return !!t && t.textContent==='写一张红包' && !!s && s.textContent.indexOf('寄出')===0 && s.textContent.indexOf('盖印')<0;})()`));
    /* 大写金额：金额输入框写什么，纸上就写什么（52 元 → 伍拾贰元整）。 */
    await ev(`(function(){var i=document.querySelector('#rpAmt');i.value='52.00';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    ok('中文大写当场跟着写：52.00 → 伍拾贰元整',
      await ev(`document.querySelector('#rpUpper').textContent==='伍拾贰元整'`),
      await ev(`document.querySelector('#rpUpper').textContent`));
    ok('发送钮带上数额（· ¥52.00）',
      await ev(`document.querySelector('#rpSendAmt').textContent.indexOf('52.00')>=0`));
    ok('【反向对照】空金额不写大写，只给一句提示',
      await ev(`(function(){var i=document.querySelector('#rpAmt');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));var u=document.querySelector('#rpUpper');return u.classList.contains('hint') && u.textContent.indexOf('写个数')>=0;})()`));
    /* 2026-12-04 用户圈图：「从字卡库挑一句」整行删掉（画蛇添足）。反向断言。 */
    ok('【反向】留言下不再有「从字卡库挑一句」那行（连 #rpLib 与计数一起撤）',
      await ev(`(function(){var p=document.querySelector('#rpPanel');return !p.querySelector('[data-act="rp-lib"]') && !p.querySelector('#rpLib') && !p.querySelector('#rpLibN') && !p.querySelector('.rp-wishacts') && p.textContent.indexOf('从字卡库挑一句')<0 && p.textContent.indexOf('字卡库还是空的')<0;})()`));
    ok('留言那条书写线还在，占位只说「写一句心意」',
      await ev(`(function(){var w=document.querySelector('#rpWish');return !!w && w.placeholder==='写一句心意';})()`));
    /* 留言字数（2026-12-04）：写着给 N/40，满 40 变色，空着 hidden 不占位。 */
    ok('留言字数：写着给 N/40、满 40 变色、清空后收起',
      await ev(`(function(){
        var w=document.querySelector('#rpWish'), n=document.querySelector('#rpWishN');
        if(!n) return false;
        w.value='今天也想你'; w.dispatchEvent(new Event('input',{bubbles:true}));
        var a=!n.hidden && n.textContent==='5/40' && !n.classList.contains('is-full');
        w.value=new Array(41).join('字'); w.dispatchEvent(new Event('input',{bubbles:true}));
        var b=n.textContent==='40/40' && n.classList.contains('is-full');
        w.value=''; w.dispatchEvent(new Event('input',{bubbles:true}));
        return a && b && n.hidden && n.textContent==='';
      })()`));
    /* 抽一个（2026-12-04 用户）：要跟「联系人发红包」完全一样，就是全幅随机——
       不是只挑有意味的数，也不能只抽到 200 元以内。 */
    ok('抽一个＝全幅随机（1 分~5.2 万元，且不只有六枚常用数）',
      await ev(`(function(){
        var sp=[520,1314,5200,52000,131400,520000], other=0, min=1e12, max=0, okv=true;
        for(var i=0;i<40;i++){
          document.querySelector('#rpPanel .rp-amt.rand').click();
          var f=Math.round(parseFloat(document.querySelector('#rpAmt').value)*100);
          if(!(f>=1 && f<=5200000)) okv=false;
          if(f<min)min=f; if(f>max)max=f;
          if(sp.indexOf(f)<0) other++;
        }
        return okv && other>0 && max>20000;
      })()`));
    ok('抽中的数正好是六枚之一时，那一枚跟着点亮（别的档不亮）',
      await ev(`(function(){
        var arr=[].slice.call(document.querySelectorAll('#rpPanel .rp-picks .rp-amt[data-rpfen]'));
        for(var i=0;i<40;i++){
          document.querySelector('#rpPanel .rp-amt.rand').click();
          var f=Math.round(parseFloat(document.querySelector('#rpAmt').value)*100);
          var m=arr.filter(function(x){return Number(x.dataset.rpfen)===f;})[0];
          var sels=arr.filter(function(x){return x.classList.contains('sel');});
          if(m){ if(sels.length!==1 || sels[0]!==m) return false; }
          else if(sels.length) return false;
        }
        return true;
      })()`));
    /* 封面 2026-11-21 从正面搬去「设置」背面：正面不许再出现上传行。 */
    ok('封面已搬走：正面没有上传/删封面行',
      await ev(`(function(){var p=document.querySelector('#rpPanel');return !p.querySelector('[data-act="rp-cover-up"]') && !p.querySelector('[data-cover-prev]');})()`));

    /* ---- 3. 我发红包 ---- */
    const w0 = await ev(`XZ.rpWallet().my`);
    await ev(`(function(){var b=document.querySelector('#rpPanel .rp-amt[data-rpfen="520"]'); b.click(); return true;})()`);
    await ev(`(function(){document.querySelector('#rpWish').value='给你买糖吃'; return true;})()`);
    await ev(`(function(){document.querySelector('#rpPanel [data-act="rp-send"]').click(); return true;})()`);
    await sleep(350);
    ok('发送后面板收起', await ev(`document.querySelector('#rpPanel').hidden`));
    const w1 = await ev(`XZ.rpWallet().my`);
    ok('my 扣 520 分（5.2 元）', w1 === w0 - 520, w0 + ' -> ' + w1);
    const sent = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp')return ms[i];}return null;})()`);
    ok('落了一条 kind:rp 的消息（pending、wish 在）',
      !!sent && sent.rp && sent.rp.status === 'pending' && sent.rp.wish === '给你买糖吃' && sent.rp.fen === 520,
      JSON.stringify(sent && sent.rp));
    await sleep(250);
    ok('聊天里画出红包卡：data-side=out、待领取、留言在卡上',
      await ev(`(function(){var c=` + lastRpCard + `;if(!c)return false;var t=c.textContent;return c.dataset.side==='out' && t.indexOf('待')>=0 && t.indexOf('领取')>=0 && t.indexOf('给你买糖吃')>=0 && t.indexOf('5.20')>=0 && t.indexOf('元')>=0 && t.indexOf('红包')>=0 && t.indexOf('心意币')<0;})()`),
      await ev(`(` + lastRpCard + `||{}).textContent`));
    /* 2026-11-21 卡面重排：题签短笺（竖题签 + 稿纸线上的留言），旧票根卡头/卡尾退场。
       ⚠ 卡上不盖印（用户：「为什么红包里还要显示【封】，莫名其妙的设计」）——状态只说一次。 */
    ok('卡是题签短笺：竖题签＋稿纸留言，金额一行（大写已撤），旧票根卡头卡尾与「封」印都没回来',
      await ev(`(function(){var c=` + lastRpCard + `;if(!c)return false;var sp=c.querySelector('.rp-spine');return !!sp && sp.textContent==='红包' && !!c.querySelector('.rp-wishwrap') && !c.querySelector('.rp-upperline') && !c.querySelector('.rp-hd') && !c.querySelector('.rp-foot') && !c.querySelector('.rp-seal') && c.textContent.indexOf('封')<0;})()`));

    /* ---- 4. TA 处置：received 分支（钉 random=0.5） ---- */
    const sentId = sent.id;
    const ta0 = await ev(`XZ.rpWallet().ta`);
    await ev(`(function(){var o=Math.random;Math.random=function(){return 0.5;};XZ.rpRespond(${JSON.stringify(sentId)});Math.random=o;return true;})()`);
    await sleep(300);
    const ta1 = await ev(`XZ.rpWallet().ta`);
    ok('received 分支：ta 入账 520 分', ta1 === ta0 + 520, ta0 + ' -> ' + ta1);
    ok('卡转「已领取」（opened 态）',
      await ev(`(function(){var ms=XZ.chat().msgs,m=null;ms.forEach(function(x){if(x.id===${JSON.stringify(sentId)})m=x;});var c=document.querySelector('[data-rp="${sentId}"]');return m.rp.status==='received' && !!c && c.classList.contains('opened') && c.textContent.indexOf('已领取')>=0;})()`));
    ok('聊天里留了「领取了你的红包」回执、写进余额',
      await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].from==='system'&&ms[i].text.indexOf('领取了你的红包')>=0&&ms[i].text.indexOf('余额')>=0&&ms[i].text.indexOf('元')>=0)return true;}return false;})()`));

    /* ---- 4a2. 回执里的称呼（2026-11-18 用户报：「已经设了性别，红包消息还是 TA」）----
       量的是**屏上的字**跟着这一位的称呼走，不是「源码里有没有 taWord」：
       存进去的原文仍是中性的 TA（老记录也是），换词发生在渲染那一刻。
       反向对照一并量：改回「不设置」后应当退回 TA。 */
    const rpSysText = `(function(){var ns=document.querySelectorAll('#chatList .msg.sys span');for(var i=ns.length-1;i>=0;i--){if(ns[i].textContent.indexOf('余额')>=0)return ns[i].textContent;}return '';})()`;
    ok('回执此刻按默认称呼写「TA」',
      (await ev(rpSysText)).indexOf('TA 的余额') >= 0, await ev(rpSysText));
    await ev(`(function(){var c=XZ.contact();XZ.setContact(c.id,{gender:'she'});XZ.touch();return true;})()`);
    await sleep(400);
    const sysShe = await ev(rpSysText);
    ok('设成「她」之后，屏上那行回执当场换成「她」',
      sysShe.indexOf('她的余额') >= 0 && sysShe.indexOf('TA') < 0, sysShe);
    await ev(`(function(){var c=XZ.contact();XZ.setContact(c.id,{gender:''});XZ.touch();return true;})()`);
    await sleep(400);
    ok('【反向对照】改回「不设置」，同一行回到 TA',
      (await ev(rpSysText)).indexOf('TA 的余额') >= 0, await ev(rpSysText));

    /* ---- 4b. TA 处置：returned 分支（钉 random=0.1）＝反向对照 ---- */
    await ev(`(function(){var p=document.querySelector('.cx-nav [data-act="rp"]');p.click();return true;})()`);
    await sleep(300);
    await ev(`(function(){document.querySelector('#rpPanel .rp-amt[data-rpfen="1314"]').click();return true;})()`);
    await ev(`(function(){document.querySelector('#rpPanel [data-act="rp-send"]').click();return true;})()`);
    await sleep(350);
    const sent2 = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].rp.fen===1314)return ms[i];}return null;})()`);
    const myB = await ev(`XZ.rpWallet().my`);
    await ev(`(function(){var o=Math.random;Math.random=function(){return 0.1;};XZ.rpRespond(${JSON.stringify(sent2.id)});Math.random=o;return true;})()`);
    await sleep(300);
    const myA = await ev(`XZ.rpWallet().my`);
    ok('returned 分支：13.14 元退回我的余额（my 回血 1314）',
      myA === myB + 1314, myB + ' -> ' + myA);
    ok('卡转「已退回」、回执在',
      await ev(`(function(){var ms=XZ.chat().msgs,m=null;ms.forEach(function(x){if(x.id===${JSON.stringify(sent2.id)})m=x;});var c=document.querySelector('[data-rp="${sent2.id}"]');return m.rp.status==='returned' && !!c && c.classList.contains('expired') && c.textContent.indexOf('已退回')>=0;})()`));

    /* ---- 5. 我领 TA 发的（+ 反向对照：钱包接线） ---- */
    await ev(`(function(){XZ.push('ta','心意',{kind:'rp',rp:{fen:1314,wish:'心意',status:'pending',ts:Date.now(),cover:0}});XZ.touch();return true;})()`);
    await sleep(350);
    const inc = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].from==='ta')return ms[i];}return null;})()`);
    ok('TA 的红包卡 data-side=in、待领取',
      await ev(`(function(){var c=document.querySelector('[data-rp=${JSON.stringify(inc.id)}]');return !!c && c.dataset.side==='in' && c.textContent.indexOf('待领取')>=0;})()`));
    /* 反向对照：先把账本加钱那一下换成空函数 —— 点了领取，状态照样转、钱一分不动 */
    const myC = await ev(`XZ.rpWallet().my`);
    await ev(`(function(){var o=XZ.rpWalletAdd;XZ.rpWalletAdd=function(){};document.querySelector('[data-rp=${JSON.stringify(inc.id)}]').click();XZ.rpWalletAdd=o;return true;})()`);
    await sleep(300);
    const myD = await ev(`XZ.rpWallet().my`);
    ok('【反向对照】领取没接线（rpWalletAdd 空转）时钱包一分不动',
      myD === myC, myC + ' -> ' + myD);
    ok('【反向对照】此时状态其实已转 received（证明点按通路是通的、空转的是账本）',
      await ev(`(function(){var ms=XZ.chat().msgs,m=null;ms.forEach(function(x){if(x.id===${JSON.stringify(inc.id)})m=x;});return m.rp.status==='received';})()`));
    /* 再来一张真领 */
    await ev(`(function(){XZ.push('ta','心意',{kind:'rp',rp:{fen:520,wish:'心意',status:'pending',ts:Date.now(),cover:0}});XZ.touch();return true;})()`);
    await sleep(350);
    const inc2 = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].from==='ta'&&ms[i].rp.fen===520)return ms[i];}return null;})()`);
    const myE = await ev(`XZ.rpWallet().my`);
    await ev(`document.querySelector('[data-rp=${JSON.stringify(inc2.id)}]').click()`);
    await sleep(300);
    const myF = await ev(`XZ.rpWallet().my`);
    ok('正常领取：my 入账 520 分', myF === myE + 520, myE + ' -> ' + myF);
    ok('「红包到账，余额 +…」回执在',
      await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].from==='system'&&ms[i].text.indexOf('红包到账，余额 +')>=0&&ms[i].text.indexOf('元')>=0)return true;}return false;})()`));

    /* ---- 6. 长按退回 ---- */
    await ev(`(function(){XZ.push('ta','心意',{kind:'rp',rp:{fen:99,wish:'心意',status:'pending',ts:Date.now(),cover:0}});XZ.touch();return true;})()`);
    await sleep(350);
    const inc3 = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].from==='ta'&&ms[i].rp.fen===99)return ms[i];}return null;})()`);
    const taB = await ev(`XZ.rpWallet().ta`);
    await ev(`(function(){var c=document.querySelector('[data-rp=${JSON.stringify(inc3.id)}]');c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return true;})()`);
    await sleep(700); /* 越过 550ms 长按闸 */
    /* 2026-11-28 手势收编：计时到只置旗，手指还按着不许弹确认框（WebView 铁律）。 */
    ok('按住不松手不弹确认框', await ev(`!document.querySelector('.confirm h3')`));
    await ev(`(function(){var c=document.querySelector('[data-rp=${JSON.stringify(inc3.id)}]'); if(c){c.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));c.dispatchEvent(new PointerEvent('pointerleave',{bubbles:true}));} return true;})()`);
    await sleep(120);
    ok('长按弹站内确认框「退回这个红包？」',
      await ev(`(function(){var h=document.querySelector('.confirm h3');return !!h && h.textContent.indexOf('退回这个红包')>=0;})()`));
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); return true;})()`);
    await sleep(300);
    const taA = await ev(`XZ.rpWallet().ta`);
    ok('退回：ta 入账 99 分', taA === taB + 99, taB + ' -> ' + taA);
    ok('卡转「已退回」',
      await ev(`(function(){var ms=XZ.chat().msgs,m=null;ms.forEach(function(x){if(x.id===${JSON.stringify(inc3.id)})m=x;});return m.rp.status==='returned';})()`));

    /* ---- 7. 过期清扫（含反向对照） ---- */
    await ev(`(function(){XZ.push('ta','旧红包',{kind:'rp',rp:{fen:777,wish:'心意',status:'pending',ts:Date.now()-25*3600*1000,cover:0}});XZ.push('ta','新红包',{kind:'rp',rp:{fen:66,wish:'心意',status:'pending',ts:Date.now(),cover:0}});XZ.touch();return true;})()`);
    /* save 是 120ms 防抖：不等它落盘就刷新＝这两条根本没进 localStorage，量具空转 */
    await ev(`XZ.flush ? XZ.flush() : XZ.save()`);
    await sleep(300);
    const taC = await ev(`XZ.rpWallet().ta`);
    await nav(); /* 重进聊天页＝mount 跑 rpSweep */
    await sleep(300);
    const taD = await ev(`XZ.rpWallet().ta`);
    ok('过期清扫：25h 前的 777 分退回 ta', taD === taC + 777, taC + ' -> ' + taD);
    ok('旧卡转「已过期 · 退回」',
      await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].rp.fen===777)return ms[i].rp.status==='expired';}return false;})()`));
    ok('【反向对照】刚发的 66 分不扫（仍是待领取、钱不动）',
      await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].rp.fen===66)return ms[i].rp.status==='pending';}return false;})()`));

    /* ---- 8. 申请余额 ---- */
    await ev(`document.querySelector('.cx-nav [data-act="rp"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#rpPanel [data-act="rp-edit"]').click()`);
    await sleep(400);
    ok('申请余额 sheet 开了',
      await ev(`(function(){var b=document.querySelector('.sheet b');return !!b && b.textContent.indexOf('申请余额')>=0 && b.textContent.indexOf('心意币')<0;})()`));
    const myG = await ev(`XZ.rpWallet().my`);
    await ev(`(function(){document.querySelector('#rpEditAmt').value='10';return true;})()`);
    await ev(`(function(){document.querySelector('[data-act="rp-edit-go"]').click();return true;})()`);
    await sleep(250);
    const myH = await ev(`XZ.rpWallet().my`);
    ok('申请 10 元当场入账（my +1000 分）', myH === myG + 1000, myG + ' -> ' + myH);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* ---- 9. 设置背面 ---- */
    await ev(`(function(){var b=document.querySelector('#rpPanel [data-act="rp-set"]'); if(b) b.click(); return true;})()`);
    await sleep(300);
    ok('背面两枚旋钮在（概率 / 每日上限）',
      await ev(`!!document.querySelector('#rpAutoPct') && !!document.querySelector('#rpAutoDaily')`));
    /* 2026-12-04 用户：「设置联系人随机使用红包封面图片的概率，和默认素白红包的概率」——
       两格互相对齐（改一格另一格写补数），落盘只存「用封面」这一格。 */
    ok('TA 的封面概率两格在（随机封面 / 默认素纸）',
      await ev(`!!document.querySelector('#rpCovPct') && !!document.querySelector('#rpPaperPct')`));
    ok('两格出生就是补数（默认 100 / 0）',
      await ev(`(function(){var a=document.querySelector('#rpCovPct'),b=document.querySelector('#rpPaperPct');return +a.value + +b.value === 100;})()`));
    await ev(`(function(){var a=document.querySelector('#rpCovPct');a.value='30';a.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    ok('改用封面 30 → 素纸那格自动写 70',
      await ev(`document.querySelector('#rpPaperPct').value==='70'`),
      await ev(`document.querySelector('#rpPaperPct').value`));
    await ev(`(function(){var b=document.querySelector('#rpPaperPct');b.value='10';b.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    ok('改素纸 10 → 随机封面那格自动写 90（两向都对齐）',
      await ev(`document.querySelector('#rpCovPct').value==='90'`),
      await ev(`document.querySelector('#rpCovPct').value`));
    await ev(`(function(){document.querySelector('#rpAutoPct').value='7';document.querySelector('#rpAutoDaily').value='3';return true;})()`);
    await ev(`(function(){document.querySelector('[data-act="rp-set-save"]').click();return true;})()`);
    await sleep(300);
    const cfg = await ev(`JSON.stringify(XZ.rpAutoCfg())`);
    ok('设置落盘：pct=7 / daily=3 / coverPct=90', cfg.indexOf('7') >= 0 && JSON.parse(cfg).daily === 3 && JSON.parse(cfg).coverPct === 90, cfg);

    /* ---- 10. TA 自动红包（钉概率=100；含反向对照） ---- */
    await ev(`(function(){XZ.rpAutoCfg().pct=100;XZ.rpAutoCfg().daily=9;XZ.touch();return true;})()`);
    const cnt0 = await ev(`XZ.rpDaily().n`);
    const taE = await ev(`XZ.rpWallet().ta`);
    const nBefore = (await msgsOf()).filter(m => m.kind === 'rp').length;
    await ev(`XZ.rpAutoTry('c0')`);
    await sleep(2300); /* 自动红包 800~1400ms 后落地 */
    const nAfter = (await msgsOf()).filter(m => m.kind === 'rp').length;
    ok('自动红包落地（rp 消息 +1）', nAfter === nBefore + 1, nBefore + ' -> ' + nAfter);
    const taF = await ev(`XZ.rpWallet().ta`);
    ok('ta 扣了款、当日计数 +1', taF < taE && (await ev(`XZ.rpDaily().n`)) === cnt0 + 1, taE + ' -> ' + taF);
    /* 反向对照：概率归零，再调一次必须一条不落 */
    await ev(`(function(){XZ.rpAutoCfg().pct=0;XZ.touch();return true;})()`);
    const nG = (await msgsOf()).filter(m => m.kind === 'rp').length;
    await ev(`XZ.rpAutoTry('c0')`);
    await sleep(2000);
    const nH = (await msgsOf()).filter(m => m.kind === 'rp').length;
    ok('【反向对照】pct=0 时自动红包一条不落', nH === nG, nG + ' -> ' + nH);

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();

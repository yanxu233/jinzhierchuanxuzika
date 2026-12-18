/* ===========================================================
   _smoke_profile_status.cjs — 联系人页 + 状态字卡库（带反向对照）
   跑法：node tools/_smoke_profile_status.cjs（自起 8771 server）

   量这些：
   1. 头图上那句签名（圈起来挡聊天的字）没了：.cx-sign 不存在。
   2. 抽屉底下「今日一句 + 条数」整块没了：.drawer-ft 不存在，
      且抽屉里搜不到那句 daily 文案。
   3. 头像是可点的 button；点开跳到联系人页 #/profile。
   4. 联系人页上有大头像、名字、改资料、一张卡（今日一句）、一排快捷入口；
      「一句话」功能已删：.pf-sign 不存在、老档里的签名不再显示、编辑面板没有那格输入框；
      今日一句 / 此刻状态两样内容对得上存档。
   5. 「换一个」能抽到不同的状态（多次点，出现 >=2 种）。
   6. 硬隔离：状态卡不进 XZ.pool('main')、不算进 cardCount；
      把状态库塞满也污染不了 TA 的回话池。
   7. 老档（ver 5、无 misc）加载后自动补种出厂状态卡。
   8. 反向对照：
      a) 把 cx-sign 注回去 → 断言「头图无签名」必须翻红（量具抓得住回退）；
      b) 把状态库砍成 1 张 → 「换一个出不同」必须翻红（证明不是恒定假绿）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8771;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-status-' + Date.now());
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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 名片 + 状态字卡库 ===');
    await nav();

    /* -- 前缀存档：把签名、daily 定成可辨认的值，再重载 -- */
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = raw.contacts || [{id:'c0',name:'联系人',sign:'',avatar:''}];
      raw.contacts[0].name = '宝宝';
      raw.contacts[0].sign = 'I keep the hours you left behind.';
      raw.activeChat = raw.contacts[0].id;
      raw.daily = { d: new Date().toDateString(), text: '今日的那句话' };
      raw.misc = { status: ['在发呆','有点困','心情不错','在听歌','想你了'] };
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();

    /* 1. 头图无签名 */
    ok('头图上那句签名已删掉（.cx-sign 不存在）',
      await ev(`!document.querySelector('.cx-sign')`));
    ok('头图上确实没有那段英文文案',
      await ev(`document.querySelector('.cx-hero').textContent.indexOf('I keep the hours') < 0`));

    /* 2. 抽屉底部整块没了 */
    await ev(`XZ.openDrawer()`);
    await sleep(300);
    ok('抽屉底下「今日一句 + 条数」整块删掉（.drawer-ft 不存在）',
      await ev(`!document.querySelector('.drawer-ft')`));
    ok('抽屉里搜不到今日一句的文本',
      await ev(`(function(){
        var d = document.querySelector('.drawer');
        if (!d) return false;
        /* 联系人行会照常显示「最后一句」聊天（可能正好是这句文案）；
           这里只看抽屉自己的正文，把联系人列表剥掉再找。 */
        var clone = d.cloneNode(true);
        clone.querySelectorAll('#dwClist').forEach(function (n) { n.remove(); });
        return clone.textContent.indexOf('今日的那句话') < 0;
      })()`));
    await ev(`XZ.closeDrawer()`);
    await sleep(150);

    /* 3. 头像可点 */
    ok('头像是可点的 button',
      await ev(`(function(){var a=document.querySelector('.cx-ava');return !!a && a.tagName === 'BUTTON';})()`));

    /* 4. 点开联系人页（#/profile） */
    await ev(`document.querySelector('.cx-ava').click()`);
    await sleep(350);
    ok('点头像跳到联系人页（#/profile）',
      await ev(`location.hash.indexOf('#/profile') === 0`));
    ok('联系人页打开着（.view.pfpage）',
      await ev(`!!document.querySelector('.view.pfpage')`));
    ok('页上有大头像、名字、六枚页签＋面板（外卖 2026-11-30 补；小屋 2026-12-16 撤掉；字卡 2026-11-19 晚从这排删掉；装扮权限搬去抽屉；抽字符 2026-11-20 晚搬去抽屉顶栏；音乐 2026-11-20 晚搬去侧边栏；精神体改长按头像；抽周边 2026-11-20 夜也搬去抽屉顶栏＝顶栏那排整块撤掉）',
      await ev(`(function(){
        return !!document.querySelector('#pfAva') && !!document.querySelector('#pfName') &&
               document.querySelectorAll('.pf-tab').length === 6 &&
               !document.querySelector('.pf-tab[data-k=room]') &&
               !document.querySelector('.pf-baracts') &&
               !document.querySelector('#pfBarActs') &&
               !document.querySelector('#pfBarActs [data-k=box]') &&
               !document.querySelector('.pf-duo') &&
               !document.querySelector('#pfTitle') &&
               !document.querySelector('.pf-tab[data-k=glyph]') &&
               !document.querySelector('.pf-tab[data-k=box]') &&
               !document.querySelector('.pf-tab[data-k=cards]') &&
               !document.querySelector('.pf-tab[data-k=today]') &&
               !document.querySelector('.pf-tab[data-k=deco]') &&
               !document.querySelector('.pf-tab[data-k=music]') &&
               /* 2026-11-20 晚起日程面板是「一天一条清单」：节标题 #dlDay ＋ 清单 #dlHist
                  （原来那张三栏卡 .dl-card 撤了——参考图上没有它，跟今天第一条也是同一份内容） */
               !!document.querySelector('#pfPane #dlDay') &&
               !!document.querySelector('#pfPane #dlHist');
      })()`));
    /* 反向对照：临时注回一枚「字卡」页签，「无 cards 页签」判据必须翻假——
       证明上面那条不是空转断言。测完立刻摘掉，不污染后续面板点击。 */
    ok('【反向对照】注回字卡页签后，「无字卡页签」判据必须失败',
      await ev(`(function(){
        var nav = document.querySelector('#pfTabs');
        var fake = document.createElement('button');
        fake.className = 'pf-tab'; fake.dataset.k = 'cards'; fake.textContent = '字卡';
        nav.appendChild(fake);
        var stillNoCards = !document.querySelector('.pf-tab[data-k=cards]');
        fake.remove();
        return !stillNoCards && !document.querySelector('.pf-tab[data-k=cards]');
      })()`));
    /* 改资料只剩头像角上那支笔一条路：中间那行标题＋「改这一位」按钮已删 */
    ok('改资料只剩头像角上那支笔（.pf-pen 在，#pfEdit 没了）',
      await ev(`!!document.querySelector('#pfBig .pf-pen') && !document.querySelector('#pfEdit')`));
    ok('「一句话」卡已删（.pf-sign 不存在）',
      await ev(`!document.querySelector('.pf-sign')`));
    ok('老档里那句签名不再在页面上显示',
      await ev(`document.querySelector('.pfpage').textContent.indexOf('I keep the hours') < 0`));
    /* 2026-11-20 用户口径：状态面板＝按天一条的清单（#stHist）；
       每日留言搬进右上角「翻日历」，跟着选中的那一天走。 */
    /* 2026-11-20 晚版面：每日留言搬进「翻日历」，那一节的小题改成「当 日 留 言」，
       块是 #dsDaily（没留言时给一句空态）。原先这里按老标题「今日的那句话」找，已过时。 */
    ok('状态面板是按天清单；每日留言搬进「翻日历」',
      await ev(`(function(){
        document.querySelector('.pf-tab[data-k=status]').click();
        var list = !!document.querySelector('#pfPane #stHist') && !document.querySelector('#fdDaily');
        document.querySelector('[data-act=date]').click();
        var d = document.querySelector('#dsDaily');
        var hd = document.body.textContent.indexOf('当 日 留 言') >= 0;
        var dm = !!d && d.textContent.trim().length > 0;
        XZ.closeSheet();
        return list && hd && dm;
      })()`));
    ok('页上有此刻状态块',
      await ev(`!!document.querySelector('#pfState')`));
    ok('页上有「换一个」',
      await ev(`!!document.querySelector('#pfRoll')`));
    /* 窄屏（430 宽）不许横向溢出 */
    ok('这一页没有横向溢出',
      await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`),
      'scrollWidth=' + await ev(`document.documentElement.scrollWidth`) + ' inner=' + await ev(`window.innerWidth`));
    ok('面板在屏内',
      await ev(`(function(){
        var cs = [].slice.call(document.querySelectorAll('.pf-pane'));
        return cs.length === 1 && cs.every(function(c){
          var r = c.getBoundingClientRect();
          return r.left >= -1 && r.right <= window.innerWidth + 1;
        });
      })()`));
    /* 五枚老面板逐枚点开都换得出（抽字卡/抽周边等入口钮由各自量具管——这里不点它们，免得叠监听）。 */
    const tabsOk = await ev(`(function(){
      var ks = ['sched','status','letter','bank','gift'], out = 0;
      ks.forEach(function(k){
        var b = document.querySelector('.pf-tab[data-k=' + k + ']');
        if (!b) return;
        b.click();
        if (document.querySelector('#pfPane').children.length && b.classList.contains('on')) out++;
      });
      document.querySelector('.pf-tab[data-k=sched]').click();
      return out;
    })()`);
    ok('五枚老入口逐枚点开都换出了面板', tabsOk === 5, '换出 ' + tabsOk + ' 枚');
    /* 日程＝TA 的日常（寻踪）：刷新换一条且落历史，聊天里概率推一句（出厂 40%） */
    const schedOk = await ev(`(function(){
      var cid = XZ.contactId();
      var cur = XZ.dlOf(cid);
      if (!cur || !cur.place || !cur.action) return false;
      var n0 = XZ.dlLogOf(cid).length;
      var next = XZ.dlRefresh(cid, true);
      var log = XZ.dlLogOf(cid);
      if (log.length !== n0 + 1) return false;
      if (!next.place || !next.action) return false;
      /* 刷新后的当前条就是历史最新那条 */
      return log[0].place === next.place && log[0].action === next.action;
    })()`);
    ok('日程（TA 的日常）刷新换一条且落进历史', schedOk === true);
    const dlTickOk = await ev(`(function(){
      var cid = XZ.contactId();
      var n0 = XZ.chat(cid).msgs.length;
      /* 把 nextAt 拨到过去，dlTick 到点自动更新 */
      var d = XZ.data.dailylife[cid];
      d.cur.nextAt = Date.now() - 1000;
      XZ.dlTick();
      if (XZ.data.dailylife[cid].cur.nextAt <= Date.now()) return false;
      return true;
    })()`);
    ok('日常到点 dlTick 自动更新并排下一次钟', dlTickOk === true);
    /* 日程不进动态（2026-11-18 用户：「动态和日程是两个东西」）：
       日常那本账留在日程面板自己的记录里，动态时间线里不许再出现「日常」帽子 */
    const sepOk = await ev(`(function(){
      var feed = document.querySelector('.pf-tab[data-k=status]');
      if (!feed) return { tab: false };
      feed.click();
      var caps = [].slice.call(document.querySelectorAll('#fdList .feed-cap')).map(function(x){ return x.textContent; });
      var sched = document.querySelector('.pf-tab[data-k=sched]');
      if (sched) sched.click();
      var hist = document.querySelector('#dlHist');
      return { tab: true, noDl: caps.indexOf('日常') < 0,
               schedHas: !!hist && hist.textContent.length > 0 };
    })()`);
    ok('日程的实时记录只归日程面板，动态时间线里没有「日常」',
      sepOk.tab === true && sepOk.noDl === true && sepOk.schedHas === true,
      JSON.stringify(sepOk));
    /* 动态：抽一张状态要落进历史账 */
    const feedOk = await ev(`(function(){
      XZ.rollStatus(XZ.contactId());
      var log = XZ.statusLogOf(XZ.contactId());
      return log.length >= 1 && !!log[0].text;
    })()`);
    ok('「换一个」之后状态落进动态的历史账', feedOk === true);
    /* 编辑面板里那格「一句话」输入框也没了 */
    await ev(`XZ.openContactEditor(XZ.contactId())`);
    await sleep(350);
    ok('编辑面板没有「一句话」输入框（#cdSign 不存在）',
      await ev(`!document.querySelector('#cdSign')`));
    ok('编辑面板里搜不到「一句话」字样',
      await ev(`(function(){
        var s = document.querySelector('.ov .sheet');
        return !!s && s.textContent.indexOf('一句话') < 0;
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(150);

    /* 5. 换一个：多次抽，出现 >= 2 种不同状态
       （2026-11-20 晚：钮收进状态面板的节标题右端，先落到状态页再点） */
    const seen = await ev(`(function(){
      document.querySelector('.pf-tab[data-k=status]').click();
      var out = [];
      for (var i = 0; i < 30; i++) {
        var b = document.querySelector('#pfRoll');
        if (!b) return null;
        b.click(); out.push(XZ.statusOf());
      }
      return out.filter(function(v,i){return out.indexOf(v) === i;});
    })()`);
    ok('「换一个」能抽到不同状态（>=2 种）', Array.isArray(seen) && seen.length >= 2,
      '得到 ' + JSON.stringify(seen));

    /* 6. 硬隔离 */
    ok('状态卡不进 TA 回话池（pool 不含状态文案）',
      await ev(`(function(){
        var misc = XZ.miscCards('status'), pool = XZ.pool('main');
        return misc.every(function(s){ return pool.indexOf(s) < 0; });
      })()`));
    ok('状态卡不算进 cardCount（张数没被灌水）',
      await ev(`(function(){
        var before = XZ.cardCount();
        var g = XZ.miscNewGroup('status', '量具组', 'public');
        XZ.miscAdd('status', '绝不会进主池的一句', g.id);
        var after = XZ.cardCount();
        XZ.miscDelGroup('status', g.id);
        return before === after;
      })()`));

    /* 7. 老档迁移补种 */
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      raw.ver = 5;
      delete raw.misc;
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    ok('v5 老档加载后系统预设目录照旧有出厂状态卡',
      await ev(`XZ.miscPresetGroups('status').length === 4 && XZ.miscCards('status').length > 0`),
      '池子 ' + await ev(`XZ.miscCards('status').length`) + ' 张');

    /* ---- 反向对照 a：把签名注回去，断言必须翻红 ---- */
    const revertSign = await ev(`(function(){
      var h = document.querySelector('.cx-hero-mid');
      var s = document.createElement('span');
      s.className = 'cx-sign'; s.textContent = '回退的签名';
      h.appendChild(s);
      return !document.querySelector('.cx-sign');
    })()`);
    ok('【反向对照】注回签名后，「无签名」断言必须失败', revertSign === false);

    /* ---- 反向对照 c：把「一句话」卡注回联系人页，「无 .pf-sign」断言必须翻红 ---- */
    const revertCard = await ev(`(function(){
      if (location.hash.indexOf('#/profile') !== 0) return 'nav';
      var w = document.querySelector('#pfPane');
      if (!w) return true;
      var a = document.createElement('article');
      a.className = 'pf-card';
      a.innerHTML = '<p class="pf-sign">回退的一句话</p>';
      w.appendChild(a);
      return !document.querySelector('.pf-sign');
    })()`);
    if (revertCard === 'nav') {
      await ev(`document.querySelector('.cx-ava').click()`);
      await sleep(350);
      const revertCard2 = await ev(`(function(){
        var w = document.querySelector('#pfPane');
        if (!w) return true;
        var a = document.createElement('article');
        a.className = 'pf-card';
        a.innerHTML = '<p class="pf-sign">回退的一句话</p>';
        w.appendChild(a);
        return !document.querySelector('.pf-sign');
      })()`);
      ok('【反向对照】注回「一句话」卡后，「无 .pf-sign」断言必须失败', revertCard2 === false);
    } else {
      ok('【反向对照】注回「一句话」卡后，「无 .pf-sign」断言必须失败', revertCard === false);
    }

    /* ---- 反向对照 b：状态库砍成 1 张（预设关掉、我的添加只留一句），换一个不再有不同 ---- */
    const oneCard = await ev(`(function(){
      XZ.miscPresetSet('status', false);
      XZ.miscGroups('status').slice().forEach(function(g){ XZ.miscDelGroup('status', g.id); });
      var g = XZ.miscNewGroup('status', '只有一句', 'public');
      XZ.miscAdd('status', '只有一句', g.id);
      var out = [];
      for (var i = 0; i < 20; i++) { out.push(XZ.pickMisc('status')); }
      return out.filter(function(v,i){return out.indexOf(v) === i;});
    })()`);
    ok('【反向对照】状态库只剩 1 张时抽不出第二种', Array.isArray(oneCard) && oneCard.length === 1,
      '得到 ' + JSON.stringify(oneCard));

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    /* 收尾清掉自己的临时 profile，别再给 C 盘攒垃圾（2026-11-18 盘满一课） */
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();

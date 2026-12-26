/* ===========================================================
   _smoke_daily_msg.cjs — 今日留言（原「今日一句」的下半场，带反向对照）
   跑法：node tools/_smoke_daily_msg.cjs（自起 8772 server）

   页面结构（2026-11-20 定稿）：联系人页六枚入口，默认停在「日程」；
   状态面板＝**按天一条的清单**（节标题「今天／昨天／26.11.18」＋ 脉搏图标＋那句＋时刻；
   每次「换 一 个」都落一条进 statusLog）。**每日留言搬进右上角「翻日历」**——
   日历面板里「当 日 留 言」跟着选中那一天走；今天的块下有「回 一 句」，
   点开留言面板 XZ.openDailyMsg（回话、TA 接的那句、往日都在那儿）。**没有时间线**。
   右上角日历按钮在五块面板上都恒在位（2026-11-20 晚用户口径）。

   量这些：
   1. 状态面板：按天清单在、今天还没记录时给空态；
      日历面板里「当日留言」摆着今天那句、今天有「回 一 句」、点开留言面板。
   2. 老档缺 settings.dailyMsg → dailyCfg 现场补出厂（开 · 70% · 14~34 秒）。
   3. 回一句（在留言面板里）：mine 落进当天账、掷中排钟（pct=100 钉死）。
   4. 到点递（XZ.dailyTick）：ta 落账、聊天里多一条 from 'ta' / kind 'daily'。
   5. 一天一回：再寄 → ok:false / why:'done'，原账不动。
   6. 状态面板没有时间线（#fdList 撤了）；状态记录上状态面板、一起听的账不上墙；
      往日归留言面板「往日」（新的天在上）；日历按钮在状态面板上也可见。
   6b. 日历三档（在日程面板上量）：日／周／月胶囊在；选周→日期牌写「本周」、
       只点亮锚点那一天；关掉面板后面板摊开整周（今天／昨天不串进上周）；
       选月→「本月」，‹ 能翻到上个月，› 不许翻进还没来的月份。
   7. 回复设置【今日留言】段：四枚控件在；改概率写进 settings.dailyMsg。
   反向对照：
      a) pct=0 回一句 → 不排钟（证明概率这枚闸真关上了，量具不是恒绿）；
      b) 清掉日历里 #dsDaily 的内容 → 「今天那句在日历里」必须翻假（证明判据不是恒绿）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8772;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-daily-msg-' + Date.now());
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

    console.log('\n=== 今日留言 ===');
    await nav();
    await ev(`XZ.flush()`);

    /* -- 前缀存档：老档形状（无 settings.dailyMsg、无 dailyLog），daily 给一句可辨认的话 -- */
    await send('Page.navigate', { url: BASE.replace('index.html', 'favicon.ico') });
    await sleep(250);
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{id:'c0',name:'宝宝',sign:'',avatar:'',status:'准备睡了'}];
      raw.activeChat = 'c0';
      raw.daily = { d: new Date().toDateString(), text: '今天想早点睡。' };
      /* 状态记录：今天换过两次，给状态面板的清单断言用 */
      var day0 = new Date(); day0.setHours(0,0,0,0);
      raw.misc = {
        status: [], statusPreset: { use: true, off: {}, names: {} },
        statusLog: [
          { cid: 'c0', text: '在听歌', t: day0.getTime() + 1000 },
          { cid: 'c0', text: '准备睡了', t: day0.getTime() + 2000 }
        ]
      };
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await ev(`XZ.flush()`);

    /* 2026-11-20 出厂即空库：TA 的每日留言走 planReply(1)，先给主字卡放两句；
       库空时 dailyTick 没话可递，不是 dailyMsg 机制坏了。 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '留言验收', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['今天也早点睡', '在听你说话']);
      return true;
    })()`);

    /* 进联系人页，切到「动态」面板 */
    await ev(`document.querySelector('.cx-ava').click()`);
    await sleep(400);
    await ev(`(function(){
      var b = document.querySelector('.pf-tab[data-k=status]');
      if (!b) return false;
      b.click();
      return true;
    })()`);
    await sleep(200);

    /* 1. 状态面板＝按天清单；每日留言搬进「翻日历」（面板头不写标题——入口 tag 已经说了名字） */
    ok('状态面板直入内容：tag 点着「状态」，面板头没有复读的标题，按天一条清单',
      await ev(`(function(){
        var tab = document.querySelector('.pf-tab[data-k=status].on');
        return !!tab && tab.textContent.indexOf('状态') >= 0 &&
               !document.querySelector('.pf-panetitle') &&
               !!document.querySelector('#pfPane #stDay') && !!document.querySelector('#pfPane #stHist') &&
               !document.querySelector('#fdStatus') && !document.querySelector('#fdDaily');
      })()`));
    ok('状态清单默认全部档：标题「全部」，按天分组挂「今天」，今天换过的两条都在（新的在上）',
      await ev(`(function(){
        var items = [].slice.call(document.querySelectorAll('#stHist .dl-item'));
        var sub = document.querySelector('#stHist .dl-daysub');
        return document.querySelector('#stDay').textContent === '全部' &&
               !!sub && sub.textContent === '今天' &&
               items.length === 2 &&
               items[0].textContent.indexOf('准备睡了') >= 0 &&
               items[1].textContent.indexOf('在听歌') >= 0 &&
               document.querySelectorAll('#stHist .dl-time').length === 2;
      })()`));
    ok('状态面板上日历按钮在位（状态记录按天翻）',
      await ev(`(function(){
        var b = document.querySelector('[data-act=date]');
        return !!b && b.style.display !== 'none';
      })()`));
    ok('每日留言搬进「翻日历」：日历面板里「当 日 留 言」摆着今天那句',
      await ev(`(function(){
        document.querySelector('[data-act=date]').click();
        var d = document.querySelector('#dsDaily');
        return !!d && d.textContent.indexOf('今天想早点睡') >= 0;
      })()`));
    ok('今天那条底下有「回 一 句」，点开留言面板（#dmText / #dmSend 在 sheet 里；留言场景不写「寄」）',
      await ev(`(function(){
        var g = document.querySelector('#dsDmGo');
        if (!g) return false;
        g.click();
        var s = document.querySelector('.sheet');
        if (!s) return false;
        var b = s.querySelector('#dmSend'), i = s.querySelector('#dmText');
        return !!i && !!b && b.textContent.indexOf('回') >= 0 &&
               b.textContent.indexOf('寄') < 0 && i.placeholder.indexOf('一句') >= 0;
      })()`));

    /* 2. 老档缺键 → 出厂口径（要在动设置之前量） */
    ok('老档缺键时出厂口径 = 开 · 70% · 14~34 秒',
      await ev(`(function(){
        var c = XZ.dailyCfg();
        return c.on === true && c.pct === 70 && c.minSec === 14 && c.maxSec === 34;
      })()`));

    /* 3. 回一句（先把口径钉成 100% · 1~1 秒，排钟必中、好拨） */
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).dailyMsg = { on: true, pct: 100, minSec: 1, maxSec: 1 };
      XZ.save();
      return true;
    })()`);
    await ev(`document.querySelector('#dmText').value = '今天也早点睡';`);
    await ev(`document.querySelector('#dmSend').click()`);
    await sleep(200);
    ok('我回的那句落进当天账（mine）',
      await ev(`(function(){
        var e = XZ.dailyEntry(new Date().toDateString());
        return e.mine === '今天也早点睡' && e.mineAt > 0;
      })()`));
    ok('掷中排钟（taAt 排在未来）',
      await ev(`(function(){
        var e = XZ.dailyEntry(new Date().toDateString());
        return e.taAt > Date.now();
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    ok('回过之后：日历里那条留言多了我回的那句，钮改成「看 看 今 日 留 言」，面板里不摆输入框',
      await ev(`(function(){
        document.querySelector('[data-act=date]').click();
        var d = document.querySelector('#dsDaily');
        var g = document.querySelector('#dsDmGo');
        return !!d && !!g && d.textContent.indexOf('今天想早点睡') >= 0 &&
               d.textContent.indexOf('今天也早点睡') >= 0 &&
               g.textContent.indexOf('看 看') >= 0 &&
               !document.querySelector('#dsDaily #fdText');
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(150);

    /* 4. 拨钟到点 → 递（先记发送前的聊天条数） */
    const chatCount = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){
      var e = XZ.dailyEntry(new Date().toDateString());
      e.taAt = Date.now() - 1;
      XZ.dailyTick();
      return true;
    })()`);
    ok('到点 TA 那条落进当天账（ta）',
      await ev(`(function(){
        var e = XZ.dailyEntry(new Date().toDateString());
        return !!e.ta && e.taDone === true && e.taAt === 0;
      })()`));
    /* 2026-12-04 起一天一张卡：TA 接的那句写进**同一张**（不另起一条），
       所以这里量「卡片被补全」，不再量「多了一条消息」——
       没有卡时才该新增（下面那支反向对照守的就是这条退路）。 */
    ok('TA 接的那句补进今天那张留言卡（kind daily + daily 载荷）',
      await ev(`(function(){
        var m = XZ.chat().msgs;
        var card = null;
        for (var i = m.length - 1; i >= 0; i--) {
          if (m[i] && m[i].kind === 'daily' && m[i].daily) { card = m[i]; break; }
        }
        if (!card) return false;
        var e = XZ.dailyEntry(new Date().toDateString());
        return card.daily.ta === e.ta && !!card.text &&
               card.daily.mine === '今天也早点睡';
      })()`));
    ok('补全是原地改这张卡，聊天条数不多出来',
      await ev(`XZ.chat().msgs.length === ${chatCount}`));

    /* 5. 一天一回 */
    ok('再寄被挡住（ok:false / why done）',
      await ev(`(function(){
        var r = XZ.dailyReply('再来一句');
        return r.ok === false && r.why === 'done';
      })()`));
    ok('原账没被第二句覆盖',
      await ev(`XZ.dailyEntry(new Date().toDateString()).mine === '今天也早点睡'`));

    /* 反向对照 a：pct=0 回一句 → 不排钟 */
    await ev(`(function(){
      XZ.data.dailyLogByCid = {};
      XZ.behaviorOf(XZ.contactId()).dailyMsg = { on: true, pct: 0, minSec: 1, maxSec: 1 };
      XZ.save();
      return true;
    })()`);
    const revA = await ev(`(function(){
      var r = XZ.dailyReply('这句不该有钟');
      return r.scheduled;
    })()`);
    ok('【反向对照】pct=0 时回复不排钟（机制把概率这枚闸真关上了，量具才不是恒绿）', revA === false);

    /* 6. 2026-11-20 用户定稿：状态＝按天一条的清单，没有时间线；
          每日留言在「翻日历」里；往日留言仍归留言面板的「往日」。
          （灌假档、重载。⚠ 注档前先 XZ.flush() 结清防抖——pagehide 兜底会把
            没落盘的旧态写回去盖掉假档，2026-11-18 的课。） */
    await ev(`XZ.flush(); true`);
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      var d0 = new Date();
      var d1 = new Date(Date.now() - 86400000);
      var d2 = new Date(Date.now() - 2 * 86400000);
      raw.dailyLog = [
        { d: d2.toDateString(), t: d2.getTime(), text: '前天的那句', mine: '前天我回的', ta: '前天TA回的话', taAt: 0, taDone: true, miss: false, cid: 'c0' },
        { d: d1.toDateString(), t: d1.getTime(), text: '昨天的那句', mine: '昨天我回的', ta: '', taAt: 0, taDone: false, miss: true, cid: 'c0' },
        { d: d0.toDateString(), t: Date.now(), text: '今天想早点睡', mine: '今天也早点睡', mineAt: Date.now(), ta: '', taAt: 0, taDone: false, miss: false, cid: 'c0' }
      ];
      /* 日程的历史账也灌三天（日历三档改在日程面板上量） */
      raw.dailylife = { c0: { cur: null, log: [
        { t: Date.now(), place: '今天在哪', action: '今天做什么', msg: '今天想说的话' },
        { t: d1.getTime(), place: '昨天在哪', action: '昨天做什么', msg: '' },
        { t: d2.getTime(), place: '前天在哪', action: '前天做什么', msg: '' }
      ] } };
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await ev(`document.querySelector('.cx-ava').click()`);
    await sleep(400);
    await ev(`document.querySelector('.pf-tab[data-k=status]').click()`);
    await sleep(200);
    ok('状态面板没有时间线（按天一条清单，#fdList 撤了）',
      await ev(`(function(){
        return !document.querySelector('#fdList') && !document.querySelector('.pf-pane .feed-day') &&
               !!document.querySelector('#stHist');
      })()`));
    /* 状态记录上状态面板；一起听的账不上墙 */
    const stPl = await ev(`(function(){
      var m = XZ.data.misc || (XZ.data.misc = {});
      if (!Array.isArray(m.statusLog)) m.statusLog = [];
      m.statusLog.push({ cid: 'c0', text: '刚换上的状态', t: Date.now() });
      var p = XZ.data.player = XZ.data.player || {};
      if (!Array.isArray(p.log)) p.log = [];
      p.log.push({ d: new Date().toDateString(), tid: 'fake', cid: 'c0', name: '不该出现的歌', t: Date.now() });
      document.querySelector('.pf-tab[data-k=status]').click();
      var t = document.querySelector('#pfPane').textContent;
      return document.querySelector('#stHist').textContent.indexOf('刚换上的状态') >= 0 &&
             t.indexOf('不该出现的歌') < 0;
    })()`);
    ok('状态记录摊在状态面板上；一起听的账不上墙', stPl === true);
    /* 往日的留言往来：留言面板的「往日」一天一块、新的在上 */
    await ev(`XZ.openDailyMsg(XZ.contactId())`);
    await sleep(250);
    ok('往日归留言面板：一天一块、新的天在上（今天的不算往日）',
      await ev(`(function(){
        var days = [].slice.call(document.querySelectorAll('.sheet .dm-past .dm-day'));
        if (days.length !== 2) return false;
        return days[0].textContent.indexOf('昨天的那句') >= 0 &&
               days[1].textContent.indexOf('前天的那句') >= 0;
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(150);

    /* 6b. 日历三档（2026-11-18 补全）——状态面板上也吃这枚按钮（状态记录按天翻）。 */
    ok('状态面板上日历按钮在位（状态记录按天翻）',
      await ev(`(function(){
        var b = document.querySelector('[data-act=date]');
        return !!b && b.style.display !== 'none';
      })()`));
    await ev(`document.querySelector('.pf-tab[data-k=sched]').click()`);
    await sleep(250);
    ok('日程面板上日历按钮在位',
      await ev(`(function(){
        var b = document.querySelector('[data-act=date]');
        return !!b && b.style.display !== 'none';
      })()`));
    await ev(`document.querySelector('[data-act=date]').click()`);
    await sleep(300);
    ok('日历面板有全部／日／周／月四枚胶囊，默认落在「全部」',
      await ev(`(function(){
        var sp = [].slice.call(document.querySelectorAll('#dsSpans .pf-span'));
        if (sp.length !== 4) return false;
        return sp[0].textContent === '全部' && sp[0].classList.contains('sel') &&
               document.querySelector('#dsDay').textContent.indexOf('全部') >= 0 &&
               document.querySelector('.pf-daynav').classList.contains('is-all');
      })()`));
    /* 选回「日」档再量 ‹ 翻一天（默认全部档没有可翻区间，箭头收着） */
    await ev(`document.querySelector('#dsSpans .pf-span[data-s=day]').click()`);
    await sleep(120);
    ok('切到「日」档：日期牌落到今天、箭头出来',
      await ev(`(function(){
        var b = document.querySelector('.pf-daynav [data-act=prev]');
        return document.querySelector('#dsDay').textContent.indexOf('今天') >= 0 &&
               !!b && getComputedStyle(b).display !== 'none';
      })()`));
    /* 2026-12-04 用户口径：「有记录的日子」整块撤掉 —— 这里改成反向断言，
       别照旧把它量回来（翻日子只走 ‹ ›）。 */
    ok('日历不再摆「有记录的日子」清单',
      await ev(`(function(){
        return !document.querySelector('#dsList') &&
               document.querySelectorAll('.ds-day').length === 0;
      })()`));
    /* ‹ 一天一天翻也能翻：点一下 prev，日期牌该写昨天 */
    await ev(`document.querySelector('.pf-daynav [data-act=prev]').click()`);
    await sleep(120);
    ok('日历内 ‹ 翻一天：日期牌落到昨天',
      await ev(`(function(){
        var d = document.querySelector('#dsDay');
        return !!d && d.textContent.indexOf('今天') < 0;
      })()`));
    /* 上面那一下 ‹ 已经把锚点挪到昨天了（没有日子清单可点），直接关面板看日程。 */
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    ok('翻到昨天：日程记录只摞昨天，今天与前天不串进来',
      await ev(`(function(){
        var t = document.querySelector('#dlHist').textContent;
        return t.indexOf('昨天在哪') >= 0 &&
               t.indexOf('今天在哪') < 0 && t.indexOf('前天在哪') < 0;
      })()`));
    ok('看着历史时挂着「正在看 … · 回到今天」',
      await ev(`(function(){
        var b = document.querySelector('#dlViewing');
        return !!b && b.style.display !== 'none' && b.textContent.indexOf('回到今天') >= 0;
      })()`));
    /* 回到今天：日档下只摞今天的记录（过去的日子从日历里翻） */
    await ev(`document.querySelector('#dlViewing').click()`);
    await sleep(150);
    ok('「回到今天」：日档只摞今天的日程记录',
      await ev(`(function(){
        var t = document.querySelector('#dlHist').textContent;
        return t.indexOf('今天在哪') >= 0 &&
               t.indexOf('昨天在哪') < 0 && t.indexOf('前天在哪') < 0;
      })()`));
    /* 选周：日期牌写「本周」，这段里的日子整排点亮 */
    await ev(`document.querySelector('[data-act=date]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#dsSpans .pf-span[data-s=week]').click()`);
    await sleep(120);
    ok('选「周」：日期牌写「本周」',
      await ev(`document.querySelector('#dsDay').textContent.indexOf('本周') >= 0`));
    /* 2026-11-20 晚改口径：面板只摊**一天**（用户口径「我只需要每天只显示每天的数据」），
       周／月档只是 ‹ › 一次翻多远。
       2026-12-04：「有记录的日子」清单撤掉后，这里反向量「面板不再摆日子清单」。 */
    ok('周档：日历只留日期牌，不摆日子清单',
      await ev(`(function(){
        return !document.querySelector('#dsList') &&
               document.querySelectorAll('.ds-day').length === 0 &&
               document.querySelector('#dsDay').textContent.indexOf('本周') >= 0;
      })()`));
    /* 看的是当下这一周＝不挂小签；‹ 翻到上周才挂「回到本周」 */
    await ev(`document.querySelector('.pf-daynav [data-act=prev]').click()`);
    await sleep(120);
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    ok('看上周：挂着「正在看 … · 回到本周」（周档回程就是本周）',
      await ev(`(function(){
        var b = document.querySelector('#dlViewing');
        return !!b && b.style.display !== 'none' && b.textContent.indexOf('回到本周') >= 0;
      })()`));
    /* ⚠ 别断言「昨天」不在：**今天是周一时，昨天（周日）正落在上一周里**，
       那时它本来就该出现。2026-11-30 撞上过一次，老断言红得毫无意义。
       日期牌带「–」才证明是周档的区间（不是退回单日）。 */
    ok('看上周：日期牌是区间，今天那条不串进来',
      await ev(`(function(){
        var txt = document.querySelector('#dlHist').textContent;
        var day = document.querySelector('#dlDay').textContent;
        return day.indexOf('–') >= 0 && txt.indexOf('今天在哪') < 0;
      })()`));
    await ev(`document.querySelector('#dlViewing').click()`);
    await sleep(150);
    ok('「回到本周」：节标题写「本周」，今天的记录在清单里',
      await ev(`(function(){
        var txt = document.querySelector('#dlHist').textContent;
        return document.querySelector('#dlDay').textContent.indexOf('本周') >= 0 &&
               txt.indexOf('今天在哪') >= 0;
      })()`));
    /* 选月：日期牌写「本月」；‹ 翻回上个月，› 不许翻进还没来的月份 */
    await ev(`document.querySelector('[data-act=date]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#dsSpans .pf-span[data-s=month]').click()`);
    await sleep(120);
    ok('选「月」：日期牌写「本月」',
      await ev(`(function(){
        var d = document.querySelector('#dsDay').textContent;
        return d.indexOf('本月') >= 0;
      })()`));
    await ev(`document.querySelector('.pf-daynav [data-act=prev]').click()`);
    await sleep(120);
    ok('月档 ‹ 一下翻回上个月（牌上没有「本月」了）',
      await ev(`document.querySelector('#dsDay').textContent.indexOf('本月') < 0`));
    await ev(`(function(){
      document.querySelector('#dsBack').click();
      return true;
    })()`);
    await ev(`document.querySelector('.pf-daynav [data-act=next]').click()`);
    await sleep(120);
    ok('月档 › 不许翻进还没来的月份（牌上仍是「本月」）',
      await ev(`document.querySelector('#dsDay').textContent.indexOf('本月') >= 0`));
    await ev(`XZ.closeSheet()`);
    await sleep(150);

    /* 7. 回复设置【今日留言】段 */
    await ev(`XZ.openReplySettings()`);
    await sleep(350);
    ok('设置面板有【回每日留言】行（行名在，2026-11-19 起是手风琴行不是 sec-hd）',
      await ev(`(function(){
        var ks = [].slice.call(document.querySelectorAll('.ov .ta-row .ta-k b'));
        return ks.some(function (h) { return h.textContent.indexOf('回每日留言') >= 0; });
      })()`));
    ok('四枚控件都在（开关 / 概率 / 等多久）',
      await ev(`(function(){
        return !!document.querySelector('#stDmOn') && !!document.querySelector('#stDmPct') &&
               !!document.querySelector('#stDmMin') && !!document.querySelector('#stDmMax');
      })()`));
    await ev(`(function(){
      var el = document.querySelector('#stDmPct');
      el.value = '40';
      el.dispatchEvent(new Event('change'));
      return true;
    })()`);
    ok('改概率写进 settings.dailyMsg（pct=40）',
      await ev(`XZ.settingsOf().dailyMsg.pct === 40`));
    ok('段头摘要跟着变（掷 40%）',
      await ev(`(function(){
        var s = document.querySelector('#dmSum');
        return !!s && s.textContent.indexOf('40%') >= 0;
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(150);

    /* 反向对照 b：先确认日历里今天那句确实摆着，再清掉 #dsDaily 的内容——
       同一条判据必须翻假，证明「留言搬进日历」这条断言不是恒绿。 */
    await ev(`document.querySelector('.pf-tab[data-k=status]').click()`);
    await sleep(250);
    const revB0 = await ev(`(function(){
      document.querySelector('[data-act=date]').click();
      var d = document.querySelector('#dsDaily');
      return !!d && d.textContent.indexOf('今天想早点睡') >= 0;
    })()`);
    ok('〔正向〕日历里摆着今天那条留言（反向对照的前提）', revB0 === true);
    const revB = await ev(`(function(){
      var d = document.querySelector('#dsDaily');
      if (!d) return true;
      d.innerHTML = '';
      return d.textContent.indexOf('今天想早点睡') >= 0;
    })()`);
    ok('【反向对照】清掉 #dsDaily 内容后，「日历里有今天那句」必须翻假', revB === false);
    await ev(`XZ.closeSheet()`);
    await sleep(150);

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

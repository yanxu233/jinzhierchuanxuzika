/* 序字卡 · 开屏内测门 + 公告卡文案 量具（2026-12-01）
   判据三段：
     A 未通过 → 开屏退场后必须出现 .gate（错码不出卡、报错一行、卡还在）
     B 对码   → 门拆掉、公告卡出现且文案齐（内测三句＋作者/红线/灵感/借鉴六段），
                不点不关，卡底「确认进入」点下去才收
     C 两处放行：localStorage（这台设备只输一次：清掉 sessionStorage 再刷新、
                 模拟关浏览器重开 都不再拦）／navigator.webdriver（量具直进）
   ⚠ 门就是靠 webdriver 放行量具的——所以 A/B 段必须先把它藏成 false
     （Page.addScriptToEvaluateOnNewDocument），C 段再把它摘回去验旁路。
   ⚠ boot.minMs 5800 + 退场 700，门最早 6.5s 才落地；每段等 9s 别图快。
   用法：node tools/_smoke_gate.cjs   （SHOT=1 另外落图） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8793, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gate-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const SHOT = process.env.SHOT === '1';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    /* 本机策略装过扩展会自己开页：只认自己那枚 index.html */
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });

    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      const rr = r.result || {};
      if (rr.exceptionDetails) throw new Error('页面异常 ' + JSON.stringify(rr.exceptionDetails.exception || rr.exceptionDetails));
      return rr.result ? rr.result.value : undefined;
    };
    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, name), Buffer.from(s.result.data, 'base64'));
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });

    /* 把 navigator.webdriver 藏成 false（否则门按设计直接放行，A/B 段测不到） */
    const hideWd = await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try{Object.defineProperty(navigator,'webdriver',{get:function(){return false},configurable:true})}catch(e){}"
    });
    const hideId = hideWd.result && hideWd.result.identifier;

    console.log('\n[A] 未通过：开屏退场后拦在门上');
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(9000);
    ok('navigator.webdriver 已藏成 false', (await ev('navigator.webdriver')) === false);
    ok('.gate 出现', (await ev("!!document.querySelector('.gate')")) === true);
    ok('门上有「内测中 · 请输入密码」', (await ev("(document.querySelector('.gate-sub')||{}).textContent||''")).indexOf('内测中') >= 0);
    ok('门上有六位输入框', (await ev("(function(){var i=document.querySelector('.gate-in');return !!i&&i.type==='password'&&i.maxLength===6})()")) === true);
    ok('此时公告卡还没出', (await ev("!!document.querySelector('.hello')")) === false);
    ok('XZ.gate.on() 认在门里', (await ev('XZ.gate && XZ.gate.on()')) === true);
    if (SHOT) {
      await shot('_gate.png');
      /* 夜间那一档单独出一张：门吃 --bg/--solid，夜里会不会糊成一片只有图看得出来 */
      await ev("(function(){document.documentElement.setAttribute('data-theme','night');return 1})()");
      await sleep(300);
      await shot('_gate_night.png');
      await ev("(function(){document.documentElement.removeAttribute('data-theme');return 1})()");
      await sleep(150);
    }

    console.log('\n[B] 错码 / 对码');
    const badErr = await ev("(function(){var i=document.querySelector('.gate-in');i.value='123456';" +
      "i.dispatchEvent(new Event('input',{bubbles:true}));" +
      "document.querySelector('.gate-card').requestSubmit();" +
      "return (document.querySelector('.gate-err')||{}).textContent||''})()");
    ok('错码写一行「密码不对」', badErr.indexOf('密码不对') >= 0, badErr);
    ok('错码清空输入框', (await ev("(document.querySelector('.gate-in')||{}).value")) === '');
    ok('错码后门还在', (await ev("!!document.querySelector('.gate')")) === true);
    ok('错码不出公告卡', (await ev("!!document.querySelector('.hello')")) === false);

    const typed = await ev("(function(){var i=document.querySelector('.gate-in');" +
      "i.value='425876';i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()");
    ok('对码满六位即放行（不用再点）', typed === '425876');
    await sleep(900);
    ok('门拆掉了', (await ev("!!document.querySelector('.gate')")) === false);
    ok('通过记录落在 localStorage', (await ev("localStorage.getItem('xz-gate-ok')")) === '1');
    ok('公告卡出了', (await ev("!!document.querySelector('.hello')")) === true);
    /* 2026-12-03 用户：「3秒公告里缺少写内测的版号」。版号原来只在卡底 .hello-sig，
       正文超一屏要滚到底才看得见；现在抬头紧跟「公告」放一枚 .hello-ver，
       一开卡就在视野里（不在滚动区、不被裁、不换行）。 */
    const verInfo = await ev(`(function(){
      var v = document.querySelector('.hello-hd .hello-ver');
      if (!v) return null;
      var r = v.getBoundingClientRect(), c = document.querySelector('.hello-card').getBoundingClientRect();
      return { txt: v.textContent, ver: (window.XZ && XZ.VERSION) || '',
               inBody: !!v.closest('.hello-bd'),
               inside: r.top >= c.top - 0.6 && r.bottom <= c.bottom + 0.6,
               inView: r.top >= 0 && r.bottom <= innerHeight,
               oneLine: v.scrollWidth <= v.clientWidth + 1,
               hdOneLine: document.querySelector('.hello-hd').getBoundingClientRect().height < 60 };
    })()`).catch(() => null);
    ok('公告抬头写内测版号', !!verInfo && verInfo.txt.indexOf('内测版 v') === 0 && verInfo.txt.indexOf(verInfo.ver) >= 0,
      verInfo && verInfo.txt);
    ok('版号常驻视野：不在滚动区、不越卡、不被裁', !!verInfo && !verInfo.inBody && verInfo.inside && verInfo.inView, verInfo);
    ok('版号一行放得下（抬头不撑高）', !!verInfo && verInfo.oneLine && verInfo.hdOneLine, verInfo);
    const txt = await ev("(function(){var c=document.querySelector('.hello-card');return c?c.textContent:''})()");
    ok('公告写 12.01 开始内测', txt.indexOf('12.01 开始内测') >= 0, txt);
    ok('公告写禁止二传', txt.indexOf('禁止任何二传链接') >= 0 && txt.indexOf('APK') >= 0 && txt.indexOf('内测密码') >= 0, txt);
    ok('公告写测试是真的测试', txt.indexOf('功能还没做完，测试是真的测试') >= 0, txt);
    ok('旧文案已删净（同源说明）', txt.indexOf('我是星言') < 0 && txt.indexOf('抄自己') < 0, txt);
    /* 2026-12-01：公告加六段（作者/红线/未成年人责任/灵感/借鉴/网络已有想法），
       3 秒自关撤掉——改成不点不关，卡底「确认进入」或 × 才收。 */
    ok('公告写作者@言序', txt.indexOf('作者') >= 0 && txt.indexOf('@言序（1842523578）') >= 0, txt);
    ok('公告写红线（未满18禁入）', txt.indexOf('未满 18 禁入 · 禁止二传链接与商用') >= 0, txt);
    ok('公告写18周岁确认话术', txt.indexOf('即视为你确认已年满 18 周岁') >= 0 && txt.indexOf('不属于数据收集') >= 0, txt);
    ok('公告写未成年人责任', txt.indexOf('相关责任由其本人及监护人承担') >= 0, txt);
    ok('公告写灵感@milk', txt.indexOf('@milk（2777299956）') >= 0, txt);
    ok('公告写借鉴（默玉/FelixFelicis）', txt.indexOf('@默玉（8012400317）') >= 0 && txt.indexOf('@FelixFelicis（9416318007）') >= 0 && txt.indexOf('帮我决定') >= 0, txt);
    ok('公告写网络已有想法（换头像）', txt.indexOf('设计均由我独立完成') >= 0 && txt.indexOf('换头像') >= 0, txt);
    ok('卡底有「确认进入」钮', (await ev("(function(){var b=document.querySelector('.hello-ok');return !!b&&b.textContent.indexOf('确认进入')>=0})()")) === true);
    /* 2026-12-04 用户：「公告不显示版本更新的内容还是感觉很突兀」。
       正文直接摊最新一版的「这次改了什么」，数据取 changelog 那一份；
       判据带反向对照——喂空壳必须翻红，防止空转。 */
    for (let i = 0; i < 30 && !(await ev("!!document.querySelector('#helloUpd .hello-upd-more')")); i++) await sleep(200);
    const upJudge = `(function(b){
      if (!b) return null;
      /* 2026-12-08：公告改读预生成的 XZ.CHANGELOG_HEAD（不再拉整本 changelog）。
         判据优先取 head，取不到才回落到整本（旧产物/降级路径）。 */
      var head = (window.XZ && XZ.CHANGELOG_HEAD) || null,
          arr = (window.XZ && XZ.CHANGELOG) || [],
          e = head || arr.filter(function(x){ return x && x.v === (window.XZ && XZ.VERSION); })[0] || arr[0] || {},
          t = b.textContent || '';
      return { tt: t.indexOf('这次改了什么') >= 0,
               name: !!e.name && t.indexOf(e.name) >= 0,
               item: (e.items || []).some(function(s){ return t.indexOf(s) >= 0; }),
               v: !!e.v && t.indexOf('v' + e.v) >= 0,
               inBody: !!b.closest('.hello-bd'),
               more: !!b.querySelector('.hello-upd-more'),
               hit: t.indexOf('这次改了什么') >= 0 || !!b.querySelector('.hello-upd-more') };
    })`;
    const up = await ev(`(${upJudge})(document.querySelector('#helloUpd'))`).catch(() => null);
    ok('公告正文写「这次改了什么」', !!up && up.tt && up.inBody, up);
    ok('摘要取自 changelog 最新一版（名/条目/版号）', !!up && up.name && up.item && up.v, up);
    ok('摘要带「看全部版本记录」入口', !!up && up.more, up);
    const upNeg = await ev(`(function(){var n=document.createElement('div');n.className='hello-upd';n.innerHTML='<p>别的内容</p>';return (${upJudge})(n);})()`);
    ok('反向对照：摘要判据对空壳翻红', upNeg && upNeg.hit === false, upNeg);
    /* 2026-12-18 用户：「更新公告没有显示今天的改动啊，和 yanio 的更新公告一样」：
       本次更新块对齐 yanio 公告——分类标签（全部/新增/优化/修复）按当天全部版本统计，
       列表默认预览前 4 条可展开当天全部，多版按版本条目分组，摘要写当天共几版几处。
       判据按 CHANGELOG_HEAD.today 现算，不写死数字；反向对照喂旧壳必须翻红。 */
    const cntJudge = `(function(b){
      if (!b) return null;
      var head = (window.XZ && XZ.CHANGELOG_HEAD) || null,
          arr = (window.XZ && XZ.CHANGELOG) || [],
          e = head || arr.filter(function(x){ return x && x.v === (window.XZ && XZ.VERSION); })[0] || arr[0] || {},
          list = (head && head.today) || [],
          nv = list.length, ni = 0, c = { all: 0, new: 0, improve: 0, fix: 0 };
      list.forEach(function(ent){
        (ent.items || []).forEach(function(it){
          ni++; c.all++;
          var cat = it && it.cat;
          if (c[cat] != null) c[cat]++;
        });
      });
      var vEl = b.querySelector('.hello-upd-v'), sEl = b.querySelector('.hello-upd-sum'),
          catsEl = b.querySelector('.hello-upd-cats'), fold = b.querySelector('.hello-upd-fold'),
          items = b.querySelectorAll('.hello-upd-list li[data-cat]'),
          vers = b.querySelectorAll('.hello-upd-list li.hello-upd-ver');
      var vt = (vEl && vEl.textContent) || '', st = (sEl && sEl.textContent) || '';
      var md = String(e.d || '').replace(/^\\d{4}-/, '').replace('-', '.');
      var catBtns = catsEl ? catsEl.querySelectorAll('[data-upd-cat]') : [];
      var catOk = !!catsEl && catBtns.length === 4;
      if (catOk) {
        for (var i = 0; i < catBtns.length; i++) {
          var k = catBtns[i].getAttribute('data-upd-cat');
          var iEl = catBtns[i].querySelector('i');
          if (!iEl || Number(iEl.textContent) !== (c[k] || 0)) catOk = false;
        }
      }
      var card = b.closest('.hello-card') || b,
          cr = card.getBoundingClientRect(), vr = vEl ? vEl.getBoundingClientRect() : null;
      return { nv: nv, ni: ni, counts: c,
        versionOk: !!e.v && vt.indexOf('v' + e.v) >= 0,
        sumOk: !!sEl && st.indexOf(md + ' 当天共') >= 0 && st.indexOf(ni + ' 处改动') >= 0
          && (nv <= 1 || st.indexOf(nv + ' 版') >= 0),
        catOk: catOk,
        previewOk: items.length === Math.min(4, ni) && items.length > 0,
        foldOk: ni <= 4 ? (!!fold && fold.hidden) : (!!fold && !fold.hidden && (fold.textContent || '').indexOf('展开当天') >= 0),
        versOk: nv <= 1 || vers.length >= 1,
        fit: !vr || (vr.right <= cr.right - 6 && vr.width > 0) };
    })`;
    const cnt = await ev(`(${cntJudge})(document.querySelector('#helloUpd'))`).catch(() => null);
    ok('抬头版号与当天摘要对得上（按摘要现算）', !!cnt && cnt.versionOk && cnt.sumOk && cnt.fit, cnt);
    ok('分类标签 4 枚且计数与当天条目一致', !!cnt && cnt.catOk && cnt.ni > 0, cnt);
    ok('默认只预览前 4 条（条目 ≤4 全展且不出折叠钮），折叠钮写「展开当天全部」', !!cnt && cnt.previewOk && cnt.foldOk, cnt);
    const expanded = await ev(`(function(){
      var b = document.querySelector('#helloUpd'), head = window.XZ && XZ.CHANGELOG_HEAD;
      var fold = b.querySelector('.hello-upd-fold'); if (!fold) return null;
      var ni = 0; ((head && head.today) || []).forEach(function(e){ ni += (e.items || []).length; });
      if (ni <= 4) {
        var shown = b.querySelectorAll('.hello-upd-list li[data-cat]').length;
        return { ni: ni, low: true, shown: shown, hidden: !!fold.hidden,
          ok: shown === ni && !!fold.hidden };
      }
      fold.click();
      var openLen = b.querySelectorAll('.hello-upd-list li[data-cat]').length;
      var openTxt = fold.textContent || '';
      var vers = b.querySelectorAll('.hello-upd-list li.hello-upd-ver').length;
      fold.click();
      var closedLen = b.querySelectorAll('.hello-upd-list li[data-cat]').length;
      return { ni: ni, openLen: openLen, closedLen: closedLen, openTxt: openTxt, vers: vers,
        ok: openLen === ni && /收起/.test(openTxt) && closedLen === Math.min(4, ni) && vers >= 1 };
    })()`).catch(() => null);
    ok('点展开显示当天全部条目、多版带版本分组，再点收起（≤4 条时无折叠钮且全展）', !!expanded && expanded.ok, expanded);
    const catFilter = await ev(`(function(){
      var b = document.querySelector('#helloUpd'), head = window.XZ && XZ.CHANGELOG_HEAD;
      var fix = 0; ((head && head.today) || []).forEach(function(e){
        (e.items || []).forEach(function(it){ if (it.cat === 'fix') fix++; });
      });
      var btn = b.querySelector('[data-upd-cat="fix"]'); if (!btn) return null;
      btn.click();
      var items = b.querySelectorAll('.hello-upd-list li[data-cat]');
      /* 分类筛选后仍按默认预览 4 条（fix>4 时 shown=4），判据别写死整类条数 */
      var onlyFix = items.length === Math.min(4, fix);
      for (var i = 0; i < items.length && onlyFix; i++) {
        if (items[i].getAttribute('data-cat') !== 'fix') onlyFix = false;
      }
      btn.click();
      var all = b.querySelector('[data-upd-cat="all"]'); if (all) all.click();
      return { fix: fix, shown: items.length, onlyFix: onlyFix,
        pressed: btn.getAttribute('aria-pressed') };
    })()`).catch(() => null);
    ok('切「修复」分类只列修复条目、计数对得上', !!catFilter && catFilter.fix >= 0 && catFilter.onlyFix, catFilter);
    const cntNeg = await ev(`(function(){
      var n = document.createElement('div'); n.className = 'hello-upd';
      n.innerHTML = '<div class="hello-upd-hd"><span class="hello-upd-v">v9.9.9</span></div>';
      return (${cntJudge})(n);
    })()`);
    const cntOld = await ev(`(function(){
      var n = document.createElement('div'); n.className = 'hello-upd';
      n.innerHTML = '<div class="hello-upd-hd"><span class="hello-upd-v">v9.9.9</span></div>' +
        '<p class="hello-upd-sum">本版 3 处改动</p>';
      return (${cntJudge})(n);
    })()`);
    ok('反向对照：没分类 / 仍只报本版的旧摘要判据翻红',
      !!cntNeg && cntNeg.sumOk === false && cntNeg.catOk === false && cntNeg.previewOk === false &&
      !!cntOld && cntOld.sumOk === false && cntOld.catOk === false, { neg: cntNeg, old: cntOld });
    /* v334 用户圈图：「圈起来的虚线和标其实还是很丑」——抬头 › 与摘要虚线／›
       全撤，入口改细分隔线＋线性箭头。判据带反向对照，喂回旧样式必须翻红。 */
    const decoJudge = `(function(v,m){
      if (!v || !m) return null;
      var va = getComputedStyle(v, '::after').content || 'none', ms = getComputedStyle(m),
          svg = m.querySelector('svg.hello-upd-arrow');
      return { noChevron: va === 'none' && (m.textContent || '').indexOf('›') < 0,
               noUnderline: getComputedStyle(v).textDecorationLine === 'none' && ms.textDecorationLine === 'none',
               hairline: (Number.parseFloat(ms.borderTopWidth) || 0) >= 0.5,
               linear: !!svg && svg.querySelectorAll('path').length === 1 && svg.getAttribute('stroke-width') === '1.3',
               old: va !== 'none' || (m.textContent || '').indexOf('›') >= 0 || ms.textDecorationLine !== 'none' };
    })`;
    const deco = await ev(`(${decoJudge})(document.querySelector('.hello-ver'), document.querySelector('.hello-upd-more'))`).catch(() => null);
    ok('抬头版号无 › 字形、无下划线', !!deco && deco.noChevron && deco.noUnderline, deco);
    ok('摘要入口：细分隔线＋线性箭头，无虚线无 ›', !!deco && deco.hairline && deco.linear, deco);
    const decoNeg = await ev(`(function(){
      var v = document.createElement('button'); v.className = 'hello-ver';
      var m = document.createElement('button'); m.className = 'hello-upd-more';
      m.textContent = '看全部版本记录 ›'; m.style.textDecoration = 'underline dotted';
      return (${decoJudge})(v, m);
    })()`);
    ok('反向对照：旧装饰样式判据翻红', !!decoNeg && decoNeg.old === true, decoNeg);
    /* v336 首屏收束：话术贴按钮、致谢默认折、提示按 gap 出没；三条判据都带反向对照。 */
    const agreeJudge = `(function(a){ return !!a && !!a.closest('.hello-ft') && !a.closest('.hello-bd') && (a.textContent||'').indexOf('即视为你确认已年满 18 周岁') >= 0; })`;
    ok('确认话术贴在「确认进入」按钮旁',
      (await ev(`(${agreeJudge})(document.querySelector('.hello-agree'))`)) === true);
    ok('反向对照：话术离开卡底过不了判据',
      (await ev(`(${agreeJudge})((function(){var x=document.createElement('p');x.textContent='即视为你确认已年满 18 周岁';return x})())`)) === false);
    /* 2026-12-04 用户「致谢被省略缩起来不合理」→ 拆掉折叠、四段直接摊开（CSS v341）。
       判据反转：正文里不许再出现 details/hello-more，四个小节标题全在 .hello-ack 里可见。 */
    const ackJudge = `(function(bd){
      if (!bd || bd.querySelector('details, .hello-more')) return false;
      var ack = bd.querySelector('.hello-ack');
      if (!ack || getComputedStyle(ack).display === 'none') return false;
      var need = ['作者', '灵感', '借鉴', '网络已有想法'], seen = 0;
      var sts = ack.querySelectorAll('.hello-sec .hello-st');
      for (var i = 0; i < sts.length; i++) if (need.indexOf(sts[i].textContent) >= 0) seen++;
      return seen === 4;
    })`;
    ok('致谢四段直接摊开在正文（不再折叠）',
      (await ev(`(${ackJudge})(document.querySelector('.hello-bd'))`)) === true);
    ok('反向对照：混进折叠包装判据翻红',
      (await ev(`(${ackJudge})((function(){
        var bd=document.createElement('div');
        bd.innerHTML='<div class="hello-ack"><div class="hello-sec"><h3 class="hello-st">作者</h3></div><div class="hello-sec"><h3 class="hello-st">灵感</h3></div><div class="hello-sec"><h3 class="hello-st">借鉴</h3></div><div class="hello-sec"><h3 class="hello-st">网络已有想法</h3></div></div><details><summary>x</summary></details>';
        return bd;
      })())`)) === false);
    const helloScroll = await ev(`(function(){
      var bd = document.querySelector('.hello-bd'), hint = document.querySelector('.hello-scrollhint');
      if (!bd || !hint) return null;
      var pad = document.createElement('div'); pad.style.height = '600px';
      bd.appendChild(pad);
      bd.scrollTop = 0; bd.dispatchEvent(new Event('scroll'));
      var top = !hint.classList.contains('is-hidden');
      bd.scrollTop = bd.scrollHeight - bd.clientHeight; bd.dispatchEvent(new Event('scroll'));
      var end = hint.classList.contains('is-hidden');
      bd.scrollTop = 0; bd.dispatchEvent(new Event('scroll'));
      var back = !hint.classList.contains('is-hidden');
      bd.removeChild(pad); bd.dispatchEvent(new Event('scroll'));
      return { top: top, end: end, back: back,
               text: (hint.textContent||'').indexOf('下面还有内容') >= 0,
               noPointer: getComputedStyle(hint).pointerEvents === 'none' };
    })()`);
    ok('提示随偏差量出没：未读完可见、到底隐去、回顶再现',
      !!helloScroll && helloScroll.top && helloScroll.end && helloScroll.back, helloScroll);
    ok('滚动提示是纯文字且不挡手',
      !!helloScroll && helloScroll.text && helloScroll.noPointer, helloScroll);
    /* 2026-12-04 用户：「公告无法点击查看【版本更新】的内容」。
       版号是一枚按钮：点开「版本更新」；面板没收之前公告卡让开（z 110 的卡压不住
       .app 里的弹层，只能先藏），关掉面板再原样回来。 */
    ok('版号是一枚按钮', (await ev("(function(){var b=document.querySelector('.hello-hd .hello-ver');return !!b&&b.tagName==='BUTTON'})()")) === true);
    await ev("(function(){var b=document.querySelector('.hello-hd .hello-ver');if(b)b.click();return 1})()");
    await sleep(1800);
    const verTitle = await ev("(function(){var b=document.querySelector('.ov .sheet-hd b');return b?b.textContent:''})()");
    ok('点版号开出「版本更新」', verTitle === '版本更新', verTitle);
    ok('面板开着时公告卡让开', (await ev("(function(){var h=document.querySelector('.hello');return !!h&&getComputedStyle(h).visibility==='hidden'})()")) === true);
    if (SHOT) await shot('_gate_hello_ver.png');
    await ev("(function(){var b=document.querySelector('.ov .sheet-back');if(b)b.click();return 1})()");
    await sleep(700);
    ok('关掉版本更新后公告卡回来', (await ev("(function(){var h=document.querySelector('.hello');return !!h&&getComputedStyle(h).visibility==='visible'})()")) === true);
    /* 摘要里的「看全部版本记录」与抬头版号同一出口；让位要淡出淡回，不是硬闪。 */
    const upStyle = `(function(){var h=document.querySelector('.hello');if(!h)return null;var s=getComputedStyle(h);return {v:s.visibility,o:Number(s.opacity)}})`;
    await ev("(function(){var b=document.querySelector('#helloUpd .hello-upd-more');if(b)b.click();return 1})()");
    await sleep(1800);
    ok('点摘要入口也开「版本更新」', (await ev("(function(){var b=document.querySelector('.ov .sheet-hd b');return b?b.textContent:''})()")) === '版本更新');
    const yielded = await ev(`(${upStyle})()`);
    ok('开面板时公告淡让（hidden + opacity 0）', !!yielded && yielded.v === 'hidden' && yielded.o === 0, yielded);
    if (SHOT) await shot('_gate_hello_update.png');
    await ev("(function(){var b=document.querySelector('.ov .sheet-back');if(b)b.click();return 1})()");
    await sleep(700);
    const restored = await ev(`(${upStyle})()`);
    ok('关面板后公告淡回（visible + opacity 1）', !!restored && restored.v === 'visible' && restored.o === 1, restored);
    if (SHOT) await shot('_gate_hello.png');
    await sleep(4200);
    ok('公告卡不再 3 秒自关（不点不关）', (await ev("!!document.querySelector('.hello')")) === true);
    await ev("(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return 1})()");
    await sleep(700);
    ok('点「确认进入」关掉公告卡', (await ev("!!document.querySelector('.hello')")) === false);

    console.log('\n[C1] 只输一次：清掉 sessionStorage 再刷新仍放行（localStorage 记着）');
    await ev("(function(){try{sessionStorage.clear()}catch(e){}})()");
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(9000);
    ok('全新会话（sessionStorage 空）不再拦', (await ev("!!document.querySelector('.gate')")) === false);
    ok('刷新后长期记录还在', (await ev("localStorage.getItem('xz-gate-ok')")) === '1');
    ok('同时落了长期 cookie 兜底', /(?:^|;\s*)xz-gate-ok=1(?:;|$)/.test(await ev("document.cookie || ''")));

    console.log('\n[C1b] localStorage 写不进（配额满）时 cookie 兜底');
    /* 删掉 localStorage 那枚、只留 cookie：gatePassed 认 cookie 并顺手补记 localStorage */
    const cookieOnly = await ev("(function(){" +
      "try{localStorage.removeItem('xz-gate-ok')}catch(e){}" +
      "try{sessionStorage.clear()}catch(e){}" +
      "try{document.cookie='xz-gate-ok=1; Max-Age=31536000; Path=/; SameSite=Lax'}catch(e){}" +
      "return {c:document.cookie, p:XZ.gate.passed(), back:localStorage.getItem('xz-gate-ok')};})()");
    ok('只有 cookie 也放行', !!cookieOnly && cookieOnly.p === true, cookieOnly);
    ok('读到 cookie 顺手补记 localStorage', !!cookieOnly && cookieOnly.back === '1', cookieOnly);
    /* 模拟配额满：让 Storage.prototype.setItem 一律抛错，reset 后 open()（走 gateMark）
       只能靠 cookie 记；随后清掉内存旗标，passed() 仍靠 cookie 放行 */
    const quota = await ev("(function(){" +
      "var real=Storage.prototype.setItem;" +
      "XZ.gate.reset();" +
      "Storage.prototype.setItem=function(){throw new DOMException('quota','QuotaExceededError')};" +
      "var before=XZ.gate.passed();" +
      "try{XZ.gate.open()}catch(e){}" +
      "var ck=document.cookie; var after=XZ.gate.passed();" +
      "Storage.prototype.setItem=real;" +
      "return {before:before, ck:ck, after:after};})()");
    ok('三处清空后未通过', !!quota && quota.before === false, quota);
    ok('配额满时过门仍写进 cookie', !!quota && /(?:^|;\s*)xz-gate-ok=1(?:;|$)/.test(quota.ck || ''), quota);
    ok('配额满时 passed() 认 cookie', !!quota && quota.after === true, quota);

    console.log('\n[C1c] APK 原生 SharedPreferences 兜底（模拟 XZAndroid 桥）');
    const nv = await ev("(function(){" +
      "var marks=0, resets=0, flag=true;" +
      "window.XZAndroid={gateOk:function(){return flag},gateOkMark:function(){marks++},gateOkReset:function(){resets++}};" +
      "try{localStorage.removeItem('xz-gate-ok')}catch(e){}" +
      "try{sessionStorage.clear()}catch(e){}" +
      "try{document.cookie='xz-gate-ok=; Max-Age=0; Path=/'}catch(e){}" +
      "var n0=XZ.gate.passed();" +
      "var m0=marks;" +
      "XZ.gate.reset();" +
      "var r1=resets;" +
      "flag=false;" +
      "try{localStorage.removeItem('xz-gate-ok');sessionStorage.clear();document.cookie='xz-gate-ok=; Max-Age=0; Path=/'}catch(e){}" +
      "var n1=XZ.gate.passed();" +
      "try{delete window.XZAndroid}catch(e){window.XZAndroid=undefined}" +
      "return {n0:n0, m0:m0, r1:r1, n1:n1};})()");
    ok('原生记着放行时直接认', !!nv && nv.n0 === true, nv);
    ok('认原生后顺手补记其它几路', !!nv && nv.m0 >= 1, nv);
    ok('XZ.gate.reset() 也清原生记录', !!nv && nv.r1 >= 1, nv);
    ok('原生也清了就重新拦', !!nv && nv.n1 === false, nv);

    console.log('\n[C2] 量具旁路：webdriver=true 直接进');
    await ev("(function(){try{localStorage.removeItem('xz-gate-ok')}catch(e){}})()");
    await ev("(function(){try{sessionStorage.clear()}catch(e){}})()");
    await ev("(function(){try{document.cookie='xz-gate-ok=; Max-Age=0; Path=/'}catch(e){}})()");
    if (hideId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: hideId });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    /* 公告卡现在不点不关（2026-12-01 起），轮询窗口照旧够用：
       「门一次都没出现」与「卡出现过」各记一个开关。 */
    let sawGate = false, sawHello = false;
    for (let i = 0; i < 40 && !sawHello; i++) {
      await sleep(300);
      const st = await ev("(function(){return {g:!!document.querySelector('.gate'),h:!!document.querySelector('.hello')}})()");
      if (st && st.g) sawGate = true;
      if (st && st.h) sawHello = true;
    }
    ok('webdriver 已恢复 true', (await ev('navigator.webdriver')) === true);
    ok('量具不卡门（webdriver 放行）', sawGate === false);
    ok('量具照旧拿到公告卡', sawHello === true);
    if (SHOT) await shot('_gate_wd.png');
  } catch (e) {
    fail++;
    console.log('异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(900);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂');
    process.exit(fail ? 1 : 0);
  }
})();

/* ===========================================================
   _smoke_lib_off_manage.cjs — 字卡库停用管理（2027-01-01）
   用户：「已经停用的分组和停用的字卡无法单独查找然后修改权限；已经停用的字卡无法开启」。
   静态：停用筛选条/搜索开关/组详情横幅/卡面随组停用/卡面与设置恢复整组/管理分组只看停用+设置/ CSS v572。
   运行期（430×900 真触摸＋真点）：
     A 列表「只看停用」筛选与计数、行标「已停用 / N 张停用」
     B 进停用组：横幅＋恢复整组；随组停用标；单卡「已停用」可开启；开关改后列表跟着变
     C 普通组内单卡停用：只看停用只列停用卡；点开恢复立刻消失；看全部回全组
     D 管理分组：只看停用只列停用/含停用卡组；每行「设置」能进组设置；设置里 gsOff 点了当场改名＋提示
     E 搜索：只看停用开关筛出停用命中；命中行标停用；组停用标「组已停用」
     F 320 窄屏不横溢；零 JS 异常
   XZ_SERVE=dist 跑构建产物（静态仍读源码）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8851;
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-offmgr-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  console.log('\n=== 静态：源码 / 样式 / 英译 ===');
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  ok('停用工具函数：groupHasOff / groupOffCardN / cardOffEff',
    /function groupHasOff\(g\)/.test(src) && /function groupOffCardN\(g\)/.test(src) && /function cardOffEff\(g, c\)/.test(src));
  ok('列表页有「只看停用」筛选条并参与分组筛选（st.offOnly）',
    /data-lib-off="1"/.test(src) && /st\.offOnly \|\| groupHasOff\(g\)/.test(src) &&
    /st\.offOnly = !st\.offOnly/.test(src));
  ok('搜索页有「只看停用」开关（data-qoff），结果行带停用小标',
    /data-qoff="1"/.test(src) && /st\.offOnly && !cardOffEff\(g, c\)/.test(src) &&
    /lib-offmini/.test(src) && /组已停用/.test(src));
  ok('组详情：整组停用横幅＋「恢复这一组」，随组停用卡标，进组继承 st.offOnly',
    /id="libOffBanner"/.test(src) && /id="lgRestoreGroup"/.test(src) &&
    /随组停用/.test(src) && /lg\.offOnly = !!st\.offOnly/.test(src) && /cardOffEff\(g, c\)/.test(src));
  ok('卡片／媒体改字层：给 TA 用带组停用说明，「恢复这一组」就地去掉停用行',
    /id="edGrpOn"/.test(src) && /id="mvGrpOn"/.test(src) &&
    /这一组现在停用着：整组的卡 TA 都抽不到/.test(src) && /这一组已恢复/.test(src));
  ok('组设置：gsOff / gsAsk 点击后更新按钮文案与 toast（旧版点了不动像点不动）',
    /bd\.querySelector\('#gsOff'\)\.addEventListener\('click'[\s\S]{0,260}this\.textContent = now \? '已停用' : '开着'/.test(src) &&
    /this\.textContent = now \? '开着' : '关着'/.test(src));
  ok('管理分组：只看停用钮＋行内「设置」直通权限，行标显示停用张数',
    /id="mgOnlyOff"/.test(src) && /data-mg="set"/.test(src) && /张停用/.test(src) &&
    /onlyOff && !groupHasOff\(g\)/.test(src));
  ok('停用管理清单：openOffManage / 列表入口 #libOffMgr / ⋯ 菜单 data-a=offmanage / 一键恢复与设置直通',
    /function openOffManage\(\)/.test(src) && /id="libOffMgr"/.test(src) &&
    /data-a="offmanage"/.test(src) && /data-om="restoreg"/.test(src) &&
    /data-om="restorec"/.test(src) && /data-om="offcards"/.test(src) &&
    /data-om="set"/.test(src));
  ok('CSS v573：停用管理清单行 / 分组标题 / 动作列',
    /v573 · 字卡库停用管理清单/.test(css) && /\.lib-omhd\{/.test(css) &&
    /\.lib-omrow\{/.test(css) && /\.lib-omacts\{/.test(css));
  ok('CSS v572：筛选条 / 横幅 / 停用小标 / 夜间反转',
    /v572 · 字卡库停用管理/.test(css) && /\.lib-offbar\{/.test(css) &&
    /\.lib-offchip\.on\{/.test(css) && /\.lib-offbanner\{/.test(css) && /\.lib-offmini\{/.test(css));
  ok('英译补「只看停用 / 恢复这一组 / 随组停用 / 组已停用」与计数正则',
    /'只看停用': 'Show disabled'/.test(en) && /'恢复这一组': 'Restore group'/.test(en) &&
    /'随组停用': 'Disabled with group'/.test(en) && /'组已停用': 'Group disabled'/.test(en) &&
    /Groups \$1 · single cards \$2/.test(en));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; }
      catch (e) {}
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
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' +
          String((d && d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error :: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const center = async (sel) => ev(`(function(){
      var el=document.querySelector(${JSON.stringify(sel)});
      if(!el) return null;
      var r=el.getBoundingClientRect();
      if(r.width<=0||r.height<=0) return null;
      return {x:r.left+r.width/2, y:r.top+r.height/2};
    })()`);
    const tapXY = async (x, y) => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 1 }] });
      await sleep(55);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(320);
    };
    const tap = async (sel) => {
      const c = await center(sel);
      if (!c) throw new Error('找不到/不可见：' + sel);
      await tapXY(c.x, c.y);
    };
    const click = async (sel) => {
      const okc = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;el.click();return true;})()`);
      if (!okc) throw new Error('找不到可点：' + sel);
      await sleep(320);
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`if (XZ.gate && XZ.gate.open) XZ.gate.open(); XZ.splash && XZ.splash.hide && XZ.splash.hide();`);
    await waitFor(`(function(){var b=document.getElementById('boot');if(!b)return true;var cs=getComputedStyle(b);return cs.pointerEvents==='none'||cs.display==='none'||cs.visibility==='hidden';})()`, 12000);
    await sleep(1000);
    for (let i = 0; i < 24; i++) {
      const has = await ev(`!!document.querySelector('.hello')`);
      if (!has) { await sleep(500); if (!await ev(`!!document.querySelector('.hello')`)) break; }
      await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return;}var o=document.querySelector('.hello-ok');if(o)o.click();})()`);
      await sleep(300);
    }
    for (let k = 0; k < 8; k++) {
      const had = await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('button'));var b=bs.filter(function(x){var t=(x.textContent||'').trim();return t==='先不用'||t==='别再问我';})[0];if(b){b.click();return true;}return false;})()`);
      await sleep(180);
      if (!had) break;
    }

    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      gs = gs.filter(function(x){ return !/^g_offm_/.test(x.id); });
      gs.push({ id:'g_offm_a', name:'停用管理组A', category:'主字卡', scope:'public', contactId:'',
        cards:['甲停','乙停','丙开'], offCards:['甲停'], off:true });
      gs.push({ id:'g_offm_b', name:'停用卡组B', category:'主字卡', scope:'public', contactId:'',
        cards:['旧卡停','新卡开','另一停'], offCards:['旧卡停','另一停'], off:false });
      gs.push({ id:'g_offm_c', name:'普通组C', category:'主字卡', scope:'public', contactId:'',
        cards:['清楚一','清楚二'], offCards:[], off:false });
      XZ.data.groups = gs;
      XZ.flush && XZ.flush();
      XZ.go('cards');
    })()`);
    await sleep(800);
    await ev(`(function(){var b=document.querySelector('.lib-row[data-g="g_offm_c"]');return !!b;})()`);

    console.log('\n=== A. 列表「只看停用」 ===');
    // 确保当前在公用/主字卡且无抽屉筛选干扰
    const bar0 = await ev(`(function(){
      var bar=document.querySelector('#libOffBar');
      var chip=bar&&bar.querySelector('[data-lib-off]');
      var rows=[].slice.call(document.querySelectorAll('.lib-row'));
      var rowA=rows.filter(function(r){return r.getAttribute('data-g')==='g_offm_a';})[0];
      var rowB=rows.filter(function(r){return r.getAttribute('data-g')==='g_offm_b';})[0];
      return { hasBar:!!bar, chipTxt:chip?chip.textContent.trim():'', on:!!(chip&&chip.classList.contains('on')),
        aTxt:rowA?rowA.textContent.trim():'', bTxt:rowB?rowB.textContent.trim():'' };
    })()`);
    ok('列表顶部出现「只看停用」筛选条，带组/单卡计数',
      bar0.hasBar && /只看停用/.test(bar0.chipTxt) && /组 2/.test(bar0.chipTxt) && /单卡 3/.test(bar0.chipTxt),
      JSON.stringify(bar0.chipTxt));
    ok('行上明标「已停用」与「N 张停用」，不再只靠半透明',
      /已停用/.test(bar0.aTxt) && /1 张停用/.test(bar0.aTxt) && /2 张停用/.test(bar0.bTxt),
      JSON.stringify({ a: bar0.aTxt.slice(0, 48), b: bar0.bTxt.slice(0, 48) }));
    await click('#libOffBar [data-lib-off]');
    const bar1 = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.lib-row')).map(function(r){return r.getAttribute('data-g');});
      var chip=document.querySelector('#libOffBar [data-lib-off]');
      return { rows:rows, on:!!(chip&&chip.classList.contains('on')) };
    })()`);
    ok('点「只看停用」只列停用组与含停用卡组（C 不在），chip 亮起',
      bar1.on && bar1.rows.indexOf('g_offm_a') >= 0 && bar1.rows.indexOf('g_offm_b') >= 0 &&
      bar1.rows.indexOf('g_offm_c') < 0, JSON.stringify(bar1.rows));

    console.log('\n=== B. 停用组详情：横幅＋随组停用＋恢复 ===');
    await click('.lib-row[data-g="g_offm_a"]');
    await sleep(400);
    const gv = await ev(`(function(){
      var ban=document.querySelector('#libOffBanner');
      var cards=[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).map(function(c){
        return { t:(c.querySelector('.tx')||{}).textContent||'', off:c.classList.contains('off'),
          tag:(c.querySelector('.lib-offtag')||{}).textContent||'' };
      });
      return { ban:!!ban, banBtn:!!document.querySelector('#lgRestoreGroup'), meta:(document.querySelector('.lib-gmeta')||{}).textContent||'', cards:cards };
    })()`);
    ok('整组停用时组详情顶部有恢复横幅与「恢复这一组」钮',
      gv.ban && gv.banBtn && /已停用/.test(gv.meta), JSON.stringify(gv.meta));
    ok('组里卡片按有效停用标：单卡停用写「已停用」、其余写「随组停用」并变灰',
      gv.cards.length === 3 && gv.cards.every(function (c) { return c.off; }) &&
      gv.cards[0].tag === '已停用' && gv.cards[1].tag === '随组停用' && gv.cards[2].tag === '随组停用',
      JSON.stringify(gv.cards));
    // 点开单卡层：有「这一组已停用 · 恢复这一组」，点了就地恢复
    await ev(`document.querySelectorAll('.lib-cards .lib-card')[0].click()`);
    await sleep(450);
    const sh0 = await ev(`(function(){
      return { offBtn:(document.querySelector('#edOff')||{}).textContent||'',
        hint:(document.querySelector('#edOffHint')||{}).textContent||'',
        grpBtn:!!document.querySelector('#edGrpOn') };
    })()`);
    ok('卡片层写明整组停用，并带「恢复这一组」；单卡仍单标已停用',
      sh0.offBtn === '已停用' && sh0.grpBtn && /这一组现在停用着/.test(sh0.hint), JSON.stringify(sh0));
    await click('#edGrpOn');
    const sh1 = await ev(`(function(){
      return { off:XZ.groupById('g_offm_a').off, grpBtn:!!document.querySelector('#edGrpOn'),
        hint:(document.querySelector('#edOffHint')||{}).textContent||'',
        ban:!!document.querySelector('#libOffBanner') };
    })()`);
    ok('点「恢复这一组」：落库 off=false、层里去掉组停用行、底下列表横幅撤掉',
      sh1.off === false && !sh1.grpBtn && /停用后这一张不再被抽到/.test(sh1.hint) && !sh1.ban, JSON.stringify(sh1));
    // 关掉卡片层，回组详情：只看停用仍开着，只应剩单卡停用的甲停
    await ev(`XZ.closeSheet()`);
    await sleep(350);
    const gv2 = await ev(`(function(){
      var cards=[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).map(function(c){
        return (c.querySelector('.tx')||{}).textContent||'';
      });
      return { cards:cards, offOnlyBtn:(document.querySelector('[data-lg-act="offonly"]')||{}).textContent||'' };
    })()`);
    ok('恢复整组后「只看停用」还在：只列单卡停用的甲停',
      gv2.cards.length === 1 && gv2.cards[0] === '甲停' && gv2.offOnlyBtn === '看全部', JSON.stringify(gv2));
    // 点甲停 → 改成开着 → 从过滤列表消失
    await ev(`document.querySelectorAll('.lib-cards .lib-card')[0].click()`);
    await sleep(450);
    const eb0 = await ev(`(document.querySelector('#edOff')||{}).textContent||''`);
    await click('#edOff');
    const eb1 = await ev(`(function(){
      return { btn:(document.querySelector('#edOff')||{}).textContent||'',
        offCards:XZ.groupById('g_offm_a').offCards,
        list:(document.querySelector('.lib-cards')||{}).textContent||'' };
    })()`);
    ok('单卡「已停用」点一下变「开着」并落库，过滤列表里消失',
      eb0 === '已停用' && eb1.btn === '开着' && eb1.offCards.length === 0 && /没有停用的卡/.test(eb1.list),
      JSON.stringify(eb1));
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\n=== C. 普通组内的停用字卡 ===');
    await click('#lgBack');
    await sleep(450);
    // 列表仍只看停用：A 已无停用（被筛掉），B 还在
    const rowsAfterA = await ev(`[].slice.call(document.querySelectorAll('.lib-row')).map(function(r){return r.getAttribute('data-g');})`);
    ok('回列表仍只列停用/含停用卡组：A 已恢复→消失，B 还在',
      rowsAfterA.indexOf('g_offm_a') < 0 && rowsAfterA.indexOf('g_offm_b') >= 0, JSON.stringify(rowsAfterA));
    await click('.lib-row[data-g="g_offm_b"]');
    await sleep(450);
    const b0 = await ev(`(function(){
      var cards=[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).map(function(c){
        return { t:(c.querySelector('.tx')||{}).textContent||'', tag:(c.querySelector('.lib-offtag')||{}).textContent||'' };
      });
      return { cards:cards, offOnly:(document.querySelector('[data-lg-act="offonly"]')||{}).textContent||'' };
    })()`);
    ok('从筛选列表进普通组：继承只看停用，只列两张停用卡并带「已停用」标',
      b0.cards.length === 2 && b0.cards[0].t === '旧卡停' && b0.cards[0].tag === '已停用' &&
      b0.cards[1].t === '另一停' && b0.offOnly === '看全部', JSON.stringify(b0));
    await ev(`document.querySelectorAll('.lib-cards .lib-card')[0].click()`);
    await sleep(450);
    await click('#edOff');
    const b1 = await ev(`(function(){
      return { offCards:XZ.groupById('g_offm_b').offCards,
        list:[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).map(function(c){return (c.querySelector('.tx')||{}).textContent;}) };
    })()`);
    ok('点开「旧卡停」改回开着：offCards 只剩另一停、列表立刻少一张',
      b1.offCards.length === 1 && b1.offCards[0] === '另一停' && b1.list.length === 1 && b1.list[0] === '另一停',
      JSON.stringify(b1));
    await ev(`XZ.closeSheet()`);
    await sleep(300);
    await click('[data-lg-act="offonly"]');
    const b2 = await ev(`[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).length`);
    ok('点「看全部」三张卡都回来', b2 === 3, 'n=' + b2);
    await click('#lgBack');
    await sleep(400);

    console.log('\n=== D. 管理分组：只看停用＋设置直通＋gsOff 当场回显 ===');
    await click('[data-act="more"]');
    await sleep(350);
    await click('[data-a="manage"]');
    await sleep(450);
    const mg0 = await ev(`(function(){
      return { rows:[].slice.call(document.querySelectorAll('#mgList [data-id]')).length,
        chip:!!document.querySelector('#mgOnlyOff'), hasSet:!!document.querySelector('[data-mg="set"]') };
    })()`);
    await click('#mgOnlyOff');
    const mg1 = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#mgList [data-id]'));
      var ids=rows.map(function(r){return r.getAttribute('data-id');});
      var txt=document.querySelector('#mgList').textContent||'';
      return { ids:ids, txt:txt, onlyOn:!!document.querySelector('#mgOnlyOff.on') };
    })()`);
    ok('管理分组有「只看停用」钮，开启后只列停用/含停用卡组（A 已恢复、C 正常 → 都没了，只剩停用卡组或停用组）',
      mg0.chip && mg0.hasSet && mg1.onlyOn &&
      mg1.ids.indexOf('g_offm_c') < 0 &&
      mg1.ids.indexOf('g_offm_a') < 0 &&
      (mg1.ids.indexOf('g_offm_b') >= 0 || mg1.ids.length === 0),
      JSON.stringify({ ids: mg1.ids, rows0: mg0.rows }));
    ok('行上「设置」直通这一组设置（权限/绑给谁/私密都在里面）',
      await ev(`!!document.querySelector('#mgList [data-id="g_offm_b"] [data-mg="set"]')`));
    await click('#mgList [data-id="g_offm_b"] [data-mg="set"]');
    await sleep(450);
    const set0 = await ev(`(function(){
      var sh=document.querySelector('.sheet');
      return { open:!!sh, off:(document.querySelector('#gsOff')||{}).textContent||'',
        ask:!!document.querySelector('#gsAsk'), title:(document.querySelector('.sheet h3,.sheet .sh-t')||{}).textContent||'' };
    })()`);
    ok('点设置进入这一组设置层（gsOff 开着）', set0.open && set0.off === '开着', JSON.stringify(set0));
    await click('#gsOff');
    const set1 = await ev(`(function(){
      return { off:XZ.groupById('g_offm_b').off, txt:(document.querySelector('#gsOff')||{}).textContent||'',
        toast:(document.querySelector('.toast')||{}).textContent||'' };
    })()`);
    ok('组设置点「开着」→「已停用」当场回显＋toast＋落库',
      set1.off === true && set1.txt === '已停用' && /已停用/.test(set1.toast), JSON.stringify(set1));
    await click('#gsOff');
    const set2 = await ev(`(function(){
      var ts=[].slice.call(document.querySelectorAll('.toast'));
      return { off:XZ.groupById('g_offm_b').off, txt:(document.querySelector('#gsOff')||{}).textContent||'',
        toast:(ts.length?ts[ts.length-1].textContent:'') };
    })()`);
    ok('再点「已停用」→「开着」恢复（旧代码不更新文案，看着像无法开启）',
      set2.off === false && set2.txt === '开着' && /已恢复/.test(set2.toast), JSON.stringify(set2));
    if (set0.ask) {
      const ask0 = await ev(`(document.querySelector('#gsAsk')||{}).textContent||''`);
      await click('#gsAsk');
      const ask1 = await ev(`({ on:!!XZ.groupById('g_offm_b').ask, txt:(document.querySelector('#gsAsk')||{}).textContent||'' })`);
      ok('组设置「当问句用」点击也当场换文案（开着/关着）',
        ask1.txt !== ask0 && ((ask1.on && ask1.txt === '开着') || (!ask1.on && ask1.txt === '关着')), JSON.stringify({ ask0, ask1 }));
    }
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\n=== D2. 停用管理清单：一处找齐、一键恢复、设置直通 ===');
    await ev(`(function(){
      var a=XZ.groupById('g_offm_a'), b=XZ.groupById('g_offm_b');
      a.off=true; a.offCards=['甲停'];
      b.off=false; b.offCards=['旧卡停','另一停'];
      XZ.touch && XZ.touch();
      XZ.go('cards');
    })()`);
    await sleep(600);
    await click('#libOffMgr');
    await sleep(400);
    const om0 = await ev(`(function(){
      var sh=document.querySelector('.sheet');
      return { open:!!sh, title:(sh&&sh.textContent||'').indexOf('停用管理')>=0,
        gN:(document.querySelector('#omGN')||{}).textContent||'',
        cN:(document.querySelector('#omCN')||{}).textContent||'',
        gRows:[].slice.call(document.querySelectorAll('#omGroups .lib-omrow')).map(function(r){return r.getAttribute('data-omg');}),
        cRows:[].slice.call(document.querySelectorAll('#omCards .lib-omrow')).map(function(r){return (r.querySelector('b')||{}).textContent||'';}) };
    })()`);
    ok('列表「停用管理」打开整本清单：2 组 / 3 张单卡停用都在（跨分类、跨抽屉）',
      om0.open && om0.title && om0.gN === '2' && om0.cN === '3' &&
      om0.gRows.indexOf('g_offm_a') >= 0 && om0.gRows.indexOf('g_offm_b') >= 0 &&
      om0.cRows.indexOf('甲停') >= 0 && om0.cRows.indexOf('旧卡停') >= 0 && om0.cRows.indexOf('另一停') >= 0,
      JSON.stringify(om0));
    // 搜索过滤
    await ev(`(function(){var i=document.querySelector('#omQ'); i.value='旧'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(300);
    const om1 = await ev(`(function(){
      return { gN:(document.querySelector('#omGN')||{}).textContent||'', cN:(document.querySelector('#omCN')||{}).textContent||'',
        gRows:document.querySelectorAll('#omGroups .lib-omrow').length,
        cRows:document.querySelectorAll('#omCards .lib-omrow').length };
    })()`);
    ok('清单搜索「旧」只留相关分组与单卡', om1.gN === '1' && om1.cN === '1' && om1.gRows === 1 && om1.cRows === 1, JSON.stringify(om1));
    await ev(`(function(){var i=document.querySelector('#omQ'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(300);
    // 恢复整组 A
    await click('#omGroups [data-omg="g_offm_a"] [data-om="restoreg"]');
    const om2 = await ev(`(function(){
      var rowA=document.querySelector('#omGroups [data-omg="g_offm_a"]');
      return { off:XZ.groupById('g_offm_a').off,
        gRows:document.querySelectorAll('#omGroups .lib-omrow').length,
        rowATxt:rowA?rowA.textContent.trim():'',
        rowAOffCards:!!(rowA&&rowA.querySelector('[data-om="offcards"]')),
        cN:(document.querySelector('#omCN')||{}).textContent||'',
        toast:(function(){var ts=[].slice.call(document.querySelectorAll('.toast'));return ts.length?ts[ts.length-1].textContent:'';})() };
    })()`);
    ok('清单点「恢复整组」：A 立刻恢复，行变成「看停用卡」（仍含单卡甲停），单卡甲停留在清单里',
      om2.off === false && om2.rowAOffCards && !/整组已停用/.test(om2.rowATxt) &&
      om2.cN === '3' && /已恢复/.test(om2.toast), JSON.stringify(om2));
    // 恢复单卡 甲停
    await click('#omCards [data-omc="g_offm_a"][data-omt="甲停"] [data-om="restorec"]');
    const om3 = await ev(`(function(){
      return { offCards:XZ.groupById('g_offm_a').offCards,
        cN:(document.querySelector('#omCN')||{}).textContent||'' };
    })()`);
    ok('清单一键恢复单卡甲停：offCards 清空、单卡清单少一张',
      om3.offCards.length === 0 && om3.cN === '2', JSON.stringify(om3));
    // 点「看停用卡」进组并只看停用
    await click('#omGroups [data-omg="g_offm_b"] [data-om="offcards"]');
    await sleep(450);
    const om4 = await ev(`(function(){
      return { sheet:!!document.querySelector('#omQ'), name:(document.querySelector('.lib-name')||{}).value||'',
        cards:[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).map(function(c){return (c.querySelector('.tx')||{}).textContent||'';}) };
    })()`);
    ok('清单点「看停用卡」：直接进这一组并只看停用卡（旧卡停 / 另一停）',
      !om4.sheet && /停用卡组B/.test(om4.name) && om4.cards.length === 2 &&
      om4.cards.indexOf('旧卡停') >= 0 && om4.cards.indexOf('另一停') >= 0, JSON.stringify(om4));
    // 回列表，再从清单点「设置」直通组设置（权限）
    await click('#lgBack');
    await sleep(400);
    await click('#libOffMgr');
    await sleep(350);
    await click('#omGroups [data-omg="g_offm_b"] [data-om="set"]');
    await sleep(450);
    const om5 = await ev(`(function(){
      return { sheet:!!document.querySelector('#omQ'), gsOff:(document.querySelector('#gsOff')||{}).textContent||'',
        hasPrivate:!!document.querySelector('#gsPrivate'), hasOffFor:!!document.querySelector('#gsOffFor') };
    })()`);
    ok('清单点「设置」直通这一组的权限设置（按人禁用／私密册都在）',
      !om5.sheet && om5.gsOff === '开着' && om5.hasPrivate && om5.hasOffFor, JSON.stringify(om5));
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\n=== E. 搜索：只看停用筛出停用命中＋标停用 ===');
    // 先保证 B 组有停用卡（前面恢复旧卡停只剩另一停；再停用一张让搜索多命中）
    await ev(`(function(){
      var a=XZ.groupById('g_offm_a'), b=XZ.groupById('g_offm_b');
      a.off=true; a.offCards=['甲停'];
      b.off=false; b.offCards=['旧卡停','另一停'];
      XZ.touch && XZ.touch();
      XZ.go('cards');
    })()`);
    await sleep(500);
    // 搜索「停」
    await ev(`(function(){
      var inp=document.querySelector('#libSearchInput');
      inp.value='停'; inp.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await sleep(600);
    const sr0 = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.lib-search-row'));
      var qoff=document.querySelector('[data-qoff]');
      return { qoff:!!qoff, on:!!(qoff&&qoff.classList.contains('on')),
        n:rows.length, txt:rows.map(function(r){return r.textContent.trim();}).join(' | ') };
    })()`);
    ok('搜索范围行出现「只看停用」开关', sr0.qoff, JSON.stringify({ n: sr0.n }));
    // 若之前 st.offOnly 被组详情「看全部」关掉了，这里打开
    if (!sr0.on) await click('[data-qoff]');
    await sleep(400);
    const sr1 = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.lib-search-row'));
      var g=[].slice.call(document.querySelectorAll('.lib-list > .lib-row:not(.lib-search-row)'));
      return { rows:rows.map(function(r){return {t:r.textContent.trim(), mini:(r.querySelector('.lib-offmini')||{}).textContent||''};}),
        groups:g.map(function(r){return {t:r.textContent.trim(), mini:(r.querySelector('.lib-offmini')||{}).textContent||''};}) };
    })()`);
    ok('只看停用开：分组命中带「组已停用／N 张停用」，字卡命中带「已停用」',
      sr1.groups.some(function (x) { return /停用管理组A/.test(x.t) && x.mini === '组已停用'; }) &&
      sr1.groups.some(function (x) { return /停用卡组B/.test(x.t) && /张停用/.test(x.mini); }) &&
      sr1.rows.some(function (x) { return /旧卡停/.test(x.t) && x.mini === '已停用'; }) &&
      sr1.rows.every(function (x) { return x.mini === '已停用' || x.mini === '组已停用'; }),
      JSON.stringify(sr1).slice(0, 300));
    // 点搜索结果「旧卡停」进组并定位到那张
    await ev(`(function(){
      var r=[].slice.call(document.querySelectorAll('.lib-search-row')).filter(function(x){return /旧卡停/.test(x.textContent);})[0];
      if(r) r.click();
    })()`);
    await sleep(650);
    const sr2 = await ev(`(function(){
      var cards=[].slice.call(document.querySelectorAll('.lib-cards .lib-card')).map(function(c){return (c.querySelector('.tx')||{}).textContent;});
      return { cards:cards, group:(document.querySelector('.lib-name')||{}).value||'' };
    })()`);
    ok('点停用字卡命中进组并只列停用卡（含旧卡停 / 另一停）',
      /停用卡组B/.test(sr2.group) && sr2.cards.indexOf('旧卡停') >= 0 && sr2.cards.indexOf('另一停') >= 0,
      JSON.stringify(sr2));
    await ev(`XZ.resolveHash ? 0 : 0`);

    console.log('\n=== F. 320 窄屏与零异常 ===');
    await ev(`XZ.go('cards')`);
    await sleep(450);
    // 退出搜索态：清空搜索框
    await ev(`(function(){var inp=document.querySelector('#libSearchInput'); if(inp){inp.value=''; inp.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
    await sleep(450);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await sleep(500);
    const nar = await ev(`(function(){
      var b=document.querySelector('#libBody');
      return { sw:b?b.scrollWidth:0, cw:b?b.clientWidth:0, doc:document.documentElement.scrollWidth, vw:innerWidth };
    })()`);
    ok('320 宽列表页不横溢', nar.sw <= nar.cw + 1 && nar.doc <= nar.vw + 1, JSON.stringify(nar));
    // 进组看横幅/工具轨
    await ev(`(function(){var r=document.querySelector('.lib-row[data-g="g_offm_a"]'); if(r) r.click();})()`);
    await sleep(500);
    const nar2 = await ev(`(function(){
      var b=document.querySelector('#libBody');
      return { sw:b?b.scrollWidth:0, cw:b?b.clientWidth:0 };
    })()`);
    ok('320 宽停用组详情（横幅＋工具轨）不横溢', nar2.sw <= nar2.cw + 1, JSON.stringify(nar2));
    if (await ev(`!!document.querySelector('#lgBack')`)) { await click('#lgBack'); await sleep(400); }
    const hasMgr = await ev(`!!document.querySelector('#libOffMgr')`);
    if (hasMgr) {
      await click('#libOffMgr');
      await sleep(400);
      const nar3 = await ev(`(function(){
        var sh=document.querySelector('.sheet');
        var b=sh&&sh.querySelector('.sheet-bd')||sh;
        return { sw:sh?sh.scrollWidth:0, cw:sh?sh.clientWidth:0, bsw:b?b.scrollWidth:0, bcw:b?b.clientWidth:0 };
      })()`);
      ok('320 宽停用管理清单不横溢', nar3.sw <= nar3.cw + 1 && nar3.bsw <= nar3.bcw + 1, JSON.stringify(nar3));
      await ev(`XZ.closeSheet()`);
      await sleep(250);
    }

    ok('全程零 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n=== 合计：' + pass + ' 过 / ' + fail + ' 失败 ===' + (SERVE_DIST ? '（dist）' : '（源码）'));
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});

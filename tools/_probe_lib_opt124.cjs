/* 字卡库 1+2+4（2026-12-04）：
   ① 导入预览的搜索 / 书 / 类筛选与「只选新建」
   ② 本次导入标记、回看面板（停用/恢复/移动/只删新建）
   ④ 组内多选「停用/恢复」与「只看停用」
   临时 profile，自起 8836。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8836;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-opt124-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function P(x) { return JSON.stringify(x); }

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = [];
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list.length) break; } catch (e) {} await sleep(200); }
    const page = list.find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push(d.text + ' ' + ((d.exception && d.exception.description) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error(d.text + ' :: ' + ((d.exception && d.exception.description) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result.result.value;
    };
    const click = async sel => {
      const done = await ev(`(function(){var e=document.querySelector(${P(sel)});if(!e)return false;e.click();return true;})()`);
      if (!done) throw new Error('点不到 ' + sel);
      await sleep(180);
    };
    const waitFor = async (expr, ms) => {
      const t = Date.now();
      while (Date.now() - t < (ms || 5000)) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };
    const shot = async name => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_libopt124=' + Date.now() });
    await waitFor(`typeof XZ==='object' && !!document.querySelector('.view.cx')`, 15000);
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();return true;})()`);
    await sleep(400);

    /* 预置：一个老组（用于「并入」），一个三张卡的停用测试组 */
    await ev(`(function(){
      XZ.data.groups = [];
      var a = XZ.newGroup({ name: '旧组', category: '主字卡', scope: 'public' });
      XZ.addCards(a.id, ['旧卡']);
      var b = XZ.newGroup({ name: '停用测试', category: '主字卡', scope: 'public' });
      XZ.addCards(b.id, ['甲', '乙', '丙']);
      XZ.setCardOff(b.id, '乙', true);
      window.__gid = { old: a.id, off: b.id };
      XZ.touch();
      XZ.go('cards');
      return true;
    })()`);
    await waitFor(`!!document.querySelector('.view.lib') && !!document.querySelector('.lib-tab')`, 10000);

    const pkg = {
      app: 'xuzika-cards', v: 2, time: Date.now(), groups: [
        { name: '旧组', category: '主字卡', scope: 'public', contactId: '', ask: false, cards: ['旧卡', '新卡'] },
        { name: '新公用', category: '主字卡', scope: 'public', contactId: '', ask: false, cards: ['公用一', '公用二'] },
        { name: '新大众颜', category: '颜文字', scope: 'mass', contactId: '', ask: false, cards: ['(￣▽￣)', '(｡•ω•｡)'] },
        { name: '新大众拍', category: '拍一拍', scope: 'mass', contactId: '', ask: false, cards: ['拍了拍头', '摸摸头'] },
        { name: '新专属', category: '主字卡', scope: 'own', contactId: 'c0', ask: false, cards: ['专属一'] }
      ]
    };

    console.log('\n=== [1] 导入预览筛选 ===');
    await click('[data-act="more"]');
    await waitFor(`!!document.querySelector('.sheet')`, 4000);
    await click('.sheet [data-a="import"]');
    await waitFor(`!!document.querySelector('#imText')`, 5000);
    await ev(`(function(){
      var t = document.querySelector('#imText');
      t.value = ${P(JSON.stringify(pkg))};
      t.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await click('#imGo');
    ok('预览出现', await waitFor(`!!document.querySelector('#imPrevList') && document.querySelectorAll('#imPrevList .xp-row').length === 5`, 5000));
    ok('预览有搜索框', await ev(`!!document.querySelector('#imQ')`));
    ok('书 chips：全部/公用/大众/专属', await ev(`(function(){
      var t = Array.from(document.querySelectorAll('#imBookChips button')).map(function(b){return b.textContent;}).join('|');
      return t.indexOf('全部')===0 && t.indexOf('公用')>0 && t.indexOf('大众')>0 && t.indexOf('专属')>0;
    })()`));
    ok('类 chips：主字卡/颜文字/拍一拍', await ev(`(function(){
      var t = Array.from(document.querySelectorAll('#imCatChips button')).map(function(b){return b.textContent;}).join('|');
      return t.indexOf('主字卡')>0 && t.indexOf('颜文字')>0 && t.indexOf('拍一拍')>0;
    })()`));

    /* 搜组名 */
    await ev(`(function(){var q=document.querySelector('#imQ');q.value='大众';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(200);
    ok('搜「大众」筛出 2 组', await ev(`document.querySelectorAll('#imPrevList .xp-row').length`) === 2);
    ok('汇总报当前筛出 2 组', await ev(`document.querySelector('#imSum2').textContent.indexOf('当前筛出 2 组')>=0`));
    /* 清搜索 + 选大众书 */
    await ev(`(function(){var q=document.querySelector('#imQ');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(150);
    await click('#imBookChips [data-imb="mass"]');
    ok('点「大众」只剩大众的 2 组', await ev(`document.querySelectorAll('#imPrevList .xp-row').length`) === 2);
    ok('类别 chips 只剩大众里有的类', await ev(`(function(){
      var t = Array.from(document.querySelectorAll('#imCatChips button')).map(function(b){return b.textContent;}).join('|');
      return t.indexOf('颜文字')>0 && t.indexOf('拍一拍')>0 && t.indexOf('主字卡')<0;
    })()`));
    await click('#imCatChips [data-imc2="拍一拍"]');
    ok('再点「拍一拍」只剩 1 组', await ev(`document.querySelectorAll('#imPrevList .xp-row').length`) === 1);

    /* 全选这些 / 只选新建 */
    await click('#imNone');
    ok('全部清空后已选 0 组', await ev(`document.querySelector('#imSum2').textContent.indexOf('将导入 0 组')===0`));
    await click('#imAll');
    ok('全选这些只勾当前筛出的 1 组', await ev(`document.querySelectorAll('#imPrevList .xp-ck:checked').length===1`) &&
      await ev(`document.querySelector('#imSum2').textContent.indexOf('将导入 1 组')===0`));
    await click('#imNew');
    ok('只选新建：汇总报 4 组', await ev(`document.querySelector('#imSum2').textContent.indexOf('将导入 4 组')===0`));
    await click('#imBookChips [data-imb="all"]');
    await click('#imCatChips [data-imc2="all"]');
    ok('只选新建：并进老组的「旧组」不勾，其余 4 组勾上', await ev(`(function(){
      var rows = Array.from(document.querySelectorAll('#imPrevList .xp-row')).map(function(r){
        return [r.querySelector('.xp-k').childNodes[0].textContent, r.querySelector('.xp-ck').checked];
      });
      var old = rows.filter(function(r){return r[0]==='旧组';})[0];
      return old && old[1]===false && rows.filter(function(r){return r[1];}).length===4;
    })()`));

    /* 回到全部，全选 5 组后导入 */
    await click('#imBookChips [data-imb="all"]');
    await click('#imCatChips [data-imc2="all"]');
    await click('#imAll');
    ok('准备导入 5 组', await ev(`document.querySelector('#imSum2').textContent.indexOf('将导入 5 组')===0`));
    await shot('_lib_import_preview.png');
    await click('[data-sc="all"]');
    await waitFor(`!document.querySelector('#imPrevList')`, 8000);
    await sleep(500);

    console.log('\n=== [2] 本次导入标记与回看 ===');
    const mark = await ev(`(function(){try{return JSON.parse(localStorage.getItem('xz-lib-import'));}catch(e){return null;}})()`);
    ok('导入后写了本次导入标记', !!mark && mark.ids.length === 5 && mark.newIds.length === 4, JSON.stringify(mark));
    ok('列表顶部出现「本次导入 · 5 组」', await ev(`(function(){var b=document.querySelector('#libImpOpen');return !!b && b.textContent.indexOf('本次导入 · 5 组')>=0;})()`));
    ok('旁注写明新建 4 组', await ev(`/新建 4 组/.test(document.querySelector('#libImpBar').textContent)`));
    await click('#libImpOpen');
    await waitFor(`!!document.querySelector('#irList')`, 5000);
    ok('回看面板列出 5 组', await ev(`document.querySelectorAll('#irList .xp-row').length`) === 5);
    ok('「旧组」标并入、其余标新建', await ev(`(function(){
      var rows = Array.from(document.querySelectorAll('#irList .lib-ir-row'));
      var old = rows.filter(function(r){return r.textContent.indexOf('旧组')>=0;})[0];
      var news = rows.filter(function(r){return r.textContent.indexOf('旧组')<0;});
      return old && old.textContent.indexOf('并入')>=0 && news.length===4 &&
        news.every(function(r){return r.textContent.indexOf('新建')>=0;});
    })()`));

    /* 停用 / 恢复 */
    await click('#irAll');
    await click('#irStop');
    ok('选中 5 组一起停用', await ev(`(function(){
      var ids = JSON.parse(localStorage.getItem('xz-lib-import')).ids;
      return ids.every(function(id){var g=XZ.groupById(id);return g && g.off;});
    })()`));
    ok('行上跟着标「已停用」', await ev(`document.querySelectorAll('#irList .lib-ir-row').length===5 &&
      document.querySelector('#irList').textContent.indexOf('已停用')>=0`));
    await click('#irStart');
    ok('再恢复 5 组', await ev(`(function(){
      var ids = JSON.parse(localStorage.getItem('xz-lib-import')).ids;
      return ids.every(function(id){var g=XZ.groupById(id);return g && !g.off;});
    })()`));

    /* 移到公用 */
    await click('#irAll');
    await click('#irMovePublic');
    await waitFor(`!!document.querySelector('.confirm')`, 3000);
    ok('移动前有确认框', await ev(`!!document.querySelector('.confirm')`));
    await click('.confirm [data-r="1"]');
    await sleep(300);
    ok('5 组都改到公用书', await ev(`(function(){
      var ids = JSON.parse(localStorage.getItem('xz-lib-import')).ids;
      return ids.every(function(id){var g=XZ.groupById(id);return g && g.scope==='public';});
    })()`));

    /* 只删新建：旧组留下，4 个新建删掉 */
    await click('#irAll');
    ok('删新建按钮报 4 组', await ev(`(function(){var b=document.querySelector('#irDel');return b && !b.disabled && b.textContent.indexOf('4')>=0;})()`));
    await click('#irDel');
    await waitFor(`!!document.querySelector('.confirm')`, 3000);
    await click('.confirm [data-r="1"]');
    await sleep(400);
    ok('4 个新建组删掉、旧组与停用测试组还在', await ev(`(function(){
      var n = XZ.groups().map(function(g){return g.name;});
      return n.length===2 && n.indexOf('旧组')>=0 && n.indexOf('停用测试')>=0 &&
        n.indexOf('新公用')<0 && n.indexOf('新大众颜')<0 && n.indexOf('新大众拍')<0 && n.indexOf('新专属')<0;
    })()`));
    const mark2 = await ev(`(function(){try{return JSON.parse(localStorage.getItem('xz-lib-import'));}catch(e){return null;}})()`);
    ok('标记收敛为旧组 1 组、新建 0 组', !!mark2 && mark2.ids.length===1 && mark2.newIds.length===0, JSON.stringify(mark2));
    ok('回看面板只剩 1 行且删新建不可用', await ev(`document.querySelectorAll('#irList .xp-row').length===1 && document.querySelector('#irDel').disabled`));
    await click('#irClearMark');
    await sleep(250);
    ok('清掉标记后列表顶部那行没了', await ev(`!document.querySelector('#libImpBar')`));

    console.log('\n=== [4] 组内多选停用 / 只看停用 ===');
    await click('.lib-tab[data-s="public"]');
    await sleep(250);
    const gid = await ev(`window.__gid.off`);
    await click('.lib-brow[data-g="' + gid + '"]');
    await waitFor(`!!document.querySelector('#lgBack')`, 4000);
    ok('进到停用测试组', await ev(`document.querySelector('#lgName').value==='停用测试'`));
    ok('操作条有「只看停用」', await ev(`!!document.querySelector('[data-lg-act="offonly"]')`));
    await click('[data-lg-act="offonly"]');
    await sleep(200);
    ok('只看停用只剩 1 张（乙）', await ev(`document.querySelectorAll('.lib-cards .lib-card[data-i]').length===1 && document.querySelector('.lib-cards .lib-card[data-i]').textContent.indexOf('乙')>=0`));
    await click('[data-lg-act="multi"]');
    await click('[data-lg-act="selall"]');
    ok('多选条出现停用/恢复', await ev(`!!document.querySelector('[data-lg-act="cardoff"]') && !!document.querySelector('[data-lg-act="cardon"]')`));
    await click('[data-lg-act="cardon"]');
    await sleep(250);
    ok('恢复后停用账清空', await ev(`(function(){var g=XZ.groupById(${P(gid)});return Array.isArray(g.offCards)&&g.offCards.length===0;})()`));
    ok('只看停用下恢复完变空态', await ev(`document.querySelector('.lib-cards .empty') && /没有停用/.test(document.querySelector('.lib-cards .empty').textContent)`));
    await click('[data-lg-act="multi"]');   /* 批量态顶部只有已选/完成；先完成再切筛选 */
    await sleep(200);
    await click('[data-lg-act="offonly"]');
    await sleep(250);
    ok('看全部又回三张', await ev(`document.querySelectorAll('.lib-cards .lib-card[data-i]').length===3`));
    await click('[data-lg-act="multi"]');
    await sleep(200);
    await click('[data-lg-act="selall"]');
    await click('[data-lg-act="cardoff"]');
    await sleep(250);
    ok('多选全选后一次停用 3 张', await ev(`(function(){var g=XZ.groupById(${P(gid)});return g.offCards.length===3;})()`));
    await click('[data-lg-act="multi"]');
    await sleep(200);
    await click('[data-lg-act="offonly"]');
    await sleep(200);
    ok('再看停用：三张都在筛选里', await ev(`document.querySelectorAll('.lib-cards .lib-card[data-i]').length===3`));
    await click('[data-lg-act="multi"]');
    await sleep(200);
    await click('[data-lg-act="selall"]');
    await click('[data-lg-act="cardon"]');
    await sleep(250);
    ok('再恢复 3 张', await ev(`(function(){var g=XZ.groupById(${P(gid)});return g.offCards.length===0;})()`));
    await shot('_lib_offonly.png');

    ok('全程无脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n==== _probe_lib_opt124 : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 500);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });

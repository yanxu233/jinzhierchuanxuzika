/* ===========================================================
   _smoke_lib_card_actions.cjs — 字卡库单卡「编辑／删除」钮 · 长按进批量（2026-12-30）
   用户：「字卡库使用非常不方便啊，单个字卡没有编辑和删除的按钮，长按单个字卡无法进入批量管理模式」。
   静态：wrapper + 两枚 data-cact 钮、长按位移阈值放宽到 14px、CSS v558、英译与使用说明。
   运行期（430×900 真触摸＋真点）：
     A 文字组：每张卡都有可见的编辑／删除钮，卡面文字不混字；钮在行内不压字；
       点编辑开「这一句」并保存；点删除先确认、删掉带撤销。
     B 长按：按住时抖 10px 仍进批量并挑上这一张（旧 8px 会取消）；动作钮在批量态收起；
       退出批量恢复；滑 40px 不进批量（反向）。
     C emoji 格＋图片组：格内也有两枚图标钮（不溢格），点编辑／删除照常。
     D 320 窄屏不横溢；零 JS 异常。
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
const PORT_HTTP = 8829;
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-cardacts-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  console.log('\n=== A. 源码 / 样式 / 英译 ===');
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  ok('卡片外面有 .lib-crow 包裹、右侧 .lib-cacts 两枚钮（data-cact=edit/del）',
    /function row\(v, inner\)/.test(src) &&
    /class="lib-cacts"/.test(src) &&
    /data-cact="edit"/.test(src) && /data-cact="del"/.test(src));
  ok('单卡动作有处理函数 onCardAct，点击委托先认 [data-cact]',
    /function onCardAct\(act, idx\)/.test(src) &&
    /closest\('\[data-cact\]'\)[\s\S]{0,80}onCardAct\(cact\.dataset\.cact/.test(src));
  ok('文字类卡用文字钮、emoji／图类卡用图标钮（actsCompact）',
    /var actsCompact = isPic\(cat\) \|\| cat === 'emoji'/.test(src) &&
    /data-cact="edit"[\s\S]{0,180}编辑/.test(src) && /data-cact="del"[\s\S]{0,180}删除/.test(src));
  ok('长按位移阈值放宽到 14px（旧 8px 太紧，抖动就取消）',
    /Math\.abs\(e\.clientX - cardHoldX\) > 14 \|\| Math\.abs\(e\.clientY - cardHoldY\) > 14/.test(src) &&
    !/Math\.abs\(e\.clientX - cardHoldX\) > 8/.test(src));
  ok('批量态不画动作钮；排序态改画 ▲▼ 上移下移（actsOff + data-lg-move）', /var actsOff = lg\.select/.test(src) && /if \(lg\.sort\) \{/.test(src) && /data-lg-move="up"/.test(src));
  ok('使用说明写明每张卡右边的「编辑」「删除」与长按进批量',
    /每张卡右边有「编辑」「删除」钮/.test(src) && /长按卡片（桌面右键）直接进批量多选/.test(src));
  ok('CSS v558：行内 flex 铺开、文字钮 ≥11px、格内图标钮 20px、只用灰白 token',
    /v558 · 字卡库单卡「编辑／删除」钮/.test(css) &&
    /\.lib-cards \.lib-cact\{[\s\S]{0,400}font-size:11px/.test(css) &&
    /\.lib-cards\[data-cat="emoji"\] \.lib-cact[\s\S]{0,120}min-height:20px;width:20px/.test(css) &&
    /\.lib-cards \.lib-cacts\{[\s\S]{0,200}flex:0 0 auto/.test(css) &&
    !/v558[\s\S]*?--ice/.test(css.slice(css.indexOf('v558'), css.indexOf('v558') + 3500)));
  ok('英译补「编辑」并同步使用说明长串', /'编辑': 'Edit'/.test(en) && /each card in a group has Edit and Delete buttons/.test(en));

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
    const tap = async (sel, label) => {
      const c = await center(sel);
      if (!c) throw new Error('找不到/不可见：' + sel + (label ? '（' + label + '）' : ''));
      await tapXY(c.x, c.y);
      return c;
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
    await sleep(1200);
    for (let i = 0; i < 24; i++) {
      const has = await ev(`!!document.querySelector('.hello')`);
      if (!has) { await sleep(500); if (!await ev(`!!document.querySelector('.hello')`)) break; }
      await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return;}var o=document.querySelector('.hello-ok');if(o)o.click();})()`);
      await sleep(300);
    }
    ok('开屏退场、公告关净', await ev(`!document.querySelector('.hello')`));
    for (let k = 0; k < 8; k++) {
      const had = await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('button'));var b=bs.filter(function(x){var t=(x.textContent||'').trim();return t==='先不用'||t==='别再问我';})[0];if(b){b.click();return true;}return false;})()`);
      await sleep(180);
      if (!had) break;
    }

    /* 灌数据：文字组、emoji 组、图片组（data: 直链，不需要 IDB） */
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      function put(g){ gs = gs.filter(function(x){return x.id!==g.id;}); gs.push(g); }
      put({id:'g_sm_act', name:'单卡动作组', category:'主字卡', scope:'public', contactId:'', cards:['第一句测试文字','第二句测试文字','第三句测试文字','第四句测试文字']});
      put({id:'g_sm_emo', name:'单卡动作emoji', category:'emoji', scope:'public', contactId:'', cards:['😀','😎','🥰']});
      put({id:'g_sm_pic', name:'单卡动作图', category:'图片', scope:'public', contactId:'',
        cards:['data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7']});
      XZ.flush && XZ.flush();
      XZ.data.groups = gs;
      XZ.go('cards');
    })()`);
    await sleep(650);
    ok('进了字卡库列表页', await ev(`!!document.querySelector('#libCats')`));

    const openGroupByName = async (name) => {
      await ev(`(function(){
        var rows=[].slice.call(document.querySelectorAll('.lib-row'));
        var r=rows.filter(function(x){return (x.textContent||'').indexOf(${JSON.stringify(name)})>=0;})[0];
        if(r) r.click();
        return !!r;
      })()`);
      await sleep(550);
    };
    await openGroupByName('单卡动作组');
    ok('进了文字组（4 张）', await ev(`!!document.querySelector('.lib-cards') && document.querySelectorAll('.lib-cards .lib-card').length===4`));

    console.log('\n=== B. 文字组：可见的编辑／删除钮 ===');
    const meta = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.lib-cards .lib-crow'));
      var r0=rows[0];
      var card=r0.querySelector('.lib-card');
      var acts=r0.querySelectorAll('.lib-cact');
      var allActs=document.querySelectorAll('.lib-cards .lib-cact').length;
      var r=card.getBoundingClientRect(), a0=acts[0]?acts[0].getBoundingClientRect():null;
      var tx=r0.querySelector('.tx');
      var tr=tx?tx.getBoundingClientRect():null;
      return {
        rows:rows.length,
        acts:acts.length,
        allActs:allActs,
        labels:[].map.call(acts,function(b){return b.textContent.trim();}),
        aria:[].map.call(acts,function(b){return b.getAttribute('aria-label');}),
        cardTxt:card.textContent.trim(),
        rowTxt:r0.textContent.trim(),
        actW:a0?a0.width:0, actH:a0?a0.height:0,
        actInRow:a0? (a0.left>=r0.getBoundingClientRect().left-0.5 && a0.right<=r0.getBoundingClientRect().right+0.5):false,
        overlap: (a0 && tr)? Math.max(0, Math.round(tr.right - a0.left)) : -1,
        cardH: Math.round(r.height)
      };
    })()`);
    ok('每张卡各 2 枚动作钮（编辑／删除）', meta.rows === 4 && meta.acts === 2 && meta.allActs === 8 && meta.labels[0] === '编辑' && meta.labels[1] === '删除', JSON.stringify(meta.labels));
    ok('动作钮读屏名也是编辑／删除', meta.aria[0] === '编辑' && meta.aria[1] === '删除');
    ok('卡面文字不混进按钮字', meta.cardTxt === '第一句测试文字', meta.cardTxt);
    ok('动作钮落在卡片行内、不压正文（tx 右边 ≤ 按钮左边）', meta.actInRow && meta.overlap <= 0, 'overlap=' + meta.overlap);
    ok('动作钮看得见、可点（高 ≥ 28）', meta.actW > 0 && meta.actH >= 28, meta.actW + '×' + meta.actH);

    /* 点第 2 张的「编辑」→ sheet 带出这一句 → 改完存下 */
    await sleep(250);
    await tap('.lib-cards [data-cact="edit"][data-i="1"]', '第2张·编辑');
    ok('点编辑开「这一句」层并带出原句', await ev(`(function(){
      var t=document.querySelector('#edText');
      return !!t && t.value==='第二句测试文字';
    })()`));
    await ev(`(function(){var t=document.querySelector('#edText'); t.value='第二句改好了'; return true;})()`);
    await tap('#edOk', '存下');
    await sleep(350);
    ok('改字落账（第 2 张变「第二句改好了」）', await ev(`(function(){
      var g=XZ.groupById('g_sm_act');
      return g.cards[1]==='第二句改好了' && document.querySelectorAll('.lib-cards .lib-card')[1].textContent.trim()==='第二句改好了';
    })()`));

    /* 点第 3 张的「删除」→ 确认 → 删掉 → toast 撤销 → 回来 */
    await tap('.lib-cards [data-cact="del"][data-i="2"]', '第3张·删除');
    ok('点删除先弹确认（删掉这一句）', await ev(`(function(){
      var c=document.querySelector('.confirm');
      return !!c && c.textContent.indexOf('删掉这一句')>=0;
    })()`));
    await tap('.confirm [data-r="1"]', '确认删掉');
    await sleep(350);
    ok('删掉后组里剩 3 张、第 3 句没了', await ev(`(function(){
      var g=XZ.groupById('g_sm_act');
      return g.cards.length===3 && g.cards.indexOf('第三句测试文字')<0 && document.querySelectorAll('.lib-cards .lib-card').length===3;
    })()`));
    ok('删卡 toast 带「撤销」', await ev(`(function(){
      var t=document.querySelector('.toast.has-act');
      return !!t && !!t.querySelector('.toast-act') && t.querySelector('.toast-act').textContent==='撤销';
    })()`));
    await tap('.toast.has-act .toast-act', '撤销');
    await sleep(350);
    ok('撤销把第 3 句放回原位', await ev(`(function(){
      var g=XZ.groupById('g_sm_act');
      return g.cards.length===4 && g.cards[2]==='第三句测试文字';
    })()`));

    console.log('\n=== C. 长按进批量（带 10px 抖动仍进） ===');
    const boxOf = async (expr) => {
      await ev(`(function(){var el=${expr}; if(el && el.scrollIntoView) el.scrollIntoView({block:'center'}); return 1;})()`);
      await sleep(150);
      return ev(`(function(){var el=${expr}; if(!el) return null; var r=el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2};})()`);
    };
    const touchHold = async (expr, ms, dx, dy) => {
      const b = await boxOf(expr);
      if (!b) return false;
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
      if (dx || dy) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + (dx || 0), y: b.y + (dy || 0) }] });
      await sleep(ms);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      return true;
    };
    await touchHold(`document.querySelectorAll('.lib-cards .lib-card')[0]`, 620, 10, 0);
    await sleep(300);
    const batch = await ev(`(function(){
      return {
        sel: document.querySelectorAll('.lib-cards .lib-card.sel').length,
        selTxt: (document.querySelector('.lib-cards .lib-card.sel .tx')||{}).textContent||'',
        hasDel: !!document.querySelector('[data-lg-act="del"]'),
        multiOn: !!document.querySelector('[data-lg-act="multi"].on'),
        acts: document.querySelectorAll('.lib-cards .lib-cact').length,
        sheet: !!document.querySelector('.sheet')
      };
    })()`);
    ok('长按卡 0（按住时抖 10px）进批量并挑上这一张', batch.sel === 1 && batch.selTxt === '第一句测试文字' && batch.hasDel && batch.multiOn, JSON.stringify(batch));
    ok('批量态动作钮收起、不误开编辑层', batch.acts === 0 && !batch.sheet);
    ok('批量操作条带 全选／停用／恢复／删除／移出／复制', await ev(`(function(){
      var t=(document.querySelector('.lib-lgacts')||{}).textContent||'';
      return ['全选','停用','恢复','删除','移出','复制'].every(function(k){return t.indexOf(k)>=0;});
    })()`));
    await tap('[data-lg-act="multi"]', '完成（退出多选）');
    await sleep(250);
    ok('退出批量恢复动作钮（8 枚）', await ev(`document.querySelectorAll('.lib-cards .lib-cact').length===8 && !document.querySelector('.lib-card.sel')`));
    /* 反向：按住滑 40px 不进批量 */
    await touchHold(`document.querySelectorAll('.lib-cards .lib-card')[0]`, 620, 40, 0);
    await sleep(280);
    ok('按住滑 40px 不进批量（反向）', await ev(`document.querySelectorAll('.lib-cards .lib-card.sel').length===0 && !document.querySelector('[data-lg-act="del"]')`));

    console.log('\n=== D. emoji 格＋图片组也有编辑／删除钮 ===');
    await tap('#lgBack', '回列表');
    await sleep(350);
    await tap('#libCats [data-c="emoji"]', '切 emoji 分类');
    await sleep(450);
    await openGroupByName('单卡动作emoji');
    ok('进了 emoji 组（3 格）', await ev(`document.querySelectorAll('.lib-cards[data-cat="emoji"] .lib-card').length===3`));
    const gr = await ev(`(function(){
      var row=document.querySelector('.lib-cards[data-cat="emoji"] .lib-crow');
      var acts=row?row.querySelectorAll('.lib-cact'):[];
      var a0=acts[0]?acts[0].getBoundingClientRect():null;
      var r=row?row.getBoundingClientRect():null;
      return {n:acts.length, svg:[].filter.call(acts,function(b){return !!b.querySelector('svg');}).length,
        inCell:!!(a0&&r&&a0.left>=r.left-0.5&&a0.right<=r.right+0.5&&a0.top>=r.top-0.5&&a0.bottom<=r.bottom+0.5),
        w:a0?a0.width:0, h:a0?a0.height:0};
    })()`);
    const grAll = await ev(`document.querySelectorAll('.lib-cards[data-cat="emoji"] .lib-cact').length`);
    ok('emoji 每格 2 枚图标钮且在格内（20×20）', grAll === 6 && gr.n === 2 && gr.svg === 2 && gr.inCell && gr.w <= 20.5 && Math.abs(gr.h - 20) <= 0.5, JSON.stringify(gr));
    await sleep(200);
    await tap('.lib-cards[data-cat="emoji"] [data-cact="edit"][data-i="1"]', 'emoji·编辑');
    ok('emoji 点编辑开「这一句」并带出 😎', await ev(`(function(){var t=document.querySelector('#edText');return !!t&&t.value==='😎';})()`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    await tap('.lib-cards[data-cat="emoji"] [data-cact="del"][data-i="1"]', 'emoji·删除');
    ok('emoji 点删除确认标题是「删掉这一张」', await ev(`(function(){var c=document.querySelector('.confirm');return !!c&&c.textContent.indexOf('删掉这一张')>=0;})()`));
    await tap('.confirm [data-r="1"]', '确认删掉 emoji');
    await sleep(300);
    ok('emoji 删掉后剩 2 张', await ev(`XZ.groupById('g_sm_emo').cards.length===2`));

    await tap('#lgBack', '回列表');
    await sleep(350);
    await tap('#libCats [data-c="图片"]', '切图片分类');
    await sleep(450);
    await openGroupByName('单卡动作图');
    ok('进了图片组（1 格）', await ev(`document.querySelectorAll('.lib-cards[data-cat="图片"] .lib-card, .lib-cards[data-cat="图片"] .lib-img').length===1`));
    ok('图片格也有 2 枚图标钮', await ev(`document.querySelectorAll('.lib-cards[data-cat="图片"] .lib-crow .lib-cact').length===2 && document.querySelectorAll('.lib-cards[data-cat="图片"] .lib-cact svg').length===2`));
    await tap('.lib-cards[data-cat="图片"] .lib-crow [data-cact="edit"]', '图片·编辑');
    ok('图片点编辑开「这一张图」层', await ev(`(function(){
      var sh=document.querySelector('.sheet'); return !!sh && sh.textContent.indexOf('这一张图')>=0 && !!document.querySelector('#mvDel');
    })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(250);
    await tap('.lib-cards[data-cat="图片"] .lib-crow [data-cact="del"]', '图片·删除');
    ok('图片点删除确认标题是「删掉这一张」', await ev(`(function(){var c=document.querySelector('.confirm');return !!c&&c.textContent.indexOf('删掉这一张')>=0;})()`));
    await tap('.confirm [data-r="0"]', '取消删图');
    await sleep(200);
    ok('取消后图片还在', await ev(`XZ.groupById('g_sm_pic').cards.length===1`));

    console.log('\n=== E. 320 窄屏不横溢 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    if (await ev(`!!document.querySelector('#lgBack')`)) { await tap('#lgBack', '回列表'); await sleep(300); }
    await tap('#libCats [data-c="主字卡"]', '切回主字卡');
    await sleep(450);
    await openGroupByName('单卡动作组');
    const narrow = await ev(`(function(){
      var box=document.querySelector('.lib-cards');
      var cs=box?box.getBoundingClientRect():null;
      var rows=[].slice.call(document.querySelectorAll('.lib-cards .lib-crow'));
      var over=false;
      rows.forEach(function(r){ var b=r.getBoundingClientRect(); if(cs && (b.right>cs.right+0.5 || b.left<cs.left-0.5)) over=true; });
      return {sw:document.documentElement.scrollWidth, vw:window.innerWidth,
        boxW:cs?Math.round(cs.width):0, over:over,
        acts:document.querySelectorAll('.lib-cards .lib-cact').length,
        txtW:rows.length?Math.round(rows[0].querySelector('.tx').getBoundingClientRect().width):0};
    })()`);
    ok('320 宽无页面横溢、动作钮仍在行内', narrow.sw <= narrow.vw + 1 && !narrow.over && narrow.acts === 8 && narrow.txtW > 80, JSON.stringify(narrow));

    const realErr = errors.filter(e => e.indexOf('favicon') < 0 && e.indexOf('audio') < 0);
    ok('全程无 JS 异常', realErr.length === 0, realErr.slice(0, 4).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();

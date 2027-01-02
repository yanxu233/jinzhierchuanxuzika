/* ===========================================================
   _smoke_lib_ui_layout.cjs — 日程/状态字卡库改版（2026-12-04）
   量的是「用起来顺不顺手」而不是数据账：
     · 用途页签 / 当前日程预览置顶 / 归属只在「我的添加」出现
     · 分类 chips 的触控高度与不省略
     · 添加改成 40px 单行：回车落、多行粘贴一次添完、添完焦点留在框里
     · 320 宽不横滚、分类字不省略
   带反向对照：把归属行放出来 / 把添加区改成 flex，断言必须失败。
   自起 8862，跑完即关。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8862;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-libui-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server',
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
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(220);
    };
    const nav = async () => {
      const t = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + t + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(t)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 日程/状态字卡库 · 版式与添加 ===');

    /* -- 0. 源码：新类名在位、没有和老 .lib-add 撞名 -- */
    const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    ok('源码：两册都用 dlc-tabs / dlc-add / 预览容器',
      appSrc.indexOf('class="dlc-tabs"') >= 0 && appSrc.indexOf('class="dlc-add"') >= 0 &&
      appSrc.indexOf('id="dlNow"') >= 0 && appSrc.indexOf('id="stgNow"') >= 0);
    ok('源码：新添加区不再叫 lib-add（字卡库那套是 flex，会串味）',
      appSrc.indexOf('class="lib-add"') < 0);
    ok('CSS：v324 段在位，且 textarea.dlc-addin 压过全局 56px',
      cssSrc.indexOf('.dlc-tabs{') >= 0 && cssSrc.indexOf('.dlc-add{') >= 0 &&
      cssSrc.indexOf('textarea.dlc-addin{') >= 0);

    /* -- 1. 开面板：整页壳、用途页签 -- */
    await nav();
    await ev(`(function(){ document.getElementById('boot') && document.getElementById('boot').remove();
      var h=document.querySelector('.hello'); h && h.remove(); return true; })()`);
    await ev(`XZ.openDlLib()`);
    await sleep(420);
    ok('整页壳＋标题「字卡库」',
      await ev(`!!document.querySelector('.ov .sheet-full') &&
        (document.querySelector('.ov .sheet-hd b') || {}).textContent === '字卡库'`));
    ok('用途是标题下的四枚页签（dlc-tabs：聊天字卡/日程/状态/小玩意），日程默认选中',
      await ev(`(function(){
        var t=document.querySelector('#libUse');
        return !!t && t.classList.contains('dlc-tabs') &&
          t.querySelectorAll('[data-u]').length === 4 &&
          t.querySelector('[data-u="dl"]').classList.contains('on') &&
          !t.querySelector('[data-u="st"]').classList.contains('on') &&
          !t.querySelector('[data-u="chat"]').classList.contains('on') &&
          !t.querySelector('[data-u="toy"]').classList.contains('on');
      })()`));

    /* -- 2. 当前日程预览置顶，读的是同一本账（2027-01-02：1~3 类都行） -- */
    const now = await ev(`(function(){
      var el=document.querySelector('#dlNow'), cur=XZ.dlOf('c0');
      var lines=Array.from(el.querySelectorAll('.dlc-now-line')).map(function(e){return e.textContent;});
      var want=cur.whole ? [cur.whole] : [cur.place,cur.action,cur.msg].filter(function(s){return !!s;});
      return { has:!!el, n:lines.length, lines:lines, want:want,
        roll:!!el.querySelector('#dlbRoll'),
        foot:(el.querySelector('.dlc-now-foot')||{}).textContent||'',
        label:(el.querySelector('.dlc-now-hd span')||{}).textContent||'' };
    })()`);
    ok('预览置顶：日程预览与 XZ.dlOf 同源（1~3 类），「换一条」就在卡上',
      now.has && now.n >= 1 && now.n <= 3 && now.roll &&
      JSON.stringify(now.lines) === JSON.stringify(now.want) &&
      now.label.indexOf('现在') >= 0 && now.foot.indexOf('这次抽了') >= 0, JSON.stringify(now.lines));
    ok('顶部长说明收成一句（旧的「各抽一条，拼成一条日程」不再铺在首屏）',
      await ev(`(function(){ var t=document.querySelector('.dlc-lead').textContent;
        return t.indexOf('不会进聊天回话池') >= 0 && t.indexOf('各抽一条') < 0; })()`));

    /* -- 3. 来源 / 归属 / 分类：系统预设时归属收起 -- */
    ok('系统预设：归属行收起（不再无条件占一行）',
      await ev(`document.querySelector('#dlBooksRow').hidden === true`));
    ok('【反向对照】把归属行放出来，收起断言必须失败',
      await ev(`(function(){ var r=document.querySelector('#dlBooksRow');
        r.hidden=false; var shown=r.hidden===false; r.hidden=true; return shown; })()`));
    const kinds = await ev(`(function(){
      var ks=Array.from(document.querySelectorAll('#dlKinds .dlc-kind'));
      return { n:ks.length, cls:ks.every(function(e){return e.classList.contains('dlc-kind');}),
        h:ks.map(function(e){return +e.getBoundingClientRect().height.toFixed(1);}),
        over:ks.map(function(e){return e.scrollWidth-e.clientWidth;}) };
    })()`);
    ok('分类是内容导航 chips：四枚（含图片）、34px 高、字不省略',
      kinds.n === 4 && kinds.cls && kinds.h.every(function(h){ return h >= 32; }) &&
      kinds.over.every(function(o){ return o <= 1; }), JSON.stringify(kinds));

    /* -- 4. 我的添加：添加区不再是 flex 串味；输入 40px -- */
    await click('#dlSrc [data-s="mine"]');
    const addBox = await ev(`(function(){
      var a=document.querySelector('.dlc-add'), inp=document.querySelector('#dlNew'),
          btn=document.querySelector('#dlbAdd');
      return { display:getComputedStyle(a).display,
        ih:+inp.getBoundingClientRect().height.toFixed(1),
        bh:+btn.getBoundingClientRect().height.toFixed(1),
        bookHidden:document.querySelector('#dlBooksRow').hidden };
    })()`);
    ok('我的添加：归属行回来，添加区是普通块（不是老 .lib-add 的 flex）',
      addBox.bookHidden === false && addBox.display === 'block');
    ok('单行输入与「添上」都是 40px（全局 textarea 的 56px 被压住）',
      addBox.ih === 40 && addBox.bh === 40, JSON.stringify(addBox));
    ok('【反向对照】把添加区改成 flex，普通块断言必须失败',
      await ev(`(function(){ var a=document.querySelector('.dlc-add');
        a.style.display='flex'; var bad=getComputedStyle(a).display==='flex';
        a.style.display=''; return bad; })()`));

    /* -- 5. 回车落一条、焦点留在框里 -- */
    await ev(`(function(){
      var t=document.querySelector('#dlNew');
      t.value='量具·回车一句';
      t.dispatchEvent(new Event('input',{bubbles:true}));
      t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      return true;
    })()`);
    await sleep(300);
    const enterAdd = await ev(`(function(){
      return { got:XZ.dlCards('own','place','c0').indexOf('量具·回车一句') >= 0,
        focus:document.activeElement && document.activeElement.id,
        draft:(document.querySelector('#dlNew')||{}).value };
    })()`);
    ok('回车即添：账里有这句、框清空、焦点还在 #dlNew',
      enterAdd.got && enterAdd.focus === 'dlNew' && enterAdd.draft === '', JSON.stringify(enterAdd));

    /* -- 6. 多行粘贴一次添完 -- */
    await ev(`(function(){
      var t=document.querySelector('#dlNew');
      t.value='量具·第一行' + String.fromCharCode(10) + '量具·第二行';
      t.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#dlbAdd').click();
      return true;
    })()`);
    await sleep(300);
    ok('多行粘贴一次添完（两行都在账里）',
      await ev(`(function(){ var a=XZ.dlCards('own','place','c0');
        return a.indexOf('量具·第一行') >= 0 && a.indexOf('量具·第二行') >= 0; })()`));

    /* -- 7. 换一条：历史加一条，预览跟着换（抽到哪几类显示哪几类） -- */
    const rolled = await ev(`(function(){
      var n0=XZ.dlLogOf('c0').length;
      document.querySelector('#dlbRoll').click();
      var cur=XZ.dlOf('c0');
      var txt=document.querySelector('#dlNow').textContent;
      var want=cur.whole ? [cur.whole] : [cur.place,cur.action,cur.msg].filter(function(s){return !!s;});
      return { grew:XZ.dlLogOf('c0').length === n0+1,
        shown: want.length > 0 && want.every(function(s){ return txt.indexOf(s) >= 0; }) };
    })()`);
    ok('「换一条」落历史，预览当场换成新的 1~3 类',
      rolled.grew && rolled.shown, JSON.stringify(rolled));

    /* -- 8. 状态册：同一副骨架，预览/归属/回车落字 -- */
    /* 2026-12-15：TA 自动换状态会在 boot 替空白联系人抽一句种子，这里要量的是
       空态预览（还没抽此刻），先清掉这一位的状态并按住 statusTick。 */
    await ev(`(function(){ XZ.contact('c0').status=''; XZ.statusTick=function(){ return false; }; return true; })()`);
    await ev(`XZ.openMiscLib('status')`);
    await sleep(420);
    const st = await ev(`(function(){
      var now=document.querySelector('#stgNow');
      return { title:(document.querySelector('.ov .sheet-hd b') || {}).textContent === '字卡库',
        now:!!now, empty:!!now.querySelector('.dlc-now-empty'),
        roll:!!now.querySelector('#pfLibRoll'),
        booksHidden:document.querySelector('#stgBooksRow').hidden,
        kindsGone:!document.querySelector('#dlKinds') };
    })()`);
    ok('状态册：预览置顶、换一个在卡上、归属收起、没有日程的分类行',
      st.title && st.now && st.empty && st.roll && st.booksHidden && st.kindsGone, JSON.stringify(st));
    await click('#stgSrc [data-s="mine"]');
    await ev(`(function(){
      var t=document.querySelector('#pfLibNew');
      t.value='量具·状态一句';
      t.dispatchEvent(new Event('input',{bubbles:true}));
      t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      return true;
    })()`);
    await sleep(300);
    const stAdd = await ev(`(function(){
      var hit=false; XZ.miscGroups('status').forEach(function(g){ if(g.cards.indexOf('量具·状态一句')>=0) hit=true; });
      return { hit:hit, focus:document.activeElement && document.activeElement.id,
        h:+document.querySelector('#pfLibNew').getBoundingClientRect().height.toFixed(1) };
    })()`);
    ok('状态册回车落字、焦点留在框里、输入 40px',
      stAdd.hit && stAdd.focus === 'pfLibNew' && stAdd.h === 40, JSON.stringify(stAdd));
    await ev(`document.querySelector('#pfLibRoll').click()`);
    await sleep(260);
    const stNow = await ev(`(function(){
      var s=XZ.statusOf(XZ.contactId()), el=document.querySelector('#stgNow');
      return { s:s, text:el.textContent, ok:!!s && el.textContent.indexOf(s) >= 0 };
    })()`);
    ok('「换一个」抽到的此刻立刻写进预览',
      stNow.ok, JSON.stringify(stNow.s));

    /* -- 9. 320 宽：不横滚、分类字不省略 -- */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(260);
    await ev(`XZ.openDlLib()`);
    await sleep(420);
    const narrow = await ev(`(function(){
      var ks=Array.from(document.querySelectorAll('#dlKinds .dlc-kind'));
      var bd=document.querySelector('.sheet-bd');
      return { xOver:document.documentElement.scrollWidth-document.documentElement.clientWidth,
        bdOver:bd.scrollWidth-bd.clientWidth,
        over:ks.map(function(e){return e.scrollWidth-e.clientWidth;}),
        addW:+document.querySelector('.dlc-addrow').getBoundingClientRect().width.toFixed(1),
        paneW:+document.querySelector('#dlPane').getBoundingClientRect().width.toFixed(1) };
    })()`);
    ok('320 宽：页面与面板都不横滚，分类字不省略，添加行在卡内',
      narrow.xOver === 0 && narrow.bdOver <= 0 &&
      narrow.over.every(function(o){ return o <= 1; }) &&
      narrow.addW <= narrow.paneW, JSON.stringify(narrow));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

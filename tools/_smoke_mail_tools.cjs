/* ===========================================================
   _smoke_mail_tools.cjs — 信箱补全 + 按人导出聊天（2026-11-18）
   覆盖：
     ① 导出面板列联系人、TXT/JSON 两份、内容只含那一位、各种 kind 标注；
     ② 写信夹图（本机/字卡库入口存在、夹图随信落库、读信显示）；
     ③ 草稿（输入即存、切分册不串、封寄后清空）；
     ④ 整理（搜索/分组/全部标已读/批量删/清空）；
     ⑤ 收发分栏（全部/来信/寄出/收藏 + 新·已回标签）；
     ⑥ 收藏（读信弹层一枚、列表星标）；
     ⑦ 信箱单独导出/导入（按 id 合并、不覆盖、纯图信也收）。
   跑法：node tools/_smoke_mail_tools.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8781;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mail-tools-' + Date.now());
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
    '--no-proxy-server',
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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    /* 冷启动一律落回聊天页（boot 抹 hash）——先落首页，再站内切 hash（量具同款口径） */
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view.cx')`);
        if (up) break;
        await sleep(150);
      }
      const go = hash && hash !== '#/home';
      if (go) { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(400); }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view') && (${go ? 'location.hash === ' + JSON.stringify(hash) : 'true'})`);
        if (ready) { await sleep(360); return; }
        await sleep(150);
      }
      throw new Error('页面没就绪：' + hash);
    };

    /* ---------- 注入两位联系人 + 各一批消息/信 ---------- */
    await nav('#/home');
    await ev(`(function(){
      XZ.data.contacts=[{id:'c0',name:'阿甲',sign:'',avatar:''},{id:'c1',name:'阿乙',sign:'',avatar:''}];
      XZ.data.activeChat='c0';
      XZ.data.chats={
        c0:{id:'c0',msgs:[
          {id:'m1',from:'me',text:'甲的第一句',t:Date.now()-9000000},
          {id:'m2',from:'ta',text:'甲回的',t:Date.now()-8000000},
          {id:'m3',from:'me',text:'',t:Date.now()-7000000,kind:'image'},
          {id:'m4',from:'system',text:'有一封信',t:Date.now()-6000000,letter:'L1'}
        ]},
        c1:{id:'c1',msgs:[{id:'m5',from:'ta',text:'乙专属的话不该出现在甲的导出里',t:Date.now()-5000000}]}
      };
      var now=Date.now();
      XZ.data.letters=[
        {id:'L1',from:'ta',kind:'proactive',cid:'c0',text:'甲写来的一封信',t:now-5000000,read:false},
        {id:'L2',from:'ta',kind:'proactive',cid:'c0',text:'第二封甲的信',t:now-4000000,read:true},
        {id:'L3',from:'me',kind:'sent',cid:'c0',text:'我寄给甲',t:now-3000000,read:true,replyTo:'L1'},
        {id:'L4',from:'ta',kind:'proactive',cid:'c1',text:'乙的信',t:now-2000000,read:false}
      ];
      XZ.flush(); XZ.touch(); return true;
    })()`);
    await sleep(300);

    /* ========== ① 按人导出聊天 ========== */
    await ev(`(function(){var b=document.querySelector('[data-act=menu]');return !!b})()`);
    await ev(`XZ.openExportData()`);
    await sleep(300);
    const exUi = await ev(`(function(){
      var rows=document.querySelectorAll('.ex-chat-row');
      return { rows:rows.length,
        txt:document.querySelectorAll('[data-chat-txt]').length,
        json:document.querySelectorAll('[data-chat-json]').length,
        names:[].map.call(rows,function(r){return (r.querySelector('.ex-chat-name')||{}).textContent||''}) };
    })()`);
    ok('导出面板列出两位联系人', exUi.rows === 2, 'rows=' + exUi.rows);
    ok('每人都有 TXT 与 JSON 两枚按钮', exUi.txt === 2 && exUi.json === 2);
    ok('导出行带联系人名字', exUi.names.some(n => /阿甲/.test(n)) && exUi.names.some(n => /阿乙/.test(n)));

    const exp = await ev(`(function(){
      var txt=XZ.chatExportText('c0'), json=JSON.parse(XZ.chatExportJSON('c0'));
      return { txt:txt, json:json, other:/乙专属/.test(txt)||/乙专属/.test(JSON.stringify(json)) };
    })()`);
    ok('TXT 含这位的话', /甲的第一句/.test(exp.txt));
    ok('TXT 标注图片消息', /\[图片\]/.test(exp.txt));
    ok('TXT 标注信箱指针', /一封信/.test(exp.txt));
    ok('TXT 不串进别人的对话', !exp.other);
    ok('JSON 结构带 app/cid/条数', exp.json.app === 'xuzika-chat' && exp.json.cid === 'c0' && exp.json.count === 4, 'count=' + exp.json.count);
    ok('JSON 消息字段原样保留', exp.json.msgs.some(m => m.kind === 'image') && exp.json.msgs[0].text === '甲的第一句');
    /* 点一枚按钮真触发下载（拦 XZ.download 看参数） */
    await ev(`(function(){window.__dl=null;var o=XZ.download;XZ.download=function(n,t,m){window.__dl={n:n,t:t,m:m};return true};document.querySelector('[data-chat-txt=c0]').click();XZ.download=o;return true})()`);
    const dl = await ev(`window.__dl`);
    ok('点 TXT 按钮真落一份文件', !!dl && /\.txt$/.test(dl.n) && /阿甲/.test(dl.n) && /甲的第一句/.test(dl.t));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* ========== ② 写信夹图（入口 + 草稿带图随信落库） ========== */
    await nav('#/letter');
    await sleep(300);
    const tools = await ev(`(function(){
      return { local:!!document.querySelector('#ltLocal'), lib:!!document.querySelector('#ltLib'),
        attach:!!document.querySelector('#ltAttach'), dirs:document.querySelectorAll('#ltDir .fchip').length,
        q:!!document.querySelector('#ltQ'), grp:!!document.querySelector('#ltGroup'),
        readAll:!!document.querySelector('#ltReadAll'), batch:!!document.querySelector('#ltBatch'),
        exp:!!document.querySelector('#ltExport'), imp:!!document.querySelector('#ltImport'),
        clear:!!document.querySelector('#ltClear') };
    })()`);
    ok('稿纸有「传一张图」入口', tools.local);
    ok('稿纸有「从字卡库挑」入口', tools.lib);
    ok('夹图预览区存在', tools.attach);
    ok('收发分栏四栏齐全', tools.dirs === 4, 'dirs=' + tools.dirs);
    ok('整理工具（搜索/分组/已读/批量/导出/导入/清空）齐全',
      tools.q && tools.grp && tools.readAll && tools.batch && tools.exp && tools.imp && tools.clear);

    /* 直接注入一份「带夹图」的草稿再进页，验草稿恢复 + 发出去图随信落库 */
    await ev(`(function(){
      localStorage.setItem('xuzika-mail-draft:c0', JSON.stringify({text:'一封带图的信',imgs:['idb:img_probe'],t:Date.now()}));
      return true;
    })()`);
    await nav('#/letter');
    await sleep(300);
    const draftBack = await ev(`(function(){
      var ta=document.querySelector('#letterTxt');
      return { text:ta?ta.value:'', imgs:document.querySelectorAll('#ltAttach .at-item').length };
    })()`);
    ok('草稿正文恢复', draftBack.text === '一封带图的信', 'text=' + JSON.stringify(draftBack.text));
    ok('草稿夹图恢复成缩略图', draftBack.imgs === 1, 'imgs=' + draftBack.imgs);
    await ev(`document.querySelector('#ltSend').click()`);
    await sleep(300);
    const sent = await ev(`(function(){
      var l=XZ.letters().filter(function(x){return x.text==='一封带图的信'})[0];
      var d=localStorage.getItem('xuzika-mail-draft:c0');
      return { img:l?l.img:'', draft:d };
    })()`);
    ok('夹图随信落库（idb 钥匙）', sent.img === 'idb:img_probe', 'img=' + JSON.stringify(sent.img));
    ok('封寄后草稿清空', !sent.draft);

    /* 读信那层能显示夹图 */
    await ev(`(function(){
      var l=XZ.letters().filter(function(x){return x.text==='一封带图的信'})[0];
      XZ.openLetterSheet(l,{onFav:function(){}}); return true;
    })()`);
    await sleep(300);
    const readImg = await ev(`document.querySelectorAll('.letter-full .lf-imgs img').length`);
    ok('读信页把夹图显示出来', readImg === 1, 'imgs=' + readImg);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* ========== ③ 草稿按收信人不串 ========== */
    await ev(`(function(){
      var ta=document.querySelector('#letterTxt');
      ta.value='写给甲的草稿'; ta.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(120);
    const d0 = await ev(`localStorage.getItem('xuzika-mail-draft:c0')`);
    ok('输入即存草稿', !!d0 && /写给甲的草稿/.test(d0));
    /* 切到「阿乙」分册：稿纸换人，草稿读的是乙的（空的） */
    await ev(`(function(){var b=document.querySelector('[data-scope=c1]');if(b)b.click();return true})()`);
    await sleep(250);
    const toAndText = await ev(`(function(){return {to:document.querySelector('#ltTo').textContent,text:document.querySelector('#letterTxt').value}})()`);
    ok('切分册后稿纸写给另一个人', /阿乙/.test(toAndText.to), 'to=' + JSON.stringify(toAndText.to));
    ok('草稿不串给别人', toAndText.text === '', 'text=' + JSON.stringify(toAndText.text));
    await ev(`(function(){var b=document.querySelector('[data-scope=c0]');if(b)b.click();return true})()`);
    await sleep(250);
    const backText = await ev(`document.querySelector('#letterTxt').value`);
    ok('切回来草稿还在', backText === '写给甲的草稿');

    /* ========== ④ 整理：搜索 / 分组 / 全部标已读 / 批量删 / 清空 ========== */
    await ev(`(function(){var q=document.querySelector('#ltQ');q.value='第二封';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(200);
    const searched = await ev(`document.querySelectorAll('#ltList .mail-row').length`);
    ok('搜索过滤信箱', searched === 1, 'rows=' + searched);
    await ev(`(function(){var q=document.querySelector('#ltQ');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(200);
    await ev(`(function(){var s=document.querySelector('#ltGroup');s.value='month';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await sleep(200);
    const grps = await ev(`document.querySelectorAll('#ltList .lt-grp').length`);
    ok('按月折叠出现分组头', grps >= 1, 'grps=' + grps);
    await ev(`(function(){var s=document.querySelector('#ltGroup');s.value='none';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await sleep(150);
    /* 全部标已读 */
    await ev(`document.querySelector('#ltReadAll').click()`);
    await sleep(250);
    const unread = await ev(`(function(){return XZ.letters().filter(function(l){return l.cid==='c0'&&l.from==='ta'&&!l.read}).length})()`);
    ok('全部标已读清掉当前册未读', unread === 0, 'unread(c0)=' + unread);
    /* 批量删：进入批量、选一封、点删除、确认 */
    await ev(`document.querySelector('#ltBatch').click()`);
    await sleep(200);
    const batchOn = await ev(`(function(){
      var bar=document.querySelector('#ltBatchBar');
      return { hidden:bar.hidden, picks:document.querySelectorAll('.mail-pick').length };
    })()`);
    ok('批量模式出现勾选框与操作条', !batchOn.hidden && batchOn.picks > 0);
    await ev(`(function(){var r=document.querySelector('#ltList .mail-row');window.__sel=r?r.getAttribute('data-id'):'NONE';if(r)r.click();return true})()`);
    await sleep(120);
    const bbN = await ev(`document.querySelector('#ltBatchBar .bb-n').textContent`);
    ok('选中计数更新', /已选 1 封/.test(bbN), 'bb=' + bbN);
    await ev(`document.querySelector('#bbDel').click()`);
    await sleep(200);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return true})()`);
    await sleep(350);
    const afterDel = await ev(`(function(){
      return { gone:!XZ.letterById(window.__sel), stillL4:!!XZ.letterById('L4') };
    })()`);
    ok('批量删除生效（选中的那封消失）', afterDel.gone, JSON.stringify(afterDel));

    /* ========== ⑤ 收发分栏 + 标签 ========== */
    /* 重注一批带已回/未读的信，保证标签判定有样本 */
    await ev(`(function(){
      var now=Date.now();
      XZ.data.letters=[
        {id:'T1',from:'ta',kind:'proactive',cid:'c0',text:'未读的新信',t:now-5000,read:false},
        {id:'T2',from:'ta',kind:'proactive',cid:'c0',text:'已回过的信',t:now-4000,read:true},
        {id:'T3',from:'me',kind:'sent',cid:'c0',text:'我寄出的信',t:now-3000,read:true,replyTo:'T2'}
      ];
      XZ.flush(); XZ.touch(); return true;
    })()`);
    await sleep(300);
    const states = await ev(`(function(){
      return { newS:XZ.letterState(XZ.letterById('T1')), replied:XZ.letterState(XZ.letterById('T2')), sent:XZ.letterState(XZ.letterById('T3')) };
    })()`);
    ok('来信未读判「新」', states.newS === 'new', 's=' + states.newS);
    ok('被回过的来信判「已回」', states.replied === 'replied', 's=' + states.replied);
    ok('寄出的信判「寄出」', states.sent === 'sent', 's=' + states.sent);
    await ev(`(function(){var b=document.querySelector('[data-dir=out]');if(b)b.click();return true})()`);
    await sleep(200);
    const outRows = await ev(`[].map.call(document.querySelectorAll('#ltList .mail-row'),function(r){return r.getAttribute('data-id')})`);
    ok('「寄出」栏只列我寄的', outRows.length === 1 && outRows[0] === 'T3', JSON.stringify(outRows));
    await ev(`(function(){var b=document.querySelector('[data-dir=in]');if(b)b.click();return true})()`);
    await sleep(200);
    const inRows = await ev(`document.querySelectorAll('#ltList .mail-row').length`);
    ok('「来信」栏只列 TA 写的', inRows === 2, 'rows=' + inRows);

    /* ========== ⑥ 收藏 ========== */
    await ev(`(function(){var b=document.querySelector('[data-dir=fav]');if(b)b.click();return true})()`);
    await sleep(150);
    const emptyFav = await ev(`document.querySelectorAll('#ltList .mail-row').length`);
    ok('收藏栏起初为空', emptyFav === 0);
    await ev(`(function(){var b=document.querySelector('[data-dir=all]');if(b)b.click();return true})()`);
    await sleep(150);
    /* 摊开一封信，点收藏 */
    await ev(`(function(){
      var l=XZ.letterById('T1');
      XZ.openLetterSheet(l,{onFav:function(){ XZ.__faved=true; }}); return true;
    })()`);
    await sleep(250);
    const favBtn = await ev(`(function(){var b=document.querySelector('#lfFav');return b?b.textContent:''})()`);
    ok('读信弹层有「收藏」按钮', favBtn === '收藏', 'btn=' + JSON.stringify(favBtn));
    await ev(`document.querySelector('#lfFav').click()`);
    await sleep(200);
    const favState = await ev(`(function(){
      return { fav:XZ.letterById('T1').fav, btn:document.querySelector('#lfFav').textContent, cb:!!XZ.__faved };
    })()`);
    ok('收藏写进信里', favState.fav === true);
    ok('按钮变「已收藏」', favState.btn === '已收藏');
    ok('onFav 回调触发', favState.cb);
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    const star = await ev(`(function(){
      var r=document.querySelector('#ltList .mail-row[data-id=T1]');
      return { star:!!(r&&r.querySelector('.mail-star')), fav:!!(r&&r.classList.contains('fav')) };
    })()`);
    ok('列表带星标', star.star && star.fav);
    await ev(`(function(){var b=document.querySelector('[data-dir=fav]');if(b)b.click();return true})()`);
    await sleep(200);
    const favRows = await ev(`[].map.call(document.querySelectorAll('#ltList .mail-row'),function(r){return r.getAttribute('data-id')})`);
    ok('收藏栏列出这封', favRows.length === 1 && favRows[0] === 'T1', JSON.stringify(favRows));

    /* ========== ⑦ 信箱单独导出/导入 ========== */
    const mailIO = await ev(`(function(){
      var txt=XZ.mailExportText();
      var obj=JSON.parse(txt);
      var before=XZ.letters().length;
      var probe={app:'xuzika-mail',letters:[
        {id:'IMP1',from:'ta',text:'新并进来的信',t:Date.now(),read:false,cid:'c0'},
        {id:'T1',from:'ta',text:'重复id应跳过',t:Date.now(),read:false,cid:'c0'},
        {id:'IMP2',from:'me',text:'',img:'idb:onlyimg',t:Date.now(),read:true,cid:'c0'}
      ]};
      var r=XZ.mailImportText(JSON.stringify(probe));
      return { app:obj.app, cnt:obj.count, before:before, after:XZ.letters().length, r:r,
        hasImp1:!!XZ.letterById('IMP1'), hasImp2:!!XZ.letterById('IMP2'), t1:(XZ.letterById('T1')||{}).text };
    })()`);
    ok('信箱导出格式 app=xuzika-mail', mailIO.app === 'xuzika-mail');
    ok('导出只带信件这一批', mailIO.cnt === 3, 'cnt=' + mailIO.cnt);
    ok('导入按 id 合并（重复的跳过）', mailIO.r.added === 2 && mailIO.r.skipped === 1,
      'added=' + mailIO.r.added + ' skipped=' + mailIO.r.skipped);
    ok('导入不覆盖已有信（T1 原文还在）', /未读的新信/.test(mailIO.t1 || ''));
    ok('纯图信也收进来', mailIO.hasImp2 && mailIO.hasImp1);
    const bad = await ev(`XZ.mailImportText('not json')`);
    ok('坏文件判 bad 不崩', bad.bad === true);

    /* 全程无横向溢出 */
    const ovf = await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    ok('这一页没有横向溢出', ovf <= 0, 'overflow=' + ovf);

    ok('全程无控制台异常', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : '');

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('BOOT FAIL', e && e.message || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();

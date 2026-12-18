/* ===========================================================
   _smoke_poke_panel.cjs — 拍一拍面板（照言字卡重排，带反向对照）
   跑法：node tools/_smoke_poke_panel.cjs（自起 8791 server）

   量这些：
   1. 口径分离（修的根子）：
      取卡总闸全关（pub/own 都 false）时——
      a) TA 抽话的旧口径 XZ.pokeGroups() 一组都不剩（反向对照：
         旧面板用的就是它，总闸一关整块掏空＝用户报的「导入了却不显示」）；
      b) 面板新口径 XZ.pokeGroupsFor() 照样把组都端出来。
   2. 面板形制（照言字卡）：抬头 大众/公用/专属/我的 四枚页签（2026-11-21 加「我的」，2026-12-04 补「大众」）
      ＋ 分组 chips（带张数）＋ 选中组的卡列表（2026-11-20 起两列网格）；
      头一条永远是「只是拍一拍」。
   3. 导入的组出现在 chips 里，点哪组看哪组。
   4. 专属书里只出这一位名下的组，绑给别人的不出。
   5. 存入：存进当前选中的组；重复原文不重复入库（addCards 去重）。
   6. TA 主动拍的抽取口径没被放宽：总闸全关时 pokePick() 返回 ''（拍不出动作），
      总闸恢复后能抽到（反向对照证明量具抓得住口径回退）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8791;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-pokepanel-' + Date.now());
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

    console.log('\n=== 拍一拍面板（言字卡形制 + 口径分离） ===');
    await nav();
    /* -- 造局面：出厂即空库后，本地放一组「导入拍」（模拟用户导入的）＋
          本位专属一组 ＋ 绑给别人（c9）一组；然后把取卡总闸全关 -- */
    await ev(`(function(){
      XZ.newGroup({ name: '导入拍', category: '拍一拍', scope: 'public' });
      var gImp = XZ.groups().filter(function(g){return g.name==='导入拍';})[0];
      XZ.addCards(gImp.id, ['拍了拍你的脑袋', '戳了戳你的脸颊', '揉了揉你的耳朵']);
      XZ.newGroup({ name: '宝宝专属', category: '拍一拍', scope: 'own' });
      var gOwn = XZ.groups().filter(function(g){return g.name==='宝宝专属';})[0];
      XZ.addCards(gOwn.id, ['碰了碰宝宝的手']);
      var gOther = { id: 'g-other', name: '别人的', category: '拍一拍', scope: 'own', contactId: 'c9', off: false, ask: false, cards: ['拍了拍别人的头'] };
      XZ.groups().push(gOther);
      XZ.touch();
      return true;
    })()`);
    await sleep(250);

    /* 1a. 反向对照：总闸全关，TA 抽话的旧口径一组不剩 */
    await ev(`XZ.setSrc('pub', false); XZ.setSrc('own', false); XZ.touch();`);
    await sleep(150);
    const oldCnt = await ev(`XZ.pokeGroups().length`);
    ok('【反向对照】总闸全关时旧口径 pokeGroups() 一组都不剩（旧面板用它＝整块掏空）',
      oldCnt === 0, '得到 ' + oldCnt);

    /* 1b. 面板新口径照样端出来（出厂即空库后没有「小动作」，这里只看本地位造的组） */
    const newCnt = await ev(`XZ.pokeGroupsFor().length`);
    ok('总闸全关时面板口径 pokeGroupsFor() 仍把组端出来（>=2）',
      newCnt >= 2, '得到 ' + newCnt);

    /* 2+3. 开面板：chips 带张数、导入组在列、头一条「只是拍一拍」
       （2026-11-18 用户删掉字卡抽屉里那枚：入口改走 聊天页点 TA 头像） */
    await ev(`XZ.push('ta', '面板从头像进'); XZ.touch();`);
    await sleep(300);
    await ev(`(function(){var a=document.querySelector('.msg.msg-in .mav'); if(a) a.click(); return true;})()`);
    await sleep(300);
    ok('面板开着', await ev(`!document.querySelector('#pokePanel').hidden`));
    ok('抬头有 大众/公用/专属/我的 四枚页签',
      await ev(`(function(){var b=document.querySelectorAll('#pokePanel .stk-books button');return b.length===4 && b[0].textContent==='大众' && b[1].textContent==='公用' && b[2].textContent==='专属' && b[3].textContent==='我的';})()`));
    const chipTxt = await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-chip')).map(function(c){return c.textContent;}).join(' | ')`);
    ok('公用书 chips 里有导入组（带张数）',
      /导入拍/.test(chipTxt) && /\d/.test(chipTxt), chipTxt);
    /* 2026-11-20：列表从一列改两列（用户报「一行只有一个拍一拍，页面很多空白」） */
    ok('列表是两列网格（短句一屏放两倍）',
      await ev(`(function(){var l=document.querySelector('#pokePanel .pk-list');return getComputedStyle(l).gridTemplateColumns.split(' ').length===2;})()`));
    ok('两列并排：头两条的顶边对齐、宽度一致',
      await ev(`(function(){var r=Array.from(document.querySelectorAll('#pokePanel .pk-list .pk-i')).slice(0,2);if(r.length<2)return false;var a=r[0].getBoundingClientRect(),b=r[1].getBoundingClientRect();return Math.abs(a.top-b.top)<1 && Math.abs(a.width-b.width)<1 && b.left>a.left;})()`));
    ok('列表头一条是「只是拍一拍」',
      await ev(`(function(){var f=document.querySelector('#pokePanel .pk-list .pk-i .pk-say');return !!f && f.textContent==='只是拍一拍';})()`));

    /* 3. 点导入组的 chip → 看到导入的卡 */
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#pokePanel .pk-chip')).find(function(x){return x.textContent.indexOf('导入拍')>=0;}); c.click(); return true;})()`);
    await sleep(250);
    const impList = await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-list .pk-say')).map(function(s){return s.textContent;}).join('|')`);
    ok('点导入组的 chip，列表里出现导入的动作',
      impList.indexOf('拍了拍你的脑袋') >= 0 && impList.indexOf('戳了戳你的脸颊') >= 0, impList.slice(0, 60));
    ok('切组后「只是拍一拍」仍在最前',
      impList.indexOf('只是拍一拍') === 0);

    /* 4. 专属书：只出这一位名下的组 */
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#pokePanel .stk-books button')).find(function(x){return x.textContent==='专属';}); b.click(); return true;})()`);
    await sleep(250);
    const ownChips = await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-chip')).map(function(c){return c.textContent;}).join(' | ')`);
    ok('专属书里有「宝宝专属」', /宝宝专属/.test(ownChips), ownChips || '(空)');
    ok('专属书里没有绑给别人的「别人的」组', ownChips.indexOf('别人的') < 0, ownChips || '(空)');
    const ownList = await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-list .pk-say')).map(function(s){return s.textContent;}).join('|')`);
    ok('专属组的卡看得见', ownList.indexOf('碰了碰宝宝的手') >= 0, ownList.slice(0, 60));

    /* 5. 存进当前选中的组 + 原文去重 */
    const before = await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='宝宝专属';})[0]; return g.cards.length;})()`);
    await ev(`(function(){var i=document.querySelector('#pkInput'); i.value='戳了戳宝宝的脸'; return true;})()`);
    await ev(`(function(){document.querySelector('#pokePanel [data-act="pk-save"]').click(); return true;})()`);
    await sleep(250);
    const after = await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='宝宝专属';})[0]; return g.cards.length;})()`);
    ok('「存入」存进当前选中的组（张数 +1）', after === before + 1, before + ' -> ' + after);
    await ev(`(function(){var i=document.querySelector('#pkInput'); i.value='戳了戳宝宝的脸'; return true;})()`);
    await ev(`(function(){document.querySelector('#pokePanel [data-act="pk-save"]').click(); return true;})()`);
    await sleep(250);
    const again = await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='宝宝专属';})[0]; return g.cards.length;})()`);
    ok('同一句再存一次不重复入库', again === after, after + ' -> ' + again);

    /* 5b. 念法的归属（2026-12-05 用户口径）：
       大众/公用/专属这三本书的拍一拍组，念法在**字卡库这一组里**设
       （组详情那一排＋组设置里同一排）；聊天页面板对这三本只读报一句，
       另给「去字卡库改」直落那一组。只有「我的」不在库里，四档与「本组绑定」留在面板。 */
    const srcCards = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
    const srcCx = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
    ok('字卡库：组详情与组设置里都摆「念法」一排',
      /pkFmtRowHtml\(g, 'lgPkFmt'\)/.test(srcCards) && /pkFmtRowHtml\(g, 'gsPkFmt'\)/.test(srcCards));
    ok('聊天页面板：库里三本书只读报念法＋去字卡库改',
      /pk-fmt-ro/.test(srcCx) && /data-act="pk-golib"/.test(srcCx));
    /* 先在「我的」造一组一张（等会儿回面板用） */
    const myPokeGid = await ev(`(function(){
      var g = XZ.myPokeAddGroup('我的手');
      XZ.myPokeAddCards(g.id, ['碰了碰宝宝的手']);
      return g.id;
    })()`);
    const impGid = await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='导入拍';})[0]; return g?g.id:'';})()`);
    /* 切到公用书：只读行在，四档不在 */
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#pokePanel .stk-books button')).find(function(x){return x.textContent==='公用';}); b.click(); return true;})()`);
    await sleep(250);
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#pokePanel .pk-chip')).find(function(x){return x.textContent.indexOf('导入拍')>=0;}); c.click(); return true;})()`);
    await sleep(250);
    ok('库里三本书的面板只报念法，不摆四档',
      await ev(`(function(){var p=document.querySelector('#pokePanel'); return !!p.querySelector('.pk-fmt-ro') && p.querySelectorAll('.pk-fmt-b').length===0;})()`));
    ok('只读行写着「跟着默认」并带「去字卡库改」',
      await ev(`(function(){var p=document.querySelector('#pokePanel'); var s=p.querySelector('.pk-fmt-ro .pk-fmt-st'); var b=p.querySelector('[data-act="pk-golib"]'); return !!s && s.textContent.indexOf('跟着默认')>=0 && !!b;})()`));
    /* 点「去字卡库改」：面板收，直落这一组详情 */
    await ev(`(function(){document.querySelector('#pokePanel [data-act="pk-golib"]').click(); return true;})()`);
    await sleep(750);
    ok('「去字卡库改」直落这一组详情',
      await ev(`decodeURIComponent(location.hash).indexOf('scope=public')>=0 && decodeURIComponent(location.hash).indexOf('拍一拍')>=0 && decodeURIComponent(location.hash).indexOf(${JSON.stringify('gid=' + impGid)})>=0 && !!document.querySelector('.lib-pkfmt')`),
      await ev(`decodeURIComponent(location.hash)`));
    ok('组详情里有一排「拍一拍的念法」（跟随默认＋四档）',
      await ev(`(function(){var b=document.querySelectorAll('#lgPkFmt .lib-pkfmt-seg button'); return b.length===5 && b[0].textContent==='跟随默认' && b[4].textContent==='自定义';})()`));
    ok('没绑时「跟随默认」亮着',
      await ev(`document.querySelector('#lgPkFmt .lib-pkfmt-seg [data-pkfmt=""]').classList.contains('on')`));
    await ev(`(function(){document.querySelector('#lgPkFmt .lib-pkfmt-seg [data-pkfmt="raw"]').click(); return true;})()`);
    await sleep(300);
    ok('在组里点「原文」就落进设置', (await ev(`XZ.pokeFmtBound(${JSON.stringify(impGid)})`)) === 'raw');
    ok('状态句改口「这一组单独用原文」',
      await ev(`document.querySelector('#lgPkFmt .lib-pkfmt-st').textContent.indexOf('原文')>=0`));
    /* 回列表：行上带念法小标 */
    await ev(`(function(){document.querySelector('#lgBack').click(); return true;})()`);
    await sleep(300);
    ok('组列表行带「原文」小标',
      await ev(`(function(){var r=document.querySelector('.lib-brow[data-g="${impGid}"]'); var t=r?r.querySelector('.nm .tag'):null; return !!t && t.textContent==='原文';})()`));
    /* 长按/右键 → 设置 里也有一排（与组详情同一口，改完就地改口） */
    await ev(`(function(){var r=document.querySelector('.lib-brow[data-g="${impGid}"]'); r.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true})); return true;})()`);
    await sleep(400);
    await ev(`(function(){var b=document.querySelector('#qkSet'); if(b) b.click(); return true;})()`);
    await sleep(400);
    ok('组设置里也有「拍一拍的念法」一排',
      await ev(`(function(){var s=document.querySelector('.sheet-bd .lib-pkfmt'); return !!s && s.querySelectorAll('.lib-pkfmt-seg [data-pkfmt]').length===5;})()`));
    await ev(`(function(){document.querySelector('.sheet-bd .lib-pkfmt-seg [data-pkfmt="subj"]').click(); return true;})()`);
    await sleep(300);
    ok('组设置里改「加名字」就落账且状态句就地改口',
      (await ev(`XZ.pokeFmtBound(${JSON.stringify(impGid)})`)) === 'subj' &&
      (await ev(`document.querySelector('.sheet-bd .lib-pkfmt-st').textContent.indexOf('加名字')>=0`)));
    await ev(`(function(){document.querySelector('.sheet-bd .lib-pkfmt-seg [data-pkfmt=""]').click(); return true;})()`);
    await sleep(300);
    ok('组设置里「跟随默认」解掉这一组的绑定', (await ev(`XZ.pokeFmtBound(${JSON.stringify(impGid)})`)) === '');
    await ev(`XZ.closeSheet(); 1`);
    await sleep(300);

    /* 回聊天页，进「我的」书：四档＋本组绑定仍在这里 */
    await ev(`location.hash='#/home'; 1`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(450);
    await ev(`(function(){var a=document.querySelector('.msg.msg-in .mav'); if(a) a.click(); return true;})()`);
    await sleep(350);
    ok('回到聊天页：面板还能开', await ev(`!document.querySelector('#pokePanel').hidden`));
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#pokePanel .stk-books button')).find(function(x){return x.textContent==='我的';}); b.click(); return true;})()`);
    await sleep(250);
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#pokePanel .pk-chip')).find(function(x){return x.textContent.indexOf('我的手')>=0;}); if(c)c.click(); return true;})()`);
    await sleep(250);

    /* 5b. 发送效果（2026-12-04，2026-12-05 起只留在「我的」）：四档、预览跟着变、
       能绑到本组、模板可存、发送落档 */
    ok('「我的」书底部有「发送效果」四档',
      await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-fmt-b')).map(function(b){return b.dataset.fmt;}).join(',') === 'std,raw,subj,tpl'`));
    const prevStd = await ev(`(function(){var r=document.querySelector('#pokePanel .pk-list .pk-i[data-a]:not([data-a=""]) .pk-line');return r?r.textContent.trim():'';})()`);
    await ev(`(function(){document.querySelector('#pokePanel .pk-fmt-b[data-fmt="raw"]').click(); return true;})()`);
    await sleep(220);
    const prevRaw = await ev(`(function(){var r=document.querySelector('#pokePanel .pk-list .pk-i[data-a]:not([data-a=""]) .pk-line');return r?r.textContent.trim():'';})()`);
    ok('切「原文」后预览去掉主语（不再转换）',
      prevStd !== prevRaw && prevRaw.indexOf('我') !== 0, prevStd + ' -> ' + prevRaw);
    ok('「原文」档亮起',
      await ev(`document.querySelector('#pokePanel .pk-fmt-b[data-fmt="raw"]').classList.contains('on')`));
    /* 绑到当前组：状态行写明；解除回跟随默认 */
    await ev(`(function(){var b=document.querySelector('#pokePanel [data-act="pk-bind"]'); if(b) b.click(); return true;})()`);
    await sleep(220);
    const bindTxt = await ev(`(function(){var e=document.querySelector('#pokePanel .pk-fmt-st');return e?e.textContent:'';})()`);
    ok('绑定到本组后状态行写明「单独用原文」', bindTxt.indexOf('原文') >= 0, bindTxt);
    ok('组绑定真的落进设置', (await ev(`XZ.pokeFmtCfg(${JSON.stringify(myPokeGid)}).fmt`)) === 'raw');
    await ev(`(function(){var b=document.querySelector('#pokePanel [data-act="pk-unbind"]'); if(b) b.click(); return true;})()`);
    await sleep(220);
    ok('恢复默认后状态行回到跟随默认',
      (await ev(`(function(){var e=document.querySelector('#pokePanel .pk-fmt-st');return e?e.textContent:'';})()`)) === '跟随默认');
    /* 自定义模板：输入框只在自定义档露 */
    await ev(`(function(){document.querySelector('#pokePanel .pk-fmt-b[data-fmt="tpl"]').click(); return true;})()`);
    await sleep(220);
    ok('「自定义」档露出模板输入框', await ev(`!document.querySelector('#pokePanel .pk-fmt-tpl').hidden`));
    await ev(`(function(){var i=document.querySelector('#pkTpl'); i.value='{拍} 敲了敲 {被拍}：{动作}'; i.dispatchEvent(new Event('change',{bubbles:true})); return true;})()`);
    await sleep(220);
    ok('模板写进存档', (await ev(`XZ.data.settings.pokeTpl`)) === '{拍} 敲了敲 {被拍}：{动作}');
    /* 落一条真消息：选「原文」并绑定，再点卡——格式记在消息上、气泡按原文念 */
    await ev(`(function(){document.querySelector('#pokePanel .pk-fmt-b[data-fmt="raw"]').click(); return true;})()`);
    await sleep(200);
    await ev(`(function(){var b=document.querySelector('#pokePanel [data-act="pk-bind"]'); if(b) b.click(); return true;})()`);
    await sleep(200);
    await ev(`(function(){var c=document.querySelector('#pokePanel .pk-list .pk-i[data-a]:not([data-a=""])'); c.click(); return true;})()`);
    await sleep(450);
    const sent = await ev(`(function(){var a=XZ.chat().msgs.slice().reverse().find(function(m){return m && m.kind==='poke';});return a?{fmt:a.pokeFmt,text:a.text}:null;})()`);
    ok('点卡发出的拍一拍记下「原文」格式', !!sent && sent.fmt === 'raw', JSON.stringify(sent));
    ok('气泡按原文念（不加主语）',
      await ev(`(function(){var n=document.querySelector('.msg.sys.poke');return !!n && n.textContent.trim()==='碰了碰宝宝的手';})()`));
    /* 发完那一拍面板会收；后面的空态段还要用面板，按原路（点头像）再开一次 */
    await ev(`(function(){var a=document.querySelector('.msg.msg-in .mav'); if(a) a.click(); return true;})()`);
    await sleep(300);
    /* 收尾：全局回标准、解掉本组绑定，别影响后面的空态段 */
    await ev(`(function(){XZ.pokeFmtSet('std',null); XZ.myPokeGroups().forEach(function(g){XZ.pokeFmtUnbind(g.id);}); return true;})()`);

    /* 6. TA 抽话的口径没有被放宽：总闸全关抽不出动作 */
    const pickOff = await ev(`XZ.pokePick()`);
    ok('【反向对照】总闸全关时 TA 主动拍抽不出动作（pokePick()===""）',
      pickOff === '', '得到 ' + JSON.stringify(pickOff));
    await ev(`XZ.setSrc('pub', true); XZ.setSrc('own', true); XZ.touch();`);
    await sleep(150);
    const pickOn = await ev(`XZ.pokePick()`);
    ok('总闸恢复后 TA 能抽到动作（量具不是恒定假绿）',
      typeof pickOn === 'string' && pickOn.length > 0, '得到 ' + JSON.stringify(pickOn));

    /* 空态：造一本空的专属（把宝宝专属删掉后应有空态指引，不出现旧版「库里还没有」死文案） */
    await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='宝宝专属';})[0]; XZ.delGroup(g.id); XZ.touch(); return true;})()`);
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#pokePanel .stk-books button')).find(function(x){return x.textContent==='专属';}); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('专属书空时有去处的空态（不是旧的「库里还没有拍一拍的动作」死文案）',
      await ev(`(function(){var e=document.querySelector('#pokePanel .stk-empty');var old=document.querySelector('#pokePanel .pk-list p.pk-empty');return !!e && (!old || old.textContent.indexOf('库里还没有') < 0);})()`));
    ok('书空了「只是拍一拍」仍在最前（拍一拍不因库空消失）',
      await ev(`(function(){var f=document.querySelector('#pokePanel .pk-list .pk-i .pk-say');return !!f && f.textContent==='只是拍一拍';})()`));
    await ev(`(function(){var g=document.querySelector('#pokePanel .stk-go'); if(g) g.click(); return true;})()`);
    await sleep(500);
    ok('空态的「去字卡库」直达 scope=own&cat=拍一拍',
      await ev(`location.hash.indexOf('scope=own') >= 0 && decodeURIComponent(location.hash).indexOf('拍一拍') >= 0`),
      await ev(`location.hash`));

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

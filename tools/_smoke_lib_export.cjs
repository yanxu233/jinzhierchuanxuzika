/* ===========================================================
   _smoke_lib_export.cjs — 字卡库导出：先勾选组，别的站收第二层（2026-12-01 / 2026-12-03）
   用户口径：
     · 「导出序字卡 json 数据是默认的功能，导成其他网站字卡库的格式才要分开」；
     · 「导出选中……功能应该是做到导出字卡库数据的功能里做成可勾选」。
   守这些：
     ① ⋯ →「导出字卡」先摊勾选清单（每组一行、默认全勾、顶部全选／全不选、
        底部按钮写「几组几张」、一句没勾时置灰）；
     ② 只勾一组导出的包里就只有那一组，公用＋专属照旧、外层 app 标记是自家的；
     ③ 转格式收在第二层（标题「导出成别的格式」），面板里不再有自家 JSON 那一行，
        且从清单掉头过去时**只写勾上的那些组**；
     ④ 第二层那几种（全量／单库／按组／纯文字）照旧导得出来，文件名与内容没坏；
     ⑤ 面板里的小节题（.lib-ghd）有正经样式，不再是一排裸字。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8799;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libexport-' + Date.now());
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
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; }
      await sleep(150);
    }
    /* 开屏与公告卡都收掉（量具跑在冷启动上） */
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
    await sleep(200);

    /* 造数据：公用一组 + 专属一组（默认导出必须两本都在） */
    await ev(`(function(){
      var cid = XZ.contactId();
      var g1 = XZ.newGroup({ name: '晚安话', category: '主字卡', scope: 'public' });
      XZ.addCards(g1.id, ['今天也要好好睡觉呀', '做个好梦']);
      var g2 = XZ.newGroup({ name: '悄悄话', category: '主字卡', scope: 'own', contactId: cid });
      XZ.addCards(g2.id, ['只说给你听']);
      return XZ.groups().length;
    })()`);
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#libBody')`).catch(() => false)) break;
      await sleep(100);
    }
    await sleep(300);

    /* 抓下载：XZ.download 换成记账 */
    await ev(`(function(){
      window.__dl = null;
      if (!window.__dlOrig) window.__dlOrig = XZ.download;
      XZ.download = function (name, text, mime) {
        window.__dl = { name: name, text: text, mime: mime };
        return true;
      };
      return true;
    })()`);

    const openMore = async () => {
      await ev(`document.querySelector('[data-act="more"]').click()`);
      for (let i = 0; i < 30; i++) {
        if (await ev(`!!document.querySelector('.ov .sheet [data-a="export"]')`).catch(() => false)) break;
        await sleep(80);
      }
      await sleep(120);
    };

    console.log('\n=== 1. ⋯ 菜单：导出是默认动作 ===');
    await openMore();
    const more = await ev(`(function(){
      var rows = [].slice.call(document.querySelectorAll('.ov .sheet .row'));
      var map = {};
      rows.forEach(function (r) {
        var b = r.querySelector('button');
        if (!b) return;
        var k = b.getAttribute('data-a') || '';
        map[k] = {
          label: (r.querySelector('.k') || {}).textContent || '',
          sub: (r.querySelector('.k small') || {}).textContent || '',
          btn: (b.textContent || '').trim(),
          cls: b.className
        };
      });
      return { keys: Object.keys(map), map: map, title: (document.querySelector('.ov .sheet-hd b') || {}).textContent || '' };
    })()`);
    ok('⋯ 里五行：管理／导入／导入别站／导出／转格式',
      ['manage', 'import', 'import-other', 'export', 'formats'].every(k => more.keys.indexOf(k) >= 0), JSON.stringify(more.keys));
    ok('「导入字卡」副标写明是序字卡自己的 JSON',
      /序字卡 JSON/.test(more.map.import.sub), more.map.import.sub);
    ok('「导入别的站的格式」独立一行',
      /别的站/.test(more.map['import-other'].label) && more.map['import-other'].btn === '挑选',
      JSON.stringify(more.map['import-other']));
    ok('「导出字卡」副标写明是序字卡自己的 JSON',
      /序字卡 JSON/.test(more.map.export.sub), more.map.export.sub);
    ok('还没导出过时副标如实说', /还没导出过/.test(more.map.export.sub), more.map.export.sub);
    ok('默认导出那枚是主色钮（不是 ghost）',
      !/ghost/.test(more.map.export.cls), more.map.export.cls);
    ok('转格式收成单独一行（点「挑选」）',
      more.map.formats && more.map.formats.btn === '挑选' && /导出成别的格式/.test(more.map.formats.label),
      JSON.stringify(more.map.formats));

    console.log('\n=== 2. ⋯ →「导出」先摊勾选清单（默认全选） ===');
    await ev(`document.querySelector('.ov .sheet [data-a="export"]').click()`);
    await sleep(400);
    const xp = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.ov .sheet .xp-list .xp-row'));
      var cks=[].slice.call(document.querySelectorAll('.ov .sheet .xp-list .xp-ck'));
      var go=document.querySelector('#xpGo');
      return {title:(document.querySelector('.ov .sheet-hd b')||{}).textContent||'',
        n:rows.length, checked:cks.filter(function(c){return c.checked;}).length,
        go:go?go.textContent:'', disabled:go?go.disabled:null,
        sum:(document.querySelector('#xpSum')||{}).textContent||'',
        full:!!document.querySelector('.ov.ov-full'),
        fmt:!!document.querySelector('#xpFmt')};
    })()`);
    ok('导出前先摊勾选清单（整页层）', xp.full === true && /导出字卡/.test(xp.title), JSON.stringify({t:xp.title,f:xp.full}));
    ok('每组一行、默认全勾', xp.n === 2 && xp.checked === 2, JSON.stringify({n:xp.n,c:xp.checked}));
    ok('顶部报已选合计', /已选 2 组/.test(xp.sum), xp.sum);
    ok('底部按钮写明几组几张', /导出 · 2 组 · 3 张/.test(xp.go) && xp.disabled === false, xp.go);
    ok('清单里留「导出成别的格式」的掉头钮', xp.fmt === true);

    const un = await ev(`(function(){
      var row=null;
      document.querySelectorAll('.ov .sheet .xp-list .xp-row').forEach(function(r){ if(/悄悄话/.test(r.textContent)) row=r; });
      var ck=row?row.querySelector('.xp-ck'):null;
      if(ck){ ck.checked=false; ck.dispatchEvent(new Event('change',{bubbles:true})); }
      var go=document.querySelector('#xpGo');
      return {go:go?go.textContent:'', sum:(document.querySelector('#xpSum')||{}).textContent||''};
    })()`);
    ok('取消一组：合计与按钮跟着变', /导出 · 1 组 · 2 张/.test(un.go) && /已选 1 组 · 2 张/.test(un.sum), JSON.stringify(un));

    const none = await ev(`(function(){
      document.querySelector('#xpNone').click();
      var go=document.querySelector('#xpGo');
      return {go:go?go.textContent:'', disabled:go?go.disabled:null, sum:(document.querySelector('#xpSum')||{}).textContent||''};
    })()`);
    ok('全不选：主按钮置灰并说明', none.disabled === true && /没有可导出的/.test(none.go) && /还没勾/.test(none.sum), JSON.stringify(none));

    await ev(`document.querySelector('#xpAll').click()`);
    await sleep(150);
    const allBack = await ev(`(function(){
      var cks=[].slice.call(document.querySelectorAll('.ov .sheet .xp-list .xp-ck'));
      var go=document.querySelector('#xpGo');
      return {checked:cks.filter(function(c){return c.checked;}).length, go:go?go.textContent:''};
    })()`);
    ok('全选：两枚都回来', allBack.checked === 2 && /导出 · 2 组/.test(allBack.go), JSON.stringify(allBack));

    /* 转格式也认这份勾选：只留一组，再从清单点「导出成别的格式」 */
    await ev(`(function(){
      var row=null;
      document.querySelectorAll('.ov .sheet .xp-list .xp-row').forEach(function(r){ if(/悄悄话/.test(r.textContent)) row=r; });
      var ck=row?row.querySelector('.xp-ck'):null;
      if(ck){ ck.checked=false; ck.dispatchEvent(new Event('change',{bubbles:true})); }
      document.querySelector('#xpFmt').click();
      return true;
    })()`);
    await sleep(400);
    const fmtPick = await ev(`(function(){
      var hint='';
      document.querySelectorAll('.ov .sheet .hint').forEach(function(p){ hint+=p.textContent; });
      return {hint:hint};
    })()`);
    ok('转格式面板写明「只导出勾选的 1 组」', /只导出刚才勾选的 1 组/.test(fmtPick.hint), fmtPick.hint.slice(0,60));
    await ev(`(function(){
      var bs=document.querySelectorAll('.ov .sheet [data-x]');
      for(var i=0;i<bs.length;i++){ if(bs[i].dataset.x==='ordinal'){bs[i].click();return;} }
    })()`);
    await sleep(450);
    const ordPick = await ev(`(function(){
      var d=window.__dl; if(!d) return {none:true};
      var p=null; try{p=JSON.parse(d.text);}catch(e){}
      return {n:p&&p.groups?p.groups.length:-1,
        names:p&&p.groups?p.groups.map(function(g){return g.name;}):null,
        sheetOpen:!!document.querySelector('.ov .sheet')};
    })()`);
    ok('按组格式只写勾上的那一组', ordPick.n === 1 && (ordPick.names||[]).indexOf('悄悄话') < 0, JSON.stringify(ordPick));

    console.log('\n=== 2b. 勾一组导出：包里只有它 ===');
    await openMore();
    await ev(`document.querySelector('.ov .sheet [data-a="export"]').click()`);
    await sleep(350);
    await ev(`(function(){
      var row=null;
      document.querySelectorAll('.ov .sheet .xp-list .xp-row').forEach(function(r){ if(/悄悄话/.test(r.textContent)) row=r; });
      var ck=row?row.querySelector('.xp-ck'):null;
      if(ck){ ck.checked=false; ck.dispatchEvent(new Event('change',{bubbles:true})); }
      return true;
    })()`);
    await sleep(150);
    const go1 = await ev(`document.querySelector('#xpGo').textContent`);
    ok('勾一组时按钮说「导出 · 1 组 · 2 张」', /导出 · 1 组 · 2 张/.test(go1), go1);
    await ev(`document.querySelector('#xpGo').click()`);
    await sleep(500);
    const def = await ev(`(function(){
      var d = window.__dl;
      if (!d) return { none: true };
      var p = null;
      try { p = JSON.parse(d.text); } catch (e) {}
      return {
        name: d.name, mime: d.mime,
        app: p && p.app,
        groups: p && p.groups ? p.groups.map(function (g) { return g.name + '/' + (g.scope || 'public'); }) : null,
        hasMine: !!(p && 'mine' in p),
        sheetOpen: !!document.querySelector('.ov .sheet')
      };
    })()`);
    ok('导完当场收层', def.sheetOpen === false, JSON.stringify(def));
    ok('文件名仍是「序字卡-字卡.json」', def.name === '序字卡-字卡.json', def.name);
    ok('MIME 是 JSON', /application\/json/.test(String(def.mime)), String(def.mime));
    ok('外层是自家标记 app=xuzika-cards', def.app === 'xuzika-cards', String(def.app));
    ok('只带勾上的那一组（没勾的不在包里）',
      (def.groups || []).indexOf('晚安话/public') >= 0 && (def.groups || []).indexOf('悄悄话/own') < 0,
      JSON.stringify(def.groups));
    ok('自家包照旧带「我的」那一格', def.hasMine === true);
    const mark = await ev(`Number(localStorage.getItem('xz-card-export-at')||0)`);
    ok('导出成功记下时刻（本机 localStorage）', mark > Date.now() - 60000, String(mark));
    await openMore();
    const subAfter = await ev(`(function(){
      var b = document.querySelector('.ov .sheet [data-a="export"]');
      var r = b && b.closest('.row');
      return r ? ((r.querySelector('small') || {}).textContent || '') : '';
    })()`);
    ok('再点开 ⋯ 写着「上次导出：今天」', /上次导出：今天/.test(subAfter), subAfter);

    console.log('\n=== 3. 第二层：只列别的站的格式 ===');
    await openMore();
    await ev(`document.querySelector('.ov .sheet [data-a="formats"]').click()`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('.ov .sheet [data-x]')`).catch(() => false)) break;
      await sleep(80);
    }
    await sleep(150);
    const fmt = await ev(`(function(){
      var xs = [].slice.call(document.querySelectorAll('.ov .sheet [data-x]')).map(function (b) { return b.dataset.x; });
      var title = (document.querySelector('.ov .sheet-hd b') || {}).textContent || '';
      var hint = '';
      document.querySelectorAll('.ov .sheet .hint').forEach(function (p) { hint += p.textContent; });
      var gh = document.querySelector('.ov .sheet .lib-ghd');
      var cs = gh ? getComputedStyle(gh) : null;
      return {
        xs: xs, title: title, hint: hint,
        ghd: cs ? { border: cs.borderTopWidth, font: cs.fontSize, color: cs.color } : null,
        ghdCount: document.querySelectorAll('.ov .sheet .lib-ghd').length,
        rows: document.querySelectorAll('.ov .sheet .row').length
      };
    })()`);
    ok('标题是「导出成别的格式」', /导出成别的格式/.test(fmt.title), fmt.title);
    ok('四种/五种都在：全量·公用·专属·按组·TXT',
      ['mochi-full', 'mochi-pub', 'mochi-own', 'ordinal', 'txt'].every(k => fmt.xs.indexOf(k) >= 0),
      JSON.stringify(fmt.xs));
    ok('挑格式的面板里不再有自家 JSON 那一行', fmt.xs.indexOf('xuzika') < 0, JSON.stringify(fmt.xs));
    ok('面板抬头指回默认导出', /默认/.test(fmt.hint) && /导出字卡/.test(fmt.hint), fmt.hint.slice(0, 80));
    ok('小节题有样式（上缘发丝线 + 11px 灰字）',
      fmt.ghd && parseFloat(fmt.ghd.border) > 0.5 && fmt.ghd.font === '11px', JSON.stringify(fmt.ghd));
    ok('三处小节题都在（按类型／按组／只要字）', fmt.ghdCount === 3, String(fmt.ghdCount));

    console.log('\n=== 4. 各格式照旧导得出来 ===');
    const grab = async (kind) => {
      await ev(`(function(){
        var bs = document.querySelectorAll('.ov .sheet [data-x]');
        for (var i = 0; i < bs.length; i++) { if (bs[i].dataset.x === '${kind}') { bs[i].click(); return; } }
      })()`);
      await sleep(450);
      return await ev(`(function(){
        var d = window.__dl;
        return d ? { name: d.name, mime: d.mime, text: d.text, sheetOpen: !!document.querySelector('.ov .sheet') } : { none: true };
      })()`);
    };

    const full = await grab('mochi-full');
    const fullP = (() => { try { return JSON.parse(full.text || ''); } catch (e) { return null; } })();
    ok('全量：文件名与 app 标记照旧',
      full.name === 'mochi自定义字卡全量.json' && fullP && fullP.app === 'mochi-ccfull', full.name);
    ok('全量：公用／专属两桶都在',
      !!(fullP && fullP.data && fullP.data.ccPub && fullP.data.ccOwn), JSON.stringify(fullP && fullP.data && Object.keys(fullP.data)));
    ok('导完面板收起', full.sheetOpen === false);

    await openMore();
    await ev(`document.querySelector('.ov .sheet [data-a="formats"]').click()`);
    await sleep(250);
    const ord = await grab('ordinal');
    const ordP = (() => { try { return JSON.parse(ord.text || ''); } catch (e) { return null; } })();
    ok('按组：文件名「言字卡-字卡.json」且没有 app 标记',
      ord.name === '言字卡-字卡.json' && ordP && !('app' in ordP), ord.name);
    ok('按组：两组都在', !!(ordP && ordP.groups && ordP.groups.length >= 2), ordP && String(ordP.groups.length));

    await openMore();
    await ev(`document.querySelector('.ov .sheet [data-a="formats"]').click()`);
    await sleep(250);
    const txt = await grab('txt');
    ok('TXT：文件名 .txt、带【组名】',
      /\.txt$/.test(String(txt.name)) && /【晚安话】/.test(String(txt.text)), txt.name);

    console.log('\n=== 5. 导入也分两层 ===');
    await openMore();
    await ev(`document.querySelector('.ov .sheet [data-a="import"]').click()`);
    await sleep(300);
    const impOwn = await ev(`(function(){
      var t = (document.querySelector('.ov .sheet-hd b') || {}).textContent || '';
      var hint = '';
      document.querySelectorAll('.ov .sheet .hint').forEach(function (p) { hint += p.textContent; });
      var alt = document.querySelector('#imAlt');
      return {
        title: t, hint: hint,
        alt: alt ? alt.textContent.trim() : '',
        file: !!document.querySelector('#imFile'),
        paste: !!document.querySelector('#imText')
      };
    })()`);
    ok('默认「导入字卡」抬头与引导', /^导入字卡$/.test(impOwn.title) && /序字卡自己的 JSON/.test(impOwn.hint), impOwn.title);
    ok('默认面板仍是文件＋粘贴两条路', impOwn.file === true && impOwn.paste === true);
    const emptyLook = await ev(`(function(){
      var s=getComputedStyle(document.querySelector('#imSum'));
      var a=getComputedStyle(document.querySelector('#imAct'));
      return { sum:s.display, act:a.display };
    })()`);
    ok('还没读内容时，读数纸与按钮排都不占位（不留下空胶囊）',
      emptyLook.sum === 'none' && emptyLook.act === 'none', JSON.stringify(emptyLook));
    ok('默认面板给「从别的站导入 ›」的掉头钮', /从别的站导入/.test(impOwn.alt), impOwn.alt);
    await ev(`document.querySelector('#imAlt').click()`);
    await sleep(300);
    const impOther = await ev(`(function(){
      var t = (document.querySelector('.ov .sheet-hd b') || {}).textContent || '';
      var hint = '';
      document.querySelectorAll('.ov .sheet .hint').forEach(function (p) { hint += p.textContent; });
      var alt = document.querySelector('#imAlt');
      return { title: t, hint: hint, alt: alt ? alt.textContent.trim() : '' };
    })()`);
    ok('第二层抬头「导入别的站的格式」', /导入别的站的格式/.test(impOther.title), impOther.title);
    ok('第二层引导写清认哪几种', /按类型分桶/.test(impOther.hint) && /纯文本/.test(impOther.hint), impOther.hint.slice(0, 80));
    ok('第二层能掉头回自家包', /读回序字卡/.test(impOther.alt), impOther.alt);
    /* 分层只换引导语，识别引擎没动：贴一份别的站的裸库照样读得出 */
    await ev(`(function(){
      var ta = document.querySelector('#imText');
      ta.value = JSON.stringify({ text: [['老组', ['一句甲']]] });
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#imGo').click();
      return true;
    })()`);
    await sleep(500);
    const readOther = await ev(`(document.querySelector('#imSum') || {}).textContent || ''`);
    ok('别的站的包照样读得出（认出类型并报组数）',
      /认出是/.test(readOther) && /1 组/.test(readOther), readOther.slice(0, 90));
    const sumShown = await ev(`getComputedStyle(document.querySelector('#imSum')).display`);
    ok('读出内容后读数纸回来了（不是整块藏掉）', sumShown !== 'none', String(sumShown));

    console.log('\n=== 6. 零异常 ===');
    ok('无 JS 异常', errors.length === 0, errors.join(' | ').slice(0, 300));

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + e.message);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();

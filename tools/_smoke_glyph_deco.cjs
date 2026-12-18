/* 名字旁的字符量具（tools/_smoke_glyph_deco.cjs，2026-12-01）
   守三件事：
   ① 数据层：glyphs[cid].deco / decoAuto 洗干净、读写口、收过的列表按册序、随机换只在收过的里挑；
      TA 抽到新字符时（decoAuto 开着）挂饰跟着换。
   ② 抽屉联系人行：名字右边有 .c-gl（挂过＝emoji，没挂过＝淡淡的「字」占位）；
      点它开「名字旁的字符」面板，不会顺手把联系人切走；键盘 Enter 也开得出来；
      面板里点一枚／让 TA 换／不挂／自动开关都落账，抽屉底下那一行跟着重画。
   ③ 反向：没抽到过字符时面板给「去抽字符」，没有可挑的格子；群行不挂字符。
   用法：node tools/_smoke_glyph_deco.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const PORT_FIXED = 8795;
const BASE = 'http://127.0.0.1:' + PORT_FIXED + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-glyphdeco-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok   ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let PORT = 0;

(async () => {
  const rootDir = path.join(__dirname, '..');
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_FIXED, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws = null;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const realClick = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('真实点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    };

    const tok = 'gd' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    /* 开屏／公告卡会盖住抽屉：只收量具这一侧，不动应用代码。开屏动画末了还会把
       公告卡挂上来，所以再留一只小拍子持续收掉它，别让它挡真点。 */
    await ev(`(function(){
      function clearOv(){
        var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
        var ok=document.querySelector('.hello-ok');if(ok)try{ok.click()}catch(e){}
        var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
        var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
      }
      clearOv();
      if (!window.__xzClearOv) window.__xzClearOv=setInterval(clearOv, 120);
      return 1;})()`);
    await sleep(220);

    console.log('\n[1] 数据层');
    const cid = await ev(`XZ.contactId()`);
    pass(await ev(`typeof XZ.glyphDecoOf==='function' && typeof XZ.glyphDecoSet==='function' && typeof XZ.glyphDecoAutoSet==='function' && typeof XZ.glyphCollected==='function' && typeof XZ.glyphDecoRandom==='function' && typeof XZ.openGlyphDeco==='function'`),
      '五个读写下钩都在');
    pass(await ev(`(function(){var g=XZ.glyphRoot(${JSON.stringify(cid)});
      g.mine['MISS']=1; g.ta['WARM']=1;
      return XZ.glyphRoot(${JSON.stringify(cid)})===g;})()`), '种子：MISS 与 WARM 记进这一本合册');
    pass(await ev(`XZ.glyphCollected(${JSON.stringify(cid)}).join(',')==='MISS,WARM'`), '收过的列表按十册顺序：MISS,WARM');
    pass(await ev(`XZ.glyphDecoOf(${JSON.stringify(cid)})===''`), '没挂过时读出来是空串');
    /* 脏值清洗：不认识的 id、非布尔的 decoAuto 都当没设过。 */
    pass(await ev(`(function(){var g=XZ.glyphRoot(${JSON.stringify(cid)});g.deco='NOPE';g.decoAuto='yes';
      var h=XZ.glyphRoot(${JSON.stringify(cid)});return h.deco==='' && h.decoAuto===false;})()`),
      '脏 deco / 非布尔 decoAuto 被洗干净');
    pass(await ev(`XZ.glyphDecoSet(${JSON.stringify(cid)},'WARM')==='WARM' && XZ.glyphDecoOf(${JSON.stringify(cid)})==='WARM'`),
      '手动挂上 WARM');
    pass(await ev(`XZ.glyphDecoSet(${JSON.stringify(cid)},'NOPE')===''`), '不认识的 id 挂不上去（当场为空）');
    pass(await ev(`XZ.glyphDecoSet(${JSON.stringify(cid)},'WARM')==='WARM'`), '再挂回 WARM');
    pass(await ev(`(function(){var a=XZ.glyphDecoRandom(${JSON.stringify(cid)});var b=XZ.glyphDecoRandom(${JSON.stringify(cid)});
      var pool=['MISS','WARM'];return pool.indexOf(a)>=0 && pool.indexOf(b)>=0 && a!==b;})()`),
      '让 TA 换一枚：只在收过的里挑，且不会连挑同一枚');
    pass(await ev(`(function(){var old=XZ.glyphPick;XZ.glyphPick=function(){return {id:'LUMOS',tier:'norm'};};
      XZ.glyphDecoAutoSet(${JSON.stringify(cid)},true);
      XZ.glyphTaDraw(${JSON.stringify(cid)});
      XZ.glyphPick=old;return XZ.glyphDecoOf(${JSON.stringify(cid)})==='LUMOS';})()`),
      '自动开着：TA 抽到 LUMOS，挂饰跟着换');
    pass(await ev(`(function(){XZ.glyphDecoSet(${JSON.stringify(cid)},'WARM');
      XZ.glyphDecoAutoSet(${JSON.stringify(cid)},false);
      var old=XZ.glyphPick;XZ.glyphPick=function(){return {id:'LUMOS',tier:'norm'};};
      var rnd=Math.random;Math.random=function(){return 0.99;};
      XZ.glyphTaDraw(${JSON.stringify(cid)});XZ.glyphPick=old;Math.random=rnd;
      return XZ.glyphDecoOf(${JSON.stringify(cid)})==='WARM';})()`),
      '反向对照：自动关着、小概率没掷中时 TA 抽到也不换');
    /* 把上面两次试验抽到的 LUMOS 从册子里擦掉，下面的面板只该剩 MISS 与 WARM。 */
    pass(await ev(`(function(){var g=XZ.glyphRoot(${JSON.stringify(cid)});delete g.ta['LUMOS'];
      g.log=g.log.filter(function(e){return e.id!=='LUMOS';});return XZ.glyphCollected(${JSON.stringify(cid)}).join(',')==='MISS,WARM';})()`),
      '擦掉试验抽到的 LUMOS，册子回到两枚');

    console.log('\n[1b] 默认小概率自己换挂饰（2026-12-18）');
    pass(await ev(`XZ.glyphCfg(${JSON.stringify(cid)}).decoPct===2`), '出厂「自己换挂饰」概率是 2%（非常小概率）');
    pass(await ev(`(function(){var cid=${JSON.stringify(cid)};
      XZ.glyphDecoSet(cid,'WARM');
      var rnd=Math.random;Math.random=function(){return 0.99;};
      var r=XZ.glyphDecoMaybe(cid);
      Math.random=rnd;return r==='' && XZ.glyphDecoOf(cid)==='WARM';})()`),
      '没掷中：挂饰不动');
    pass(await ev(`(function(){var cid=${JSON.stringify(cid)};
      XZ.glyphDecoSet(cid,'WARM');
      var rnd=Math.random;Math.random=function(){return 0;};
      var r=XZ.glyphDecoMaybe(cid);
      Math.random=rnd;return r==='MISS' && XZ.glyphDecoOf(cid)==='MISS';})()`),
      '掷中：从这一位收过的里换一枚（不与当前相同）');
    pass(await ev(`(function(){var cid=${JSON.stringify(cid)};
      XZ.glyphDecoSet(cid,'WARM'); XZ.glyphDecoAutoSet(cid,false);
      var oldPick=XZ.glyphPick;XZ.glyphPick=function(){return {id:'LUMOS',tier:'norm'};};
      var rnd=Math.random;Math.random=function(){return 0;};
      XZ.glyphTaDraw(cid);
      XZ.glyphPick=oldPick;Math.random=rnd;
      var d=XZ.glyphDecoOf(cid);
      var g=XZ.glyphRoot(cid);delete g.ta['LUMOS'];g.log=g.log.filter(function(e){return e.id!=='LUMOS';});
      return d==='MISS' && XZ.glyphCollected(cid).join(',')==='MISS,WARM';})()`),
      '默认（自动开关关着）：TA 抽到字符时按概率自己换挂饰');
    pass(await ev(`(function(){var cid=${JSON.stringify(cid)};
      XZ.glyphDecoSet(cid,'WARM');
      var st=XZ.behaviorOf(cid);var oldV=st.glyphDecoPct;st.glyphDecoPct=0;
      var rnd=Math.random;Math.random=function(){return 0;};
      var r=XZ.glyphDecoMaybe(cid);
      st.glyphDecoPct=oldV;Math.random=rnd;
      return r==='' && XZ.glyphDecoOf(cid)==='WARM';})()`),
      '概率 0：从不自己换（反向对照）');
    await ev(`XZ.openTaPanel(); 1`); await sleep(380);
    pass(await ev(`(function(){
      var row=document.querySelector('.ta-row[data-ta="glyph"]');
      var inp=document.getElementById('stGlyphDecoPct');
      return !!row && !!inp && inp.value==='2' &&
        ((row.querySelector('.ta-sum')||{}).textContent||'').indexOf('自己换挂饰 2%')>=0;})()`),
      '回复设置「TA 抽到字符」里有「自己换名字旁的字符」格，出厂 2% 且摘要写出');
    const decoSetRes = await ev(`(function(){var cid=${JSON.stringify(cid)};
      var inp=document.getElementById('stGlyphDecoPct');
      inp.value='35';inp.dispatchEvent(new Event('change',{bubbles:true}));
      var out={stored:XZ.settingsOf(cid).glyphDecoPct,cfg:XZ.glyphCfg(cid).decoPct,
        sum:(document.querySelector('.ta-row[data-ta="glyph"] .ta-sum')||{}).textContent||''};
      inp.value='2';inp.dispatchEvent(new Event('change',{bubbles:true}));
      out.back=XZ.glyphCfg(cid).decoPct;
      return out;})()`);
    pass(decoSetRes && decoSetRes.stored === 35 && decoSetRes.cfg === 35 &&
      decoSetRes.sum.indexOf('自己换挂饰 35%') >= 0 && decoSetRes.back === 2,
      '改成 35% 按人落账、cfg 同读、摘要现算（改回 2%）', JSON.stringify(decoSetRes));
    await ev(`XZ.closeSheet && XZ.closeSheet(); 1`); await sleep(420);
    /* 开屏动画/公告卡可能在这一拍才挂上来：量具自己收掉，别让它挡住后面的真点。 */
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
      var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
      var g=document.querySelector('.gate');if(g&&g.parentNode)g.parentNode.removeChild(g);
      var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);return 1;})()`);
    await sleep(160);

    console.log('\n[2] 抽屉联系人行');
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    pass(await ev(`!!document.querySelector('.c-row.on .c-nmrow .c-nm') && !!document.querySelector('.c-row.on .c-gl')`),
      '当前行名字右边有挂饰，名字仍单独在 .c-nm 里');
    pass(await ev(`(function(){var b=document.querySelector('.c-row.on .c-gl');return !!b.querySelector('.ge') && !!b.getAttribute('aria-label') && b.getAttribute('aria-label').indexOf('点一下更换')>=0;})()`),
      '挂过的那枚画的是 emoji，aria-label 说明它能点');
    const before = await ev(`XZ.contactId()`);
    await realClick('.c-row.on .c-gl'); await sleep(320);
    pass(await ev(`XZ.contactId()===${JSON.stringify(before)}`), '点挂饰不会切换联系人');
    pass(await ev(`((document.querySelector('.ov .sheet-hd b')||{}).textContent||'')==='名字旁的字符'`), '点开的是「名字旁的字符」面板');
    pass(await ev(`document.querySelectorAll('#gdGrid .gd-c').length===2`), '面板只列这一位收过的两枚');
    pass(await ev(`!!document.querySelector('.gd-c[data-gdid="MISS"]') && !!document.querySelector('.gd-c[data-gdid="WARM"]')`),
      'MISS 与 WARM 都在格子里');

    console.log('\n[3] 面板里的四种动作（真点）');
    await realClick('.gd-c[data-gdid="MISS"]'); await sleep(300);
    pass(await ev(`XZ.glyphDecoOf(${JSON.stringify(cid)})==='MISS' && !!document.querySelector('.gd-c[data-gdid="MISS"].on')`),
      '点 MISS：落账并标成选中');
    pass(await ev(`(function(){var b=document.querySelector('.c-row.on .c-gl');return !!b && !b.classList.contains('is-empty');})()`),
      '底下抽屉那一行跟着重画（不再是占位）');
    await realClick('[data-gd="ta"]'); await sleep(300);
    pass(await ev(`(function(){var d=XZ.glyphDecoOf(${JSON.stringify(cid)});return d==='MISS'||d==='WARM';})()`) &&
      await ev(`!!document.querySelector('.gd-c.on')`), '「让 TA 换一枚」仍落在收过的里，并标出当前');
    await realClick('[data-gd="off"]'); await sleep(300);
    pass(await ev(`XZ.glyphDecoOf(${JSON.stringify(cid)})===''`), '「不挂字符」把挂饰摘掉');
    pass(await ev(`!!document.querySelector('.c-row.on .c-gl.is-empty')`), '摘掉后抽屉里回到淡淡的「字」占位');
    /* 自动开关：勾上就落账 */
    await realClick('#gdAuto'); await sleep(250);
    pass(await ev(`XZ.glyphDecoAuto(${JSON.stringify(cid)})===true`), '勾「TA 抽到新字符就换过来」落账');
    pass(await ev(`(function(){var a=document.querySelector('#gdAuto');return a.checked===true;})()`), '开关状态在面板上回显');

    console.log('\n[3b] 页脚「去字池抽一枚」是设计过的行（2026-12-01 用户圈图）');
    const goBox = await ev(`(function(){
      var b=document.querySelector('.gd-go'); if(!b) return null;
      var r=b.getBoundingClientRect(), cs=getComputedStyle(b);
      var ic=b.querySelector('.gd-go-ic'), svg=b.querySelector('.gd-go-ic svg');
      return {w:Math.round(r.width), h:Math.round(r.height),
        bg:cs.backgroundColor, border:parseFloat(cs.borderTopWidth),
        radius:cs.borderRadius,
        icW:ic?Math.round(ic.getBoundingClientRect().width):0,
        svgW:svg?Math.round(svg.getBoundingClientRect().width):0,
        title:((b.querySelector('.gd-go-t')||{}).firstChild||{}).nodeValue||'',
        small:((b.querySelector('.gd-go-t small')||{}).textContent)||'',
        ar:((b.querySelector('.gd-go-ar')||{}).textContent)||'',
        bodyW:Math.round(document.querySelector('.gd-wrap').getBoundingClientRect().width)};})()`);
    pass(!!goBox, '页脚那枚是 .gd-go（不再是裸字）');
    pass(await ev(`!document.querySelector('.gd-link')`), '反向：v242 的裸字 .gd-link 已不在 DOM');
    pass(goBox && goBox.w >= goBox.bodyW - 6, '整行铺满面板宽（实测 ' + (goBox && goBox.w) + ' / ' + (goBox && goBox.bodyW) + '）');
    pass(goBox && goBox.h >= 48, '有像样的热区（实测 ' + (goBox && goBox.h) + 'px 高）');
    pass(goBox && goBox.border >= 0.5 && goBox.radius !== '0px', '有发丝环与圆角（' + (goBox && goBox.border) + 'px / ' + (goBox && goBox.radius) + '）');
    pass(goBox && /rgba?\(/.test(goBox.bg || '') && goBox.bg !== 'rgba(0, 0, 0, 0)', '有纸底（' + (goBox && goBox.bg) + '）');
    pass(goBox && goBox.icW === 30 && goBox.svgW === 16, '左边是 30px 图标方底＋16px 字符矢量图（实测 ' + (goBox && goBox.icW) + ' / ' + (goBox && goBox.svgW) + '）');
    pass(goBox && goBox.title === '去字池抽一枚', '题还是那句「去字池抽一枚」');
    pass(goBox && /回来挂上/.test(goBox.small), '下面一行小注说明去处（' + (goBox && goBox.small) + '）');
    pass(goBox && goBox.ar === '›', '行尾有 › 的纸面承诺');

    console.log('\n[4] 空格／键盘与空册');
    await ev(`XZ.closeSheet(); 1`);
    await sleep(200);
    /* 键盘 Enter 也开得出来（span 上接的 keydown） */
    await ev(`(function(){var b=document.querySelector('.c-row.on .c-gl');
      b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));return 1;})()`);
    await sleep(300);
    pass(await ev(`((document.querySelector('.ov .sheet-hd b')||{}).textContent||'')==='名字旁的字符'`), '键盘 Enter 也能开面板');
    await ev(`XZ.closeSheet(); 1`);
    await sleep(160);

    /* 反向：另一本合册里一枚字符都没有 */
    await ev(`(function(){var ids=XZ.data.contacts.map(function(c){return c.id;});
      var other=null;for(var i=0;i<ids.length;i++){if(ids[i]!==${JSON.stringify(cid)}){other=ids[i];break;}}
      if(!other) return 'no-second-contact';
      var g=XZ.glyphRoot(other);g.mine={};g.ta={};g.log=[];g.last=null;g.deco='';g.decoAuto=false;
      XZ.openGlyphDeco(other);
      return {empty:XZ.glyphCollected(other).length===0,
        note:(document.querySelector('#gdNote')||{}).textContent||'',
        go:!!document.querySelector('[data-gd="draw"]'),
        cells:document.querySelectorAll('#gdGrid .gd-c').length};
    })()`).then(r => {
      if (r === 'no-second-contact') {
        /* 只有一位联系人时也量得了：把当前这本临时清空。 */
        return ev(`(function(){var g=XZ.glyphRoot(${JSON.stringify(cid)});g.mine={};g.ta={};g.log=[];g.last=null;
          XZ.openGlyphDeco(${JSON.stringify(cid)});
          return {empty:XZ.glyphCollected(${JSON.stringify(cid)}).length===0,
            note:(document.querySelector('#gdNote')||{}).textContent||'',
            go:!!document.querySelector('[data-gd="draw"]'),
            cells:document.querySelectorAll('#gdGrid .gd-c').length};})()`);
      }
      return r;
    }).then(r => {
      pass(r && r.empty === true && r.cells === 0, '一枚都没收过时：没有可挑的格子');
      pass(r && /还没抽到过字符/.test(r.note), '空册给一句「还没抽到过字符」');
      pass(r && r.go === true, '空册给「去抽字符」的出口');
    });

    console.log('\n[5] 反向对照与零异常');
    const decoStyle = await ev(`(function(){var b=document.querySelector('.c-gl');
      if(!b) return {d:'none',h:0,hh:0};
      var a=getComputedStyle(b,'::after');
      var h=b.getBoundingClientRect().height;
      /* v437 抽屉行里字符退成纯文字小角标（height:auto），热区靠 ::after 外扩 −7px 上下。 */
      var top=parseFloat(a.top)||0, bot=parseFloat(a.bottom)||0;
      var hh=Math.abs(top)+h+Math.abs(bot);
      return {d:getComputedStyle(b).display,h:Math.round(h),hh:Math.round(hh)};})()`);
    /* .c-nmrow 是 flex 容器，子项 inline-flex 在计算值里会块化成 flex（正常现象）。 */
    pass(decoStyle && /flex/.test(decoStyle.d), '挂饰走 flex 小丸子（实测 ' + (decoStyle && decoStyle.d) + '）');
    pass(decoStyle && decoStyle.hh >= 18, '挂饰热区够点（文字 ' + (decoStyle && decoStyle.h) + 'px＋::after 外扩，实高 ' + (decoStyle && decoStyle.hh) + 'px）');

    console.log('\n[6] 页脚那枚真能去字池');
    pass(await ev(`!!document.querySelector('.gd-go[data-gd="draw"]')`), '面板还开着、那枚行在');
    await realClick('.gd-go[data-gd="draw"]'); await sleep(450);
    pass(await ev(`!document.querySelector('.ov')`), '点它就收面板');
    pass(await ev(`location.hash.indexOf('/glyph')>=0`), '真的去到字池（hash=' + (await ev(`location.hash`)) + '）');
    pass(await ev(`!!document.querySelector('.gp-book, .gp-scroll')`), '字池那一页挂起来了');
    pass(errs.length === 0, '零异常（' + errs.length + '）');
    if (errs.length) errs.slice(0, 5).forEach(e => console.log('    ! ' + e.split('\n')[0]));

    console.log('\n结果：' + okN + ' ok / ' + failN + ' FAIL');
  } catch (e) {
    console.error('量具自身出错：' + (e && e.stack || e));
    failN++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(failN ? 1 : 0);
})();

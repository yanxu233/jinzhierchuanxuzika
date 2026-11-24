/* ===========================================================
   _smoke_rp_covers.cjs — 红包封面册：批量上传 / 两侧随机 / 卡面画窗
   跑法：node tools/_smoke_rp_covers.cjs（自起 8793 server）

   覆盖：
    1. 设置背面两本封面架（我的 / TA 的），添加钮是 multiple 多选
    2. 清单与字节分离：settings.rpCovers 只存钥匙，图在 IDB
    3. 我发 / TA 自动红包各自从对应侧随机抽，钥匙写进消息
    4. 卡面是 .rp-art 画窗（不是整卡 background），金额只有一行
    5. 删除只影响那张图；孤儿清理不碰封面册（带反向对照）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8793;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-rp-covers-' + Date.now());
process.on('exit', function () {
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
      try { await new Promise((res, rej) => {
        http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
      }); break; } catch (e) { await sleep(150); }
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
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 红包封面册（批量 / 随机 / 画窗） ===');
    await nav();
    const settings = async () => { await ev(`XZ.rpAutoSettings()`); await sleep(300); };
    const front = async () => {
      await ev(`(function(){var b=document.querySelector('#rpPanel [data-act="rp-set-done"]');if(b)b.click();return true;})()`);
      await sleep(200);
    };

    /* ---- 1. 设置背面两本封面架 ---- */
    await settings();
    ok('设置背面有两本封面架（我的 / TA 的）',
      await ev(`document.querySelectorAll('#rpPanel [data-cover-shelf]').length===2 && !!document.querySelector('#rpPanel [data-cover-shelf="out"]') && !!document.querySelector('#rpPanel [data-cover-shelf="in"]')`));
    ok('出生时各 0 张、都有「＋ 添加」',
      await ev(`(function(){var a=document.querySelectorAll('#rpPanel [data-act="rp-cover-up"]');return a.length===2 && document.querySelector('[data-cover-count="out"]').textContent.indexOf('0 张')>=0;})()`));
    ok('添加钮是真多选（input.multiple）',
      await ev(`(function(){var orig=HTMLInputElement.prototype.click,seen=null;HTMLInputElement.prototype.click=function(){if(this.type==='file')seen=this.multiple;};document.querySelector('[data-cover-shelf="out"] [data-act="rp-cover-up"]').click();HTMLInputElement.prototype.click=orig;return seen===true;})()`));
    ok('老的单封面上传行已退场（正面与背面都没有 rp-cover-preview）',
      await ev(`!document.querySelector('#rpPanel [data-cover-prev]') && !document.querySelector('#rpPanel .rp-cover-preview')`));

    /* ---- 2. 造多张封面：图进 IDB，清单只存钥匙 ---- */
    const seed = await ev(`(async function(){
      function mk(c){var v=document.createElement('canvas');v.width=16;v.height=16;var g=v.getContext('2d');g.fillStyle=c;g.fillRect(0,0,16,16);return v.toDataURL('image/png');}
      var keys={out:[],in:[]};
      for(var i=0;i<3;i++){var k=XZ.rpCoverNewKey('out');await XZ.idbSet(k,mk(['#cc3333','#33aa66','#3355cc'][i]));XZ.rpCoverAdd('out',k);keys.out.push(k);}
      for(var i=0;i<2;i++){var k=XZ.rpCoverNewKey('in');await XZ.idbSet(k,mk(['#aa8800','#8844aa'][i]));XZ.rpCoverAdd('in',k);keys.in.push(k);}
      return keys;
    })()`);
    ok('我的册 3 张、TA 的册 2 张（清单按侧分开）',
      seed.out.length === 3 && seed.in.length === 2 &&
      await ev(`XZ.rpCoverKeys('out').length===3 && XZ.rpCoverKeys('in').length===2`));
    ok('钥匙互不相同且带 rpc- 前缀',
      new Set(seed.out.concat(seed.in)).size === 5 && seed.out.every(k => k.indexOf('rpc-out-') === 0) && seed.in.every(k => k.indexOf('rpc-in-') === 0));
    await settings();
    ok('封面架画出 3＋2 张缩略图，计数跟着走',
      await ev(`(function(){var o=document.querySelectorAll('[data-cover-shelf="out"] .rp-covthumb').length,i=document.querySelectorAll('[data-cover-shelf="in"] .rp-covthumb').length;return o===3&&i===2&&document.querySelector('[data-cover-count="out"]').textContent.indexOf('3 张')>=0&&document.querySelector('[data-cover-count="in"]').textContent.indexOf('2 张')>=0;})()`));

    /* ---- 3. 随机取用：两侧各抽各的 ---- */
    const pickIn = await ev(`(function(){var seen={};for(var i=0;i<80;i++){var k=XZ.rpCoverPick('in');seen[k]=(seen[k]||0)+1;}return seen;})()`);
    ok('TA 那本随机抽得到两张（不是固定第一张）',
      Object.keys(pickIn).length === 2 && seed.in.every(k => pickIn[k] > 0), JSON.stringify(pickIn));
    ok('【反向对照】清单空时抽不到封面',
      await ev(`(function(){var s=XZ.data.settings.rpCovers,old=s.in.slice();s.in=[];var k=XZ.rpCoverPick('in');s.in=old;return k==='';})()`));

    /* ---- 4. 我发：抽中的钥匙写进消息，卡上出画窗 ---- */
    await front();
    await ev(`(function(){XZ.rpCoverPick=function(side){return side==='out'?'${seed.out[1]}':'${seed.in[0]}';};return true;})()`);
    await ev(`(function(){var i=document.querySelector('#rpAmt');i.value='52.00';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await ev(`document.querySelector('#rpPanel [data-act="rp-send"]').click()`);
    await sleep(500);
    const sent = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--)if(ms[i].kind==='rp')return ms[i];return null;})()`);
    ok('发出的红包记下抽中的那把钥匙', !!sent && sent.rp.coverRef === seed.out[1] && sent.rp.cover === 1,
      sent && sent.rp.coverRef);
    ok('卡上是画窗 .rp-art，不是整卡 background / has-cover',
      await ev(`(function(){var c=document.querySelector('#chatList .rp-card:last-of-type');if(!c)return false;var a=c.querySelector('.rp-art');return !!a && !a.hidden && !!a.querySelector('img') && !c.classList.contains('has-cover') && !c.style.backgroundImage;})()`));
    /* 2026-11-21 用户「封面图片被截断，只显示那么一点点」：细条 cover 改相框 contain。 */
    const artGeo = await ev(`(function(){var a=document.querySelector('#chatList .rp-card:last-of-type .rp-art');if(!a)return null;var r=a.getBoundingClientRect(),im=a.querySelector('img');return {w:Math.round(r.width),h:Math.round(r.height),fit:im?getComputedStyle(im).objectFit:''};})()`);
    ok('画窗是 3:2 相框（不再是 66px 细条），图完整 contain 不裁',
      !!artGeo && artGeo.h >= 120 && Math.abs(artGeo.w / artGeo.h - 1.5) < 0.15 && artGeo.fit === 'contain',
      JSON.stringify(artGeo));
    ok('【反向对照】按回旧 66px + cover，断言立刻不成立',
      await ev(`(function(){var a=document.querySelector('#chatList .rp-card:last-of-type .rp-art');if(!a)return false;a.style.aspectRatio='auto';a.style.height='66px';var im=a.querySelector('img');if(im)im.style.objectFit='cover';var r=a.getBoundingClientRect(),fit=im?getComputedStyle(im).objectFit:'';var bad=Math.round(r.height)===66&&fit==='cover';a.style.aspectRatio='';a.style.height='';if(im)im.style.objectFit='';return bad;})()`));
    ok('画窗里那张图就是抽中的封面',
      await ev(`(function(){var c=document.querySelector('#chatList .rp-card:last-of-type');return !!c && c.getAttribute('data-cover-ref')==='${seed.out[1]}';})()`));
    ok('卡上金额只有一行：有 ¥ 与两位小数，没有大写那一行',
      await ev(`(function(){var c=document.querySelector('#chatList .rp-card:last-of-type');return !!c && !!c.querySelector('.rp-amtv') && c.querySelector('.rp-amtv').textContent.indexOf('52.00')>=0 && !c.querySelector('.rp-upperline');})()`));

    /* ---- 4b. 留言稿纸：短句只占一行，不空吊第二道线（用户圈图 2026-11-21） ---- */
    const shortId = await ev(`(function(){var m=XZ.push('me','路上慢点',{kind:'rp',rp:{fen:100,wish:'路上慢点',status:'pending',ts:Date.now()}});XZ.touch();return m.id;})()`);
    await sleep(350);
    const shortH = await ev(`(function(){var w=document.querySelector('#chatList [data-mid=${JSON.stringify(shortId)}] .rp-wishwrap');return w?Math.round(w.getBoundingClientRect().height):-1;})()`);
    ok('短留言的稿纸只有一行高（26px 一档，不空吊第二行）', shortH >= 25 && shortH <= 28, 'height=' + shortH);
    const longId = await ev(`(function(){var s='今天傍晚的雾很轻，像有人把纸蒙在窗口上，我在里面坐了很久，也没觉得暗';var m=XZ.push('me',s,{kind:'rp',rp:{fen:100,wish:s,status:'pending',ts:Date.now()}});XZ.touch();return m.id;})()`);
    await sleep(350);
    const longH = await ev(`(function(){var w=document.querySelector('#chatList [data-mid=${JSON.stringify(longId)}] .rp-wishwrap');return w?Math.round(w.getBoundingClientRect().height):-1;})()`);
    ok('长留言才往下续行、稿纸跟着长', longH >= 50, 'height=' + longH);
    ok('【反向对照】把最低高度按回旧两行，短留言立刻变两行高',
      await ev(`(function(){var w=document.querySelector('#chatList [data-mid=${JSON.stringify(shortId)}] .rp-wishwrap');if(!w)return false;w.style.minHeight='52px';var h=Math.round(w.getBoundingClientRect().height);w.style.minHeight='';return h>=50;})()`));

    await ev(`XZ.rpAutoSettings()`);
    await sleep(200);
    await front();
    await ev(`(function(){var i=document.querySelector('#rpAmt');i.value='52.00';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    ok('礼帖面板仍写中文大写（只从卡上撤，没从书写处撤）',
      await ev(`!!document.querySelector('#rpPanel #rpUpper') && document.querySelector('#rpUpper').textContent.indexOf('伍拾贰')>=0`));
    await ev(`(function(){document.querySelector('#rpPanel [data-act="rp-close"]').click();return true;})()`);
    const ghostId = await ev(`(function(){var m=XZ.push('me','旧帖',{kind:'rp',rp:{fen:100,wish:' gone ',status:'pending',ts:Date.now(),cover:1,coverRef:'rpc-missing-key'}});XZ.touch();return m.id;})()`);
    await sleep(350);
    ok('【反向对照】钥匙指向不存在的图时画窗撤掉，不留空框',
      await ev(`(function(){var c=document.querySelector('#chatList [data-mid=${JSON.stringify(ghostId)}] .rp-card');return !!c && !c.querySelector('.rp-art');})()`));

    /* ---- 5. TA 自动红包也从 TA 那本抽 ---- */
    await ev(`(function(){var c=XZ.rpAutoCfg();c.pct=100;c.daily=0;return true;})()`);
    await ev(`XZ.rpAutoTry()`);
    await sleep(2200);
    const auto = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--)if(ms[i].kind==='rp'&&ms[i].from==='ta')return ms[i];return null;})()`);
    ok('TA 自动红包抽的是 TA 那本（in）', !!auto && auto.rp.coverRef === seed.in[0] && auto.rp.cover === 1,
      auto && auto.rp.coverRef);

    /* ---- 6. 删除与孤儿清理 ---- */
    await settings();
    await ev(`(function(){var b=document.querySelector('[data-cover-shelf="out"] .rp-covx');if(b)b.click();return true;})()`);
    await sleep(400);
    ok('删一张：清单剩 2、字节也没了、计数跟着改',
      await ev(`(async function(){var v=await XZ.idbGet('${seed.out[0]}');var n=document.querySelector('[data-cover-count="out"]').textContent;return XZ.rpCoverKeys('out').length===2 && !v && n.indexOf('2 张')>=0;})()`));
    ok('孤儿清理不碰封面册（rpc- 已登记豁免）',
      await ev(`(async function(){var o=await XZ.idbOrphans();return o.keys.indexOf('${seed.out[1]}')<0 && o.keys.indexOf('${seed.in[0]}')<0;})()`));
    ok('【反向对照】普通无引用字节仍被认作孤儿（证明上面的豁免不是量具空转）',
      await ev(`(async function(){var k='zzz-probe-'+Date.now();await XZ.idbSet(k,'data:image/png;base64,iVBORw0KGgo=');var o=await XZ.idbOrphans();var hit=o.keys.indexOf(k)>=0;await XZ.idbDel(k);return hit;})()`));

    ok('运行期无 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具异常：', e);
    process.exitCode = 1;
  } finally {
    if (ws) ws.close();
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();

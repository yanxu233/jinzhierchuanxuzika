/* ===========================================================
   _smoke_rp_cover_pick.cjs — 发红包时挑封面（2026-12-01）
   跑法：node tools/_smoke_rp_cover_pick.cjs（自起 8840 server）

   用户原话：「发红包时无法选择红包封面」。
   封面册早就在设置背面（我/TA 各一本），但正面只有「随机抽」一条路。
   本量具守的口径：
    1. 正面多一条封面带：随机（默认）／素纸／这一本里每一张缩略图；
    2. 挑一张就照挑的寄出（coverRef 写进消息），不再随机；
    3. 素纸寄出＝不画封面（cover:0、卡上没有 .rp-art）；
    4. 默认仍是随机（XZ.rpCoverPick 照旧被调用，反向对照）；
    5. 「我发/TA发」页签已撤（2026-12-04）：带子永远只读我这一本；
    6. 挑的那张在设置里删掉后再寄＝退回随机，不留空钥匙；
    7. 零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8840;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-rp-covpick-' + Date.now());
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
    const openRp = async () => {
      await ev(`(function(){var p=document.querySelector('#rpPanel');if(p&&!p.hidden)return true;var b=document.querySelector('.cx-nav [data-act="rp"]');if(b)b.click();return true;})()`);
      await sleep(320);
    };
    const closeRp = async () => {
      await ev(`(function(){var b=document.querySelector('#rpPanel [data-act="rp-close"]');if(b)b.click();return true;})()`);
      await sleep(220);
    };
    const waitThumbs = async (n) => {
      for (let i = 0; i < 40; i++) {
        const c = await ev(`document.querySelectorAll('#rpCovStrip .rp-covopt img').length`).catch(() => -1);
        if (c >= n) return c;
        await sleep(120);
      }
      return -1;
    };
    const lastRp = `(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp')return ms[i];}return null;})()`;
    const sendNow = async (fen) => {
      await ev(`(function(){var i=document.querySelector('#rpAmt');i.value='${fen}';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
      await ev(`(function(){document.querySelector('#rpPanel [data-act="rp-send"]').click();return true;})()`);
      await sleep(450);
    };

    console.log('\n=== 发红包时挑封面 ===');
    await nav();

    /* ---- 1. 空册：封面带在，默认随机，给一句指路 ---- */
    await openRp();
    ok('正面有封面带（#rpCovStrip）', await ev(`!!document.querySelector('#rpPanel #rpCovStrip')`));
    ok('两枚文字档：随机 / 素纸',
      await ev(`(function(){var s=document.querySelector('#rpCovStrip');var w=s.querySelectorAll('.rp-covopt.is-word');return w.length===2 && w[0].textContent==='随机' && w[1].textContent==='素纸';})()`));
    ok('默认选中「随机」',
      await ev(`(function(){var b=document.querySelector('#rpCovStrip [data-rpcov="random"]');return !!b && b.classList.contains('is-on') && document.querySelectorAll('#rpCovStrip .is-on').length===1;})()`));
    ok('空册时给一句指路（去「添一张」加）',
      await ev(`(function(){var e=document.querySelector('#rpCovStrip .rp-covempty');return !!e && e.textContent.indexOf('还没有封面')>=0;})()`));
    ok('「添一张」按钮在（翻到设置背面，不是正面传图）',
      await ev(`!!document.querySelector('#rpPanel [data-act="rp-covset"]') && !document.querySelector('#rpPanel [data-act="rp-cover-up"]')`));

    /* ---- 2. 造两本封面（3 张 / 2 张），重开后缩略图全画出来 ---- */
    const seed = await ev(`(async function(){
      function mk(c){var v=document.createElement('canvas');v.width=16;v.height=16;var g=v.getContext('2d');g.fillStyle=c;g.fillRect(0,0,16,16);return v.toDataURL('image/png');}
      var keys={out:[],in:[]};
      for(var i=0;i<3;i++){var k=XZ.rpCoverNewKey('out');await XZ.idbSet(k,mk(['#cc3333','#33aa66','#3355cc'][i]));XZ.rpCoverAdd('out',k);keys.out.push(k);}
      for(var i=0;i<2;i++){var k=XZ.rpCoverNewKey('in');await XZ.idbSet(k,mk(['#aa8800','#8844aa'][i]));XZ.rpCoverAdd('in',k);keys.in.push(k);}
      return keys;
    })()`);
    await closeRp();
    await openRp();
    ok('我的册 3 张缩略图都在带子里', (await waitThumbs(3)) === 3);
    ok('缩略图是这一本的钥匙（data-rpcov 与清单一致）',
      await ev(`(function(){var ks=XZ.rpCoverKeys('out');var bs=document.querySelectorAll('#rpCovStrip .rp-covopt img');if(bs.length!==3)return false;for(var i=0;i<3;i++){var b=bs[i].closest('[data-rpcov]');if(!b||ks.indexOf(b.getAttribute('data-rpcov'))<0)return false;}return true;})()`));
    ok('画出来的图不是空 src', await ev(`(function(){var im=document.querySelector('#rpCovStrip .rp-covopt img');return !!im && /^data:image\\//.test(im.getAttribute('src')||'');})()`));

    /* ---- 3. 挑一张：选中态跟着走，寄出就是这张 ---- */
    await ev(`(function(){document.querySelector('#rpCovStrip [data-rpcov="${seed.out[1]}"]').click();return true;})()`);
    ok('点一张＝它亮起（其余不亮）',
      await ev(`(function(){var on=document.querySelectorAll('#rpCovStrip .is-on');var b=document.querySelector('#rpCovStrip [data-rpcov="${seed.out[1]}"]');return on.length===1 && on[0]===b;})()`));
    ok('缩略图选中还落一枚小勾（照片上只靠发丝环看不出来）',
      await ev(`(function(){var b=document.querySelector('#rpCovStrip [data-rpcov="${seed.out[1]}"]');if(!b)return false;var c=getComputedStyle(b,'::after');return c.content.indexOf('✓')>=0 && c.display==='grid';})()`));
    await sendNow('52.00');
    const sent1 = await ev(lastRp);
    ok('挑中的那张写进消息（coverRef＝挑的钥匙）', !!sent1 && sent1.rp && sent1.rp.coverRef === seed.out[1] && sent1.rp.cover === 1,
      sent1 && sent1.rp && sent1.rp.coverRef);
    ok('卡上画窗用的也是这张',
      await ev(`(function(){var c=document.querySelector('#chatList [data-rp="${sent1.id}"]');return !!c && c.getAttribute('data-cover-ref')==='${seed.out[1]}' && !!c.querySelector('.rp-art img');})()`));

    /* ---- 4. 素纸：这一发不画封面 ---- */
    await openRp();
    ok('重开面板回到「随机」（挑的那张只对这一发生效）',
      await ev(`(function(){var b=document.querySelector('#rpCovStrip [data-rpcov="random"]');return !!b && b.classList.contains('is-on');})()`));
    await ev(`(function(){document.querySelector('#rpCovStrip [data-rpcov="none"]').click();return true;})()`);
    await sendNow('1.00');
    const sent2 = await ev(lastRp);
    ok('素纸寄出：coverRef 空、cover:0', !!sent2 && !sent2.rp.coverRef && !sent2.rp.cover,
      sent2 && JSON.stringify(sent2.rp));
    ok('素纸那张卡没有画窗', await ev(`(function(){var c=document.querySelector('#chatList [data-rp="${sent2.id}"]');return !!c && !c.querySelector('.rp-art');})()`));

    /* ---- 5. 默认随机：仍然走 XZ.rpCoverPick（反向对照） ---- */
    await openRp();
    await ev(`(function(){XZ.rpCoverPick=function(side){return side==='out'?'${seed.out[2]}':'${seed.in[0]}';};return true;})()`);
    await sendNow('2.00');
    const sent3 = await ev(lastRp);
    ok('没挑＝随机（XZ.rpCoverPick 照旧被调用，抽中 out[2]）', !!sent3 && sent3.rp.coverRef === seed.out[2],
      sent3 && sent3.rp.coverRef);

    /* ---- 6. 「TA 发」页签已撤（2026-12-04 用户圈图）：正面只写我发的帖，
            封面带永远只读我这一本，TA 那本的钥匙不进带子 ---- */
    await openRp();
    ok('「我发 / TA 发」页签已撤（面板里没有 [data-rpside]）',
      await ev(`!document.querySelector('#rpPanel [data-rpside]')`));
    ok('带子仍是我这一本（不出现 TA 那本的钥匙）',
      await ev(`(function(){var s=document.querySelector('#rpCovStrip');return !s.querySelector('[data-rpcov="${seed.in[0]}"]') && !!s.querySelector('[data-rpcov="${seed.out[1]}"]');})()`));

    /* ---- 7. 挑中的那张被删了：寄出退回随机，不留空钥匙 ---- */
    await openRp();
    await ev(`(function(){document.querySelector('#rpCovStrip [data-rpcov="${seed.out[0]}"]').click();return true;})()`);
    await ev(`(function(){XZ.rpCoverRemove('out','${seed.out[0]}');return XZ.idbDel('${seed.out[0]}');})()`);
    await ev(`(function(){XZ.rpCoverPick=function(){return '${seed.out[2]}';};return true;})()`);
    await sendNow('4.00');
    const sent5 = await ev(lastRp);
    ok('钥匙已不在册：退回随机（抽中 out[2]），不写空封面', !!sent5 && sent5.rp.coverRef === seed.out[2],
      sent5 && sent5.rp.coverRef);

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

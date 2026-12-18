/* ===========================================================
   _smoke_stk_emoji_fit.cjs — 表情包面板 emoji 格不裁字
   跑法：node tools/_smoke_stk_emoji_fit.cjs（自起 8931 server，430／360／320 三档真 CDP）

   背景（2026-12-02 用户：「表情包的emoji显示不全，没有按真实显示，全变成一格」）：
   有的卡是一串 emoji（🙂‍↔️ 这类带 ZWJ 的新 emoji 就是一串）。系统 emoji 字体认不出整串时，
   浏览器退回「笑脸＋一只箭头」两枚并排的字符；.stk-grid.thing 一格只有 1/8 列宽，
   overflow:hidden 把后半截裁掉——读着像「表情变成一个蓝方块」。
   修法：量到内容宽过一格就让这格跨两格（最多三格），不裁字、不换行（换行会把整行撑高一倍）。
   反向对照：把跨格撤掉，scrollWidth 必须重新大过 clientWidth——证明这不是假绿。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8931;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-emojifit-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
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

/* 一串 emoji：🙂‍↔️ 与 🙂‍↕️ 是 Unicode 16 的「摇头」组合，多数系统 emoji 字体还没收，
   正是用户截图里「笑脸＋蓝箭头」的那两格。 */
const SEQ_H = '🙂‍↔️';
const SEQ_V = '🙂‍↕️';
const BOTH = SEQ_H + SEQ_V;
const CARDS = ['🙂', '🙃', SEQ_H, SEQ_V, '👨‍👩‍👧‍👦', BOTH];

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---- 源码口径（先剥注释再断言：注释里正写着这几句旧话/新话，不剥会假绿） ---- */
  const srcRaw = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  /* 只留代码：/* … *\/ 整段先剥掉，再去掉 // 行注释（本文件的中文注释量大，够用） */
  const src = srcRaw.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => {
    const i = l.indexOf('//');
    return i >= 0 ? l.slice(0, i) : l;
  }).join('\n');

  ok('口径：只动 emoji 网格（.stk-grid.thing）',
    /fitThingCells[\s\S]{0,220}querySelectorAll\('\.stk-grid\.thing'\)/.test(src));
  ok('口径：跨格上限＝列数、至少两格',
    /Math\.min\(cols, Math\.max\(2, Math\.ceil\(need \/ base\)\)\)/.test(src));
  ok('口径：重画先收回跨格再量（否则越量越宽）',
    /cells\.forEach\(function \(b\) \{ b\.style\.gridColumn = ''; \}\);/.test(src));
  ok('口径：面板收着（clientWidth=0）不乱量',
    /if \(!grid\.clientWidth\) return;/.test(src));
  ok('口径：paintStickers 末尾量一次（p 那一处）',
    (src.match(/fitThingCells\(p\);/g) || []).length >= 3);
  ok('口径：toggleStickers 展开后再量一次',
    /revealPanel\(p\);[\s\S]{0,200}fitThingCells\(p\);/.test(src));
  ok('口径：窗口 resize 时面板开着就补量',
    /addEventListener\('resize', function \(\) \{[\s\S]{0,160}fitThingCells\(p\)/.test(src));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    const setW = (w) => send('Emulation.setDeviceMetricsOverride', { width: w, height: VH, deviceScaleFactor: 1, mobile: false });
    await setW(VW);

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) {
          await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.remove();return true;})()`);
          await sleep(420);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    /* 量所有 emoji 格的实况：每格内容宽 vs 格宽、跨几列、右缘有没有出界（只读，不动样式） */
    const measure = () => ev(`(function(){
      var p=document.querySelector('#stkPanel');
      if(!p || p.hidden) return null;
      var grid=p.querySelector('.stk-grid.thing');
      if(!grid) return null;
      var gr=grid.getBoundingClientRect();
      var out=[];
      p.querySelectorAll('.stk-grid.thing .stk').forEach(function(b){
        var r=b.getBoundingClientRect();
        out.push({t:b.getAttribute('data-t'), cw:b.clientWidth, sw:b.scrollWidth,
          w:Math.round(r.width), h:Math.round(r.height),
          left:Math.round(r.left), right:Math.round(r.right),
          top:Math.round(r.top), bottom:Math.round(r.bottom),
          clipped:b.scrollWidth>b.clientWidth+1,
          gc:b.style.gridColumn || ''});
      });
      return {cells:out, gridRight:Math.round(gr.right), panelRight:Math.round(p.getBoundingClientRect().right),
        overlap:(function(){
          for(var i=0;i<out.length;i++) for(var j=i+1;j<out.length;j++){
            var A=out[i],B=out[j];
            if(A.left<B.right-1 && B.left<A.right-1 && A.top<B.bottom-1 && B.top<A.bottom-1) return true;
          }
          return false;
        })()};
    })()`);

    const openPanel = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(320);
    };
    const pickEmoji = async () => {
      await ev(`(function(){
        var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).filter(function(x){return x.dataset.cat==='emoji';})[0];
        if(b) b.click(); return true;
      })()`);
      await sleep(260);
    };

    console.log('\n=== emoji 格不裁字（430 / 360 / 320） ===');
    await nav();
    await ev(`(function(){
      var g=XZ.newGroup({name:'物件',category:'emoji',scope:'public'});
      XZ.addCards(g.id, ${JSON.stringify(CARDS)});
      XZ.touch(); return true;
    })()`);
    await sleep(220);
    await openPanel();
    await pickEmoji();

    let m = await measure();
    ok('emoji 类有格子（6 张）', !!m && m.cells.length === 6, m ? JSON.stringify(m.cells.map(c => c.t)) : 'null');
    if (!m) throw new Error('面板没开');

    const baseW = (m.cells.filter(x => x.t === '🙂')[0] || {}).w || 0;
    ok('一格的单 emoji 仍是原宽（不跨格）',
      (function () { const c = m.cells.filter(x => x.t === '🙂')[0]; return !!c && !c.gc && c.w >= 20; })(),
      JSON.stringify(m.cells.filter(x => x.t === '🙂')[0]));
    const h = m.cells.filter(x => x.t === SEQ_H)[0];
    const v = m.cells.filter(x => x.t === SEQ_V)[0];
    ok('组合 emoji（🙂‍↔️）跨 ≥2 格', !!h && /span ([2-9])/.test(h.gc) && h.w > baseW * 1.6, JSON.stringify(h));
    ok('组合 emoji（🙂‍↕️）跨 ≥2 格', !!v && /span ([2-9])/.test(v.gc) && v.w > baseW * 1.6, JSON.stringify(v));
    const four = m.cells.filter(x => x.t === BOTH)[0];
    ok('一串两对（8 码位）跨 ≥3 格', !!four && /span ([3-9])/.test(four.gc) && four.w > baseW * 2.2, JSON.stringify(four));
    ok('所有格子都不裁字（scrollWidth ≤ clientWidth）',
      m.cells.every(c => !c.clipped), JSON.stringify(m.cells.map(c => c.t + ':' + c.sw + '/' + c.cw)));
    ok('格子互不重叠', m.overlap === false);
    ok('最后一格不越出面板右缘', m.gridRight <= m.panelRight + 1,
      'grid ' + m.gridRight + ' / panel ' + m.panelRight);

    /* 反向对照：把跨格撤掉，这条数据必须重新被裁——证明量具量的是真事 */
    const rev = await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var b=Array.from(p.querySelectorAll('.stk-grid.thing .stk')).filter(function(x){return x.getAttribute('data-t')===${JSON.stringify(SEQ_H)};})[0];
      if(!b) return null;
      b.style.gridColumn='';
      var cw=b.clientWidth, sw=b.scrollWidth;
      return {cw:cw, sw:sw, clipped:sw>cw+1};
    })()`);
    ok('反向对照：撤掉跨格后这串确实塞不进一格', !!rev && rev.clipped, JSON.stringify(rev));
    await pickEmoji();   /* 重画收回跨格 */

    /* 点跨格那张：填进输入栏的必须是整串（不是被裁的前半截） */
    await ev(`(function(){ XZ.stkTextModeSet && XZ.stkTextModeSet('fill'); return true; })()`);
    await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var b=Array.from(p.querySelectorAll('.stk-grid.thing .stk')).filter(function(x){return x.getAttribute('data-t')===${JSON.stringify(SEQ_H)};})[0];
      if(b) b.click(); return true;
    })()`);
    await sleep(220);
    const filled = await ev(`(function(){var i=document.querySelector('#cxInput');return i?i.value:'';})()`);
    ok('点跨格那张 = 整串进输入栏', filled === SEQ_H, JSON.stringify(filled));
    await ev(`(function(){var i=document.querySelector('#cxInput'); if(i){i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));} XZ.stkTextModeSet && XZ.stkTextModeSet('direct'); return true;})()`);

    /* 收起再开：展开那一拍要补量（paint 那一拍面板是 hidden） */
    await ev(`(function(){var b=document.querySelector('#stkPanel [data-act="stk-close"]'); if(b) b.click(); return true;})()`);
    await sleep(200);
    await openPanel();
    await pickEmoji();
    m = await measure();
    ok('收起再开：仍然跨 ≥2 格（展开后补量）', !!m && /span ([2-9])/.test(m.cells.filter(x => x.t === SEQ_H)[0].gc),
      m ? JSON.stringify(m.cells.filter(x => x.t === SEQ_H)[0]) : 'null');

    /* 窄屏：列更窄，跨格数要跟着长；三档都不许裁字 */
    for (const w of [360, 320]) {
      await setW(w);
      await sleep(200);
      await pickEmoji();          /* 重画＝按新宽度重算 */
      m = await measure();
      const c = m && m.cells.filter(x => x.t === SEQ_H)[0];
      const f = m && m.cells.filter(x => x.t === BOTH)[0];
      ok(w + '：组合 emoji 不裁字', !!m && m.cells.every(x => !x.clipped),
        m ? JSON.stringify(m.cells.map(x => x.t + ':' + x.cw + '/' + x.sw)) : 'null');
      ok(w + '：组合 emoji 跨 ≥2 格、串两对跨 ≥3 格',
        !!c && !!f && /span ([2-9])/.test(c.gc) && /span ([3-9])/.test(f.gc),
        (c && c.gc) + ' / ' + (f && f.gc));
      ok(w + '：格子不越出面板右缘', !!m && m.gridRight <= m.panelRight + 1,
        m ? 'grid ' + m.gridRight + ' / panel ' + m.panelRight : 'null');
    }
    await setW(VW);

    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.kill();
  }
  console.log('\n' + pass + ' / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });

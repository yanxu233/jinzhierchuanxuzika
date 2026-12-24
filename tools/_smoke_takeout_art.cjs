/* ===========================================================
   _smoke_takeout_art.cjs — 外卖菜品插画库（2026-12-02 扩充）
   跑法：node tools/_smoke_takeout_art.cjs（自起 8959，不占常用口）

   背景：菜单扩到 20 店 200 菜后插画库还停在 21 张，最挤一张
   被 27 道菜共用（读作「很多图一模一样」）。本轮扩到 87 张、
   逐菜加 art 字段，最挤一张 ≤6 道；2026-12-24 扩 26 店 260 菜，沿用同库。

   量这些：
   A. 源码：TAKEOUT_ART ≥ 80 key、food 兜底在、takeoutArt 认 it.art 优先；
   B. 源码：260 道菜逐菜带 art，且每个 art 都能在 TAKEOUT_ART 取到图；
      反向对照：把某道菜的 art 字段删掉（模拟旧档），逐菜覆盖判据必须落红；
   C. 运行期（2026-12-18 用户定案改 emoji 口径）：takeoutArt 对 260 道菜优先吐
      自带 it.emoji，互异 ≥40 种、最挤 ≤25；反向对照：抹掉 emoji 后必须回落
      SVG 图库（互异升到 ≥70、200 道全出 svg），证明 emoji 优先层真的生效；
   D. 真渲染：打开外卖面板进店，.wm-item .wm-emoji 的文字 emoji 互异 ≥8、字号 ≥16px；
   E. 控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8959;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-art-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* 2026-12-02 起 TAKEOUT_ART + takeoutArt 拆进 js/takeout-art.js（core 不背 150KB 图） */
const artSrc = fs.readFileSync(path.join(ROOT, 'js', 'takeout-art.js'), 'utf8');
const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

/* 源码侧统计：菜单 art 覆盖 + key 完整性（art 库在 takeout-art.js，菜单在 core.js） */
function sourceStats(coreText, artText) {
  artText = artText || coreText;
  const artStart = artText.indexOf('XZ.TAKEOUT_ART = {');
  const artEnd = artText.indexOf('XZ.takeoutArt');
  if (artStart < 0 || artEnd < 0) return null;
  const artBlock = artText.slice(artStart, artEnd);
  const artKeys = new Set([...artBlock.matchAll(/^    (\w+):/gm)].map(m => m[1]));
  const shopsStart = coreText.indexOf('XZ.TAKEOUT_SHOPS = [');
  if (shopsStart < 0) return null;
  let i = coreText.indexOf('[', shopsStart), depth = 0, end = -1;
  for (; i < coreText.length; i++) {
    const c = coreText[i];
    if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { end = i; break; } }
  }
  const XZ = {};
  eval(coreText.slice(shopsStart, end + 1) + ';XZ.__shops=XZ.TAKEOUT_SHOPS;');
  let items = 0, withArt = 0, badKey = 0;
  for (const shop of XZ.__shops) for (const it of shop.items) {
    items++;
    if (it.art && artKeys.has(it.art)) withArt++;
    else if (it.art) badKey++;
  }
  return { artKeys: artKeys.size, items, withArt, badKey };
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 4000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_art=' + navToken + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]')`, 12000)) {
      throw new Error('页面没挂起来');
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true})()`);

    console.log('\n[A] 源码 · 插画库');
    ok('插画库独立文件已接线', /js\/takeout-art\.js\?v=/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))
      && /"js\/takeout-art\.js"/.test(fs.readFileSync(path.join(ROOT, 'tools', 'shell-manifest.json'), 'utf8'))
      && !/XZ\.TAKEOUT_ART = \{/.test(coreSrc));
    ok('takeoutArt 与图库同文件', /XZ\.TAKEOUT_ART = \{/.test(artSrc) && /XZ\.takeoutArt = function/.test(artSrc));
    const stats = sourceStats(coreSrc, artSrc);
    ok('源码统计可解析', !!stats && stats.items === 260, stats && ('菜数 ' + stats.items));
    ok('插画库 ≥ 80 张', stats && stats.artKeys >= 80, stats && ('实际 ' + stats.artKeys));
    ok('food 兜底仍在', /XZ\.TAKEOUT_ART\[key\] \|\| XZ\.TAKEOUT_ART\.food/.test(artSrc));
    ok('takeoutArt 认 it.art 优先', /var key = it\.art \|\| ''/.test(artSrc));

    /* 2026-12-08 重画：用户「有黑线圈，不像食物，没有食欲」。这三条守住根因，
       以后谁再往插画里加描边、谁再把 id 写成固定的，这几条就会红。 */
    ok('插画根上不再带描边属性（黑线圈根因）',
      !/<svg[^>]*\sstroke=/.test(artSrc) && !/stroke="#6b5848"/.test(artSrc),
      '根上带 stroke 的 svg ' + (artSrc.match(/<svg[^>]*\sstroke=/g) || []).length + ' 个');
    ok('每张插画的 id 全局唯一（同名会串色）',
      (function () {
        var ids = [...artSrc.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
        return ids.length > 0 && new Set(ids).size === ids.length;
      })(),
      'id 总数 ' + [...artSrc.matchAll(/\sid="([^"]+)"/g)].length +
      ' / 唯一 ' + new Set([...artSrc.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])).size);
    ok('插画用上了暖色食欲色板（红油/葱绿/蛋黄）',
      /#C93A22/i.test(artSrc) && /#4C9440/i.test(artSrc) && /#F7C13A/i.test(artSrc),
      '红油/葱绿/蛋黄');

    console.log('\n[B] 源码 · 逐菜 art 覆盖');
    ok('260 道菜全带合法 art', stats && stats.withArt === 260 && stats.badKey === 0,
      stats && ('带 art ' + stats.withArt + ' / key 不存在 ' + stats.badKey));
    // 反向对照：删掉一道菜的 art 字段（模拟旧档形状），判据必须落红
    const stripped = coreSrc.replace(`id: 'wmi_n1', art: 'noodle', name:`, `id: 'wmi_n1', name:`);
    ok('反向对照可用（删 art 后判据红）', stripped !== coreSrc && sourceStats(stripped, artSrc).withArt === 259);

    console.log('\n[C] 运行期 · 互异张数与最挤共用（2026-12-18 改 emoji 口径）');
    /* 用户定案：菜品缩略图直接用 it.emoji 字符；老档/自建菜无 emoji 才回落 SVG 图库。 */
    const dist = await ev(`(function(){
      var m={},worst=0,diff=0,total=0,emojiN=0;
      XZ.TAKEOUT_SHOPS.forEach(function(s){s.items.forEach(function(it){
        total++;
        if(it.emoji)emojiN++;
        var pic=XZ.takeoutArt(it);
        if(!m[pic]){m[pic]=1;diff++;}else m[pic]++;
      });});
      Object.keys(m).forEach(function(k){if(m[k]>worst)worst=m[k];});
      return {total:total,diff:diff,worst:worst,emojiN:emojiN};
    })()`);
    ok('260 道全取到图', dist && dist.total === 260, dist && JSON.stringify(dist));
    ok('260 道全带 emoji 且优先取到', dist && dist.emojiN === 260, dist && ('带 emoji ' + dist.emojiN));
    ok('互异插画 ≥ 40 种', dist && dist.diff >= 40, dist && ('实际 ' + dist.diff));
    ok('最挤一张 ≤ 25 道共用', dist && dist.worst <= 25, dist && ('最挤 ' + dist.worst));
    /* 反向对照：临时抹掉每道菜的 emoji，takeoutArt 必须回落到 SVG 图库，
       互异数应从 emoji 口径（56）跳到 SVG 口径（≥70）——证明 emoji 优先层确实生效。 */
    const revert = await ev(`(function(){
      var m={},d=0,svgN=0;
      XZ.TAKEOUT_SHOPS.forEach(function(s){s.items.forEach(function(it){
        var saved=it.emoji; it.emoji='';
        var pic=XZ.takeoutArt(it);
        if(/^<svg/.test(pic))svgN++;
        m[pic]=1; it.emoji=saved;
      });});
      d=Object.keys(m).length;
      return {diff:d,svgN:svgN};
    })()`);
    ok('反向对照：抹掉 emoji 后回落 SVG（互异升到 ≥70）', revert && revert.diff >= 70 && revert.svgN === 260, revert && JSON.stringify(revert));

    console.log('\n[D] 真渲染 · 外卖面板缩略图');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    if (!await until(`(function(){var p=document.querySelector('#takeoutPanel');return p&&!p.hidden;})()`, 6000)) {
      throw new Error('外卖面板没打开');
    }
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[0].click()`);
    if (!await until(`(function(){var p=document.querySelector('#takeoutPanel');return p&&!p.hidden&&p.querySelectorAll('.wm-item').length>=5;})()`, 6000)) {
      throw new Error('菜单没渲染出来');
    }
    const dom = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      var cells=[].map.call(p.querySelectorAll('.wm-item .wm-emoji'),function(s){return s.textContent.trim();});
      var filled=cells.filter(function(t){return t.length>0;});
      var uniq={};filled.forEach(function(t){uniq[t]=1;});
      var els=[].map.call(p.querySelectorAll('.wm-item .wm-emoji'),function(s){
        var cs=getComputedStyle(s);return {fs:parseFloat(cs.fontSize),disp:cs.display};
      });
      return {items:p.querySelectorAll('.wm-item').length,picN:filled.length,uniqN:Object.keys(uniq).length,
        minFs:els.length?Math.min.apply(null,els.map(function(e){return e.fs;})):0,disp:els[0]&&els[0].disp};
    })()`);
    ok('一店十菜缩略图全渲染（emoji 字符）', dom && dom.items >= 10 && dom.picN >= 10, dom && JSON.stringify(dom));
    /* emoji 口径下不做「一店互异 ≥8」的硬判：面馆 10 道有 5 道面共用 🍜、
       粥铺 5 道粥共用 🥣，是专营店的正常现象（全站互异数由 C 段守 ≥40）。
       这里降到 ≥4：仍能抓出「渲染塌了全变同一个」的真回归。 */
    ok('一店缩略图互异 ≥ 4（抓渲染塌陷）', dom && dom.uniqN >= 4, dom && ('互异 ' + dom.uniqN));
    ok('emoji 位字号 ≥ 16px（看得清）', dom && dom.minFs >= 16, dom && ('最小字号 ' + dom.minFs));

    console.log('\n[E] 控制台');
    ok('无异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();

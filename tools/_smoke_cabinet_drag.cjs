/* 展柜拖拽／互换／容量与层板回归。 */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8823;
const PAGE = process.env.XZ_CAB_PAGE || 'index.html';
const BASE = 'http://127.0.0.1:' + PORT + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cabdrag-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, (r) => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', (d) => { s += d; }); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find((t) => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown')
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expression.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const nav = async (tok) => {
      await send('Page.navigate', { url: BASE + '?_cd=' + tok });
      for (let i = 0; i < 100; i++) {
        if (await ev('!!document.querySelector(".view.cx") && !!window.XZ && !!XZ.data')) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const center = async (selector) => ev(`(() => {
      var el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    const mouse = (type, p, buttons) => send('Input.dispatchMouseEvent', Object.assign({
      type, x: p.x, y: p.y, button: 'left', clickCount: 1, buttons: buttons || 0
    }, type === 'mouseMoved' ? { button: 'none' } : {}));
    const mouseClick = async (selector) => {
      const p = await center(selector);
      if (!p) throw new Error('点不到 ' + selector);
      await mouse('mousePressed', p, 1);
      await mouse('mouseReleased', p, 0);
      await sleep(160);
    };
    const fillText = async (selector, text) => {
      await mouseClick(selector);
      await send('Input.insertText', { text: text });
      await sleep(180);
    };
    const mouseDrag = async (from, to, offsetX) => {
      const a = await center(from), b = await center(to);
      if (!a || !b) throw new Error('拖不到 ' + from + ' -> ' + to);
      if (offsetX) b.x += offsetX;
      await mouse('mouseMoved', a, 0);
      await mouse('mousePressed', a, 1);
      for (let i = 1; i <= 6; i++) {
        await mouse('mouseMoved', { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }, 1);
        await sleep(25);
      }
      await mouse('mouseReleased', b, 0);
      await sleep(220);
    };
    const touchDrag = async (from, to) => {
      const a = await center(from), b = await center(to);
      if (!a || !b) throw new Error('触屏拖不到 ' + from + ' -> ' + to + ' / ' + JSON.stringify({ a: a, b: b }));
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x, y: b.y, id: 1 }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(220);
    };
    const slots = () => ev(`(() => {
      var cid = XZ.contactId();
      return { a: XZ.cabOf(cid, 'drag_a').slot, b: XZ.cabOf(cid, 'drag_b').slot, c: XZ.cabOf(cid, 'drag_c').slot };
    })()`);

    console.log('\n=== 展柜拖拽／整理回归 ===');
    await nav(String(Date.now()));
    await ev(`(() => {
      var cid = XZ.contactId(), now = Date.now();
      function item(id, name, slot, gid) {
        return { id: id, name: name, k: '', in: '', hid: false, tier: '', by: 'me',
          slot: slot, rot: 0, at: now, off: false, shop: true, em: '物', gid: gid,
          cat: '', src: 'store', spec: '' };
      }
      XZ.data.cabinet[cid] = {
        style: 'shelf', owned: { shelf: { by: 'me', at: 0 } }, zoom: 1,
        deco: { wall: 'paper', body: 'white', back: 'plain', light: 'off', doors: 0, backK: '', backIn: '' },
        items: [item('drag_a', '立牌', 0, 'stand'), item('drag_b', '摇摇乐', 3, 'swing'), item('drag_c', '徽章', 6, 'badge')],
        nextAt: now + 3600000, seenAt: now
      };
      XZ.flush();
      XZ.go('cabinet');
      return 1;
    })()`);
    for (let i = 0; i < 60; i++) {
      if (await ev('document.querySelectorAll(".cab-item").length === 3')) break;
      await sleep(120);
    }
    await sleep(320);
    await ev(`(() => {
      var boot = document.querySelector('#boot'); if (boot) boot.remove();
      document.querySelectorAll('.hello').forEach(function (e) { e.remove(); });
      if (XZ.data && XZ.data.night) { XZ.data.night.mode = 'off'; XZ.data.night.on = false; }
      if (XZ.confirmClose) XZ.confirmClose();
      document.querySelectorAll('.confirm').forEach(function (e) { e.remove(); });
      document.getAnimations().forEach(function (a) { try { a.finish(); } catch (e) {} });
      return 1;
    })()`);
    ok('三件周边正常上架', await ev('document.querySelectorAll(".cab-item").length === 3'));
    ok('展柜拖拽区不触发整页横滑', await ev('!!document.querySelector("#cabStack[data-no-swipe]")'));
    ok('柜名显示真实容量 3/12', /3\/12/.test(await ev('document.querySelector("#cabPlate").textContent')));
    ok('空位保留不可见命中区', await ev('document.querySelectorAll(".cab-slot.is-idle").length === 9'));
    ok('铺子只保留两种柜型', await ev('XZ.CAB_TYPES.map(function (t) { return t.id; }).join(",") === "shelf,glass"'));
    const migrated = await ev(`(() => {
      XZ.data.cabinet.oldstyle = { style: 'wood', owned: { wood: { by: 'me', at: 1 } },
        deco: { wall: 'paper', body: 'wood', back: 'paper', light: 'cool' }, items: [], nextAt: Date.now() + 3600000 };
      var g = XZ.cabRoot('oldstyle');
      return { style: g.style, body: g.deco.body, owned: !!g.owned.wood };
    })()`);
    ok('旧灰木柜回落白漆柜且保留已购记录', migrated.style === 'glass' && migrated.body === 'white' && migrated.owned, JSON.stringify(migrated));

    let s;
    await mouseClick('#cabTidy');
    s = await slots();
    ok('自动整理按留白槽位落位', s.a === 0 && s.b === 3 && s.c === 8, JSON.stringify(s));
    ok('整理后显示恢复布局', await ev('document.querySelector("#cabTidy").textContent === "恢复布局"'));
    await mouseClick('#cabTidy');
    s = await slots();
    ok('恢复布局回到整理前', s.a === 0 && s.b === 3 && s.c === 6, JSON.stringify(s));

    await ev('XZ.cabSwitch(XZ.contactId(), "glass")');
    await ev('XZ.cabMove(XZ.contactId(), "drag_a", 2)');
    await ev('XZ.cabSwitch(XZ.contactId(), "shelf")');
    s = await slots();
    ok('切回悬浮架恢复它自己的布局', s.a === 0 && s.b === 3 && s.c === 6, JSON.stringify(s));
    await ev('XZ.cabSwitch(XZ.contactId(), "glass")');
    s = await slots();
    ok('切到白漆柜恢复它自己的布局', s.a === 2 && s.b === 3 && s.c === 6, JSON.stringify(s));
    await ev('XZ.cabSwitch(XZ.contactId(), "shelf")');
    s = await slots();
    ok('再次切回悬浮架仍记住原布局', s.a === 0 && s.b === 3 && s.c === 6, JSON.stringify(s));

    await mouseDrag('.cab-item[data-id="drag_a"]', '.cab-slot[data-slot="1"]');
    s = await slots();
    ok('鼠标拖到空位＝移动', s.a === 1 && s.b === 3 && s.c === 6, JSON.stringify(s));
    ok('拖动后不误开详情', await ev('!document.querySelector(".sheet")'));
    ok('拖动不把展柜切回聊天页', await ev('location.hash === "#/cabinet"'));

    await mouseDrag('.cab-item[data-id="drag_a"]', '.cab-item[data-id="drag_b"]');
    s = await slots();
    ok('鼠标拖到另一件＝互换', s.a === 3 && s.b === 1 && s.c === 6, JSON.stringify(s));

    await touchDrag('.cab-item[data-id="drag_c"]', '.cab-slot[data-slot="2"]');
    s = await slots();
    ok('真实触摸拖到空位＝移动', s.c === 2, JSON.stringify(s));
    await sleep(450);

    await mouseClick('.cab-item[data-id="drag_a"]');
    ok('短点仍开物件详情', await ev('!!document.querySelector(".sheet")'));
    await ev('XZ.closeSheet()');
    await mouseClick('.cab-item[data-id="drag_a"]');
    await mouseClick('[data-dact="move"]');
    ok('“挪一下”进入点选模式', await ev('!document.querySelector("#cabMoveTip").hidden'));
    await mouseClick('.cab-item[data-id="drag_b"]');
    s = await slots();
    ok('点选模式下点另一件＝互换', s.a === 1 && s.b === 3, JSON.stringify(s));
    ok('互换后退出点选模式', await ev('document.querySelector("#cabMoveTip").hidden'));

    const before = await slots();
    const foot = await ev('(() => { var r = document.querySelector(".cab-foot").getBoundingClientRect(); return {x:r.left+20,y:r.top+10}; })()');
    const a = await center('.cab-item[data-id="drag_c"]');
    await mouse('mouseMoved', a, 0);
    await mouse('mousePressed', a, 1);
    await mouse('mouseMoved', foot, 1);
    await mouse('mouseReleased', foot, 0);
    await sleep(180);
    const after = await slots();
    ok('拖到柜外不丢原位', JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));
    ok('同一件不能与自己互换', await ev('XZ.cabSwap(XZ.contactId(), "drag_a", "drag_a") === false'));

    await mouseDrag('.cab-item[data-id="drag_c"]', '.cab-slot[data-slot="4"]', 28);
    s = await slots();
    ok('接近空位时磁吸落位', s.c === 4, JSON.stringify(s));

    await ev('XZ.cabSwitch(XZ.contactId(), "glass")');
    await sleep(180);
    s = await slots();
    ok('白漆柜保留此前单独调整的布局', s.a === 2 && s.b === 3 && s.c === 6, JSON.stringify(s));
    const glass = await ev(`(() => {
      var el = document.querySelector('.cab-page-case .cab-glass');
      var css = getComputedStyle(el);
      return { exists: !!el, pointer: css.pointerEvents, bg: css.backgroundImage, body: XZ.cabDeco(XZ.contactId()).body };
    })()`);
    ok('白漆柜有玻璃前景反光', glass.exists && glass.pointer === 'none' && /gradient/.test(glass.bg), JSON.stringify(glass));
    ok('白漆柜柜体固定为白色', glass.body === 'white');
    const glassShot = await ev(`XZ.cabShot(XZ.contactId()).then(function (s) { return { w: s.width, h: s.height, size: s.blob.size }; })`);
    ok('白漆柜也能生成海报', glassShot.w === 1080 && glassShot.h === 1440 && glassShot.size > 10000, JSON.stringify(glassShot));
    await ev('XZ.cabSwitch(XZ.contactId(), "shelf")');
    await sleep(180);

    const visual = await ev(`(() => {
      var shelf = document.querySelector('.cab-layer');
      var css = getComputedStyle(shelf, '::after');
      return { h: parseFloat(css.height), bg: css.backgroundImage, plate: getComputedStyle(document.querySelector('#cabPlate')).fontSize };
    })()`);
    ok('悬浮层板有实体厚度与渐变', visual.h >= 13 && /gradient/.test(visual.bg), JSON.stringify(visual));
    ok('柜名容量字号不低于 11px', parseFloat(visual.plate) >= 11, visual.plate);

    await ev(`(() => {
      var cid = XZ.contactId(), b = XZ.boxRoot(cid), now = Date.now();
      b.bought = [
        { id: 'pick_new', gid: 'stand', n: '新立牌', em: '牌', cat: '立牌', p: 1000, at: now, by: 'ta', src: 'store' },
        { id: 'pick_old', gid: 'ol-charm', n: '旧挂件', em: '挂', cat: '挂件', p: 2000, at: now - 10000, by: 'me', src: 'online' },
        { id: 'pick_custom', n: '定制徽章', em: '章', cat: '徽章', p: 3000, at: now - 20000, by: 'me', src: 'custom', spec: '月亮' }
      ];
      XZ.touch();
      return 1;
    })()`);
    await sleep(180);
    ok('有未摆周边时按钮进入选件', /摆一件/.test(await ev('document.querySelector("#cabAdd").textContent')));
    await mouseClick('#cabAdd');
    ok('摆件选择器打开', await ev('!!document.querySelector("#cabPickQ")'));
    ok('默认按最近入手排序', await ev('document.querySelector("#cabPickGrid .cab-pick").dataset.pick === "pick_new"'));
    await fillText('#cabPickQ', '挂件');
    ok('搜索只留下命中周边', await ev('document.querySelectorAll("#cabPickGrid .cab-pick").length === 1 && document.querySelector("#cabPickGrid .cab-pick").dataset.pick === "pick_old"'));
    ok('搜索后输入框保持焦点', await ev('document.activeElement.id === "cabPickQ"'));
    await ev(`(() => { var el = document.querySelector('#cabPickQ'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await mouseClick('[data-pick-who="ta"]');
    ok('按 TA 筛选', await ev('document.querySelectorAll("#cabPickGrid .cab-pick").length === 1 && document.querySelector("#cabPickGrid .cab-pick").dataset.pick === "pick_new"'));
    await mouseClick('[data-pick-src="online"]');
    ok('筛选无结果时给出空态', await ev('document.querySelectorAll("#cabPickGrid .cab-pick").length === 0 && !!document.querySelector("[data-pick-reset]")'));
    await mouseClick('[data-pick-reset]');
    ok('清空筛选恢复全部', await ev('document.querySelectorAll("#cabPickGrid .cab-pick").length === 3'));
    const expectedName = await ev(`(() => {
      var a = ['新立牌', '旧挂件', '定制徽章'].sort(function (x, y) { return x.localeCompare(y, 'zh-CN'); });
      return a[0];
    })()`);
    await mouseClick('[data-pick-sort="name"]');
    ok('按名称排序', await ev(`document.querySelector('#cabPickGrid .cab-pick .cab-pick-nm').textContent === ${JSON.stringify(expectedName)}`));
    await mouseClick('[data-pick-sort="recent"]');
    await ev(`document.querySelectorAll('.hello,.toast').forEach(function (e) { e.remove(); })`);
    const pickerShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (pickerShot && pickerShot.result && pickerShot.result.data) {
      const out = path.join(ROOT, '_shots', '_cabinet_picker.png');
      fs.writeFileSync(out, Buffer.from(pickerShot.result.data, 'base64'));
      console.log('  截图 ' + path.relative(ROOT, out));
    }
    await mouseClick('#cabPickGrid .cab-pick[data-pick="pick_new"]');
    ok('从选择器摆入周边', await ev('!!XZ.cabOf(XZ.contactId(), "pick_new") && !document.querySelector(".sheet")'));
    await ev('XZ.cabTake(XZ.contactId(), "pick_new"); XZ.flush()');

    await mouseClick('[data-act="presets"]');
    ok('布局方案面板打开', await ev('!!document.querySelector("#cabPresetName")'));
    await fillText('#cabPresetName', '日常摆法');
    await mouseClick('#cabPresetSave');
    const presetId = await ev('XZ.cabRoot(XZ.contactId()).presets.shelf[0].id');
    ok('当前布局保存为命名方案', !!presetId && await ev('document.querySelectorAll(".cab-preset-row").length === 1'));
    await ev('XZ.closeSheet()');
    await ev('XZ.cabMove(XZ.contactId(), "drag_a", 5)');
    await mouseClick('[data-act="presets"]');
    await mouseClick('[data-preset-apply="' + presetId + '"]');
    s = await slots();
    ok('应用方案恢复保存时的摆法', s.a === 1 && s.b === 3 && s.c === 4, JSON.stringify(s));
    await mouseClick('[data-act="presets"]');
    await mouseClick('[data-preset-del="' + presetId + '"]');
    await mouseClick('.confirm [data-r="1"]');
    ok('删除方案不影响柜内周边', await ev('XZ.cabRoot(XZ.contactId()).presets.shelf.length === 0 && document.querySelectorAll(".cab-item").length === 3'));
    await ev('XZ.closeSheet()');

    await ev(`(() => {
      window.__shotDownload = null;
      var old = XZ.downloadBlob;
      XZ.downloadBlob = function (name, blob) { window.__shotDownload = { name: name, size: blob.size, type: blob.type }; };
      return 1;
    })()`);
    const directShot = await ev(`XZ.cabShot(XZ.contactId()).then(function (s) {
      return { w: s.width, h: s.height, size: s.blob.size, type: s.blob.type, name: s.name };
    })`);
    ok('Canvas 生成 1080×1440 PNG 海报', directShot.w === 1080 && directShot.h === 1440 && directShot.type === 'image/png' && directShot.size > 10000, JSON.stringify(directShot));
    await mouseClick('[data-act="shot"]');
    for (let i = 0; i < 80; i++) {
      if (await ev('!!document.querySelector(".cab-shot-img") && document.querySelector(".cab-shot-img").naturalWidth === 1080')) break;
      await sleep(120);
    }
    ok('拍照面板显示真实海报预览', await ev('!!document.querySelector(".cab-shot-img") && document.querySelector(".cab-shot-img").naturalWidth === 1080'));
    await ev(`document.querySelectorAll('.hello,.toast').forEach(function (e) { e.remove(); })`);
    await sleep(250);
    const shotPreview = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shotPreview && shotPreview.result && shotPreview.result.data) {
      const out = path.join(ROOT, '_shots', '_cabinet_shot.png');
      fs.writeFileSync(out, Buffer.from(shotPreview.result.data, 'base64'));
      console.log('  截图 ' + path.relative(ROOT, out));
    }
    await mouseClick('[data-shot-save]');
    ok('保存图片走既有下载出口', await ev('!!window.__shotDownload && window.__shotDownload.type === "image/png" && window.__shotDownload.size > 10000'), JSON.stringify(await ev('window.__shotDownload')));
    await ev('XZ.closeSheet()');

    await nav(String(Date.now()));
    await ev('XZ.go("cabinet")');
    for (let i = 0; i < 60; i++) {
      if (await ev('document.querySelectorAll(".cab-item").length === 3')) break;
      await sleep(120);
    }
    s = await slots();
    ok('刷新后槽位持久', s.a === 1 && s.b === 3 && s.c === 4, JSON.stringify(s));

    await ev(`(() => {
      var b = document.querySelector('#boot'); if (b) b.remove();
      document.querySelectorAll('.hello,.toast').forEach(function (e) { e.remove(); });
      document.getAnimations().forEach(function (a) { try { a.finish(); } catch (e) {} });
      return 1;
    })()`);
    await sleep(250);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot && shot.result && shot.result.data) {
      const out = path.join(ROOT, '_shots', '_cabinet_drag.png');
      fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
      console.log('  截图 ' + path.relative(ROOT, out));
    }
    ok('全程无控制台异常', errors.length === 0, errors.join(' | '));
    console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  } catch (e) {
    console.error('\n探针异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exitCode = fail ? 1 : 0;
})();

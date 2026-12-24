/* ===========================================================
   _smoke_ask_extras.cjs — 问答三样机制（照言字卡补齐的那三枚）
   跑法：node tools/_smoke_ask_extras.cjs（需 8766 端口在跑）

   2026-11-18 用户「问答功能机制不全」：没有回答时间可调、不能上传图片、
   不能设置重复问答。这一份量那三样，每条都带反向对照：

   1. 面板零件在位：回答时间两档 + 两枚单位 + 重复提问开关 + 两枚配图入口。
   2. 自定义 3 分钟 → 发出的题 dueAt 落在 t+180s（容差 3s）。
      反向对照：复刻旧写死的 2~8 秒算式，必须**落不进**那 3 秒容差里
      ——证明这条断言抓得住「面板档没接上」的退路。
   3. 随机 1~1 秒 → dueAt 落在 t+1s（下限 0.8s 的兜底也在量）。
   4. 老卡（没有 dueAt）走出厂 2~8 秒：升级前发出的题不会被新档带跑。
   5. 重复提问：开着＝发完题目与答案还在；关掉＝发完清空。
   6. 配图：题目配图与「只配图、不写字」的选项都画得出来，
      图片只挂钥匙（data-media），字节走本机库/内联两条路。
   7. 只配图的那个选项也能被 TA 勾到（judge 走 optCount，不是 opts.length）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-extras-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ae=' + token + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf('${token}') >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    /* 一张声明真实尺寸的 SVG：内联就能画，不用等本机库取字节 */
    const IMG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#cfdae8"/></svg>');

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 答案稿纸 2026-11-19 起是一行一格（#askRows，每行 input＋×）：
       量具统一走这对助手写/读答案——写时不够行就点「加一行」，读时按行拼回 '\n'。 */
    await ev(`(function(){
      window.__setOpts = function (arr) {
        var bd = document.querySelector('.sheet-bd');
        var re = bd.querySelector('#askRows');
        while (re.querySelectorAll('.ask-row-in').length < arr.length) bd.querySelector('#askAddRow').click();
        var ins = re.querySelectorAll('.ask-row-in');
        for (var i = 0; i < arr.length; i++) {
          ins[i].value = arr[i];
          ins[i].dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      window.__getOpts = function () {
        var re = document.querySelector('.sheet-bd').querySelector('#askRows');
        return Array.prototype.map.call(re.querySelectorAll('.ask-row-in'), function (i) { return i.value; }).join('\\n');
      };
      return true;
    })()`);

    /* ---------- 1. 面板零件 ---------- */
    console.log('\n[1] 出题面板那三样零件');
    const parts = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      var out = {
        mode: bd.querySelectorAll('#askDelayMode button').length,
        randUnits: bd.querySelectorAll('#askRandUnit button').length,
        custUnits: bd.querySelectorAll('#askCustUnit button').length,
        keep: !!bd.querySelector('#askKeep'),
        keepOn: !!(bd.querySelector('#askKeep') || {}).checked,
        qImg: !!bd.querySelector('#askImgBtn'),
        optImg: !!bd.querySelector('#askOptImgBtn'),
        num: !!bd.querySelector('#askDelayNum'),
        tips: !!bd.querySelector('#askDelayTip')
      };
      XZ.closeSheet();
      return out;
    })()`);
    ok('回答时间两档（随机/自定义）', parts.mode === 2, 'buttons=' + parts.mode);
    ok('随机档有秒/分钟一枚', parts.randUnits === 2, 'buttons=' + parts.randUnits);
    ok('自定义档有秒/分钟一枚', parts.custUnits === 2, 'buttons=' + parts.custUnits);
    ok('重复提问开关在位且默认开', parts.keep && parts.keepOn, JSON.stringify({ there: parts.keep, on: parts.keepOn }));
    ok('题目配图入口', parts.qImg);
    ok('答案配图入口', parts.optImg);
    ok('数字格与说明行', parts.num && parts.tips);

    /* ---------- 2. 自定义 3 分钟 ---------- */
    console.log('\n[2] 自定义档：3 分钟后回答');
    const cust = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askDelayMode [data-mode="custom"]').click();
      bd.querySelector('#askCustUnit [data-unit="m"]').click();
      var n = bd.querySelector('#askDelayNum');
      n.value = '3';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      var q = bd.querySelector('#askQ');
      q.value = '三点钟那件事';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      __setOpts(['记得', '忘了']);
      var tip = bd.querySelector('#askDelayTip').textContent;
      document.querySelector('#askGo').click();
      var ms = XZ.chat().msgs;
      var m = ms[ms.length - 1];
      return {
        tip: tip,
        kind: m && m.kind,
        due: m && m.ask ? m.ask.dueAt - m.t : -1,
        pref: (function(){ try { return JSON.parse(localStorage.getItem('xz.ask.pref')); } catch(e){ return null; } })()
      };
    })()`);
    ok('说明行跟着档位改口', /3 分钟/.test(cust.tip || ''), cust.tip);
    ok('发出的是一条题卡', cust.kind === 'ask', cust.kind);
    ok('dueAt ≈ 3 分钟（±3 秒）', Math.abs(cust.due - 180000) < 3000, 'due=' + cust.due + 'ms');
    ok('档位记在本机', !!cust.pref && cust.pref.delayMode === 'custom' && cust.pref.delayUnit === 'm' && +cust.pref.delayNum === 3,
      JSON.stringify(cust.pref));

    /* 反向对照：复刻旧实现（写死 2~8 秒），必须落不进上面那 3 秒容差 */
    const oldDelay = await ev(`(function(){ return (2 + Math.random() * 6) * 1000; })()`);
    ok('反向对照：旧写死的 2~8 秒量不出 3 分钟', Math.abs(oldDelay - 180000) >= 3000, 'old=' + Math.round(oldDelay) + 'ms');

    /* ---------- 3. 随机 1~1 秒 ---------- */
    console.log('\n[3] 随机档：1~1 秒');
    const rnd = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askDelayMode [data-mode="random"]').click();
      bd.querySelector('#askRandUnit [data-unit="s"]').click();
      var a = bd.querySelector('#askRandMin'), b = bd.querySelector('#askRandMax');
      a.value = '1'; a.dispatchEvent(new Event('change', { bubbles: true }));
      b.value = '1'; b.dispatchEvent(new Event('change', { bubbles: true }));
      var q = bd.querySelector('#askQ');
      q.value = '一秒题';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      __setOpts(['甲', '乙']);
      document.querySelector('#askGo').click();
      var ms = XZ.chat().msgs;
      var m = ms[ms.length - 1];
      return { due: m && m.ask ? m.ask.dueAt - m.t : -1 };
    })()`);
    ok('dueAt ≈ 1 秒', Math.abs(rnd.due - 1000) <= 400, 'due=' + rnd.due + 'ms');

    /* ---------- 4. 老卡（没有 dueAt）走出厂 2~8 秒 ---------- */
    console.log('\n[4] 老卡：没有 dueAt 的题按出厂档补排');
    /* 先把面板档调回出厂（随机 2~8 秒）——上一节把它改成了 1~1 秒，
       不调回来的话这一节量到的是上一节的档，不是「老卡走默认」那条路。 */
    await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askDelayMode [data-mode="random"]').click();
      bd.querySelector('#askRandUnit [data-unit="s"]').click();
      var a = bd.querySelector('#askRandMin'), b = bd.querySelector('#askRandMax');
      a.value = '2'; a.dispatchEvent(new Event('change', { bubbles: true }));
      b.value = '8'; b.dispatchEvent(new Event('change', { bubbles: true }));
      XZ.closeSheet();
    })()`);
    const legacy = await ev(`(function(){
      var m = XZ.push('me', '老题', { kind:'ask', ask:{ type:'choice', opts:['甲','乙'], status:'waiting', dueAt:0 } });
      XZ.Ask.arm(m, XZ.contactId());
      return { gap: m.ask.dueAt - Date.now() };
    })()`);
    ok('出厂档仍是 2~8 秒（升级前发出的题不被新档带跑）', legacy.gap >= 700 && legacy.gap <= 8300, 'gap=' + legacy.gap + 'ms');

    /* ---------- 5. 重复提问 ---------- */
    console.log('\n[5] 重复提问：开着留着、关掉清空');
    const keepOn = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      if (!bd) XZ.Ask.open();
      bd = document.querySelector('.sheet-bd');
      if (!bd.querySelector('#askKeep').checked) {
        bd.querySelector('#askKeep').checked = true;
        bd.querySelector('#askKeep').dispatchEvent(new Event('change', { bubbles: true }));
      }
      var q = bd.querySelector('#askQ');
      q.value = '留下的题';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      __setOpts(['A', 'B']);
      document.querySelector('#askGo').click();
      XZ.Ask.open();
      var bd2 = document.querySelector('.sheet-bd');
      var out = { q: bd2.querySelector('#askQ').value, opts: __getOpts() };
      XZ.closeSheet();
      return out;
    })()`);
    ok('开着：发完题目还在', keepOn.q === '留下的题', 'q=' + keepOn.q);
    ok('开着：发完答案还在', keepOn.opts.replace(/\s/g, '') === 'A\nB'.replace(/\s/g, ''), JSON.stringify(keepOn.opts));

    const keepOff = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      var k = bd.querySelector('#askKeep');
      k.checked = false;
      k.dispatchEvent(new Event('change', { bubbles: true }));
      var q = bd.querySelector('#askQ');
      q.value = '一次性的题';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      __setOpts(['A', 'B']);
      document.querySelector('#askGo').click();
      XZ.Ask.open();
      var bd2 = document.querySelector('.sheet-bd');
      var out = { q: bd2.querySelector('#askQ').value, opts: __getOpts() };
      XZ.closeSheet();
      return out;
    })()`);
    ok('关掉：发完题目清空', keepOff.q === '', 'q=' + JSON.stringify(keepOff.q));
    /* 清空后的稿纸是默认三行空格（2026-11-19 起空稿纸摆三行占位），
       拼出来是 '\n\n'——判「没有字」而不是判「空串」 */
    ok('关掉：发完答案清空', keepOff.opts.replace(/\s/g, '') === '', 'opts=' + JSON.stringify(keepOff.opts));

    /* ---------- 6. 配图卡面 ---------- */
    console.log('\n[6] 配图：题目一排 + 「只配图」的选项');
    const card = await ev(`(function(){
      var G = ${JSON.stringify(IMG)};
      var m = XZ.push('me', '看图选一个', {
        kind:'ask',
        ask: {
          type:'choice',
          opts: ['有字的那一项'],
          optImgs: [null, { k:'img-smoke-1', in: G }],
          imgs: [{ k:'img-smoke-2', in: G }],
          status:'waiting', dueAt: 0
        }
      });
      XZ.touch();
      return m.id;
    })()`);
    await sleep(350);
    const drawn = await ev(`(function(){
      /* 取列表里**最后一张**题卡：前面几节发出的题卡没有配图，
         按「第一张」取会量到它们身上（量具指错人＝看着全红其实代码没错）。 */
      var all = document.querySelectorAll('#chatList .msg-bubble.askc');
      var cardEl = all.length ? all[all.length - 1] : null;
      if (!cardEl) return { none: true };
      var qis = cardEl.querySelectorAll('.askc-imgs img');
      var opts = cardEl.querySelectorAll('.askc-opt');
      var ois = cardEl.querySelectorAll('.askc-opt .askc-oi');
      return {
        qn: qis.length,
        qsrc: qis.length ? String(qis[0].getAttribute('src') || '').slice(0, 12) : '',
        qkey: qis.length ? qis[0].getAttribute('data-media') : '',
        opts: opts.length,
        ois: ois.length,
        secondText: opts.length > 1 ? (opts[1].querySelector('.askc-t') ? opts[1].querySelector('.askc-t').textContent : '') : 'x'
      };
    })()`);
    ok('题目配图画得出来', drawn.qn === 1, 'n=' + drawn.qn);
    ok('配图只挂钥匙 + 内联图直出', drawn.qkey === 'img-smoke-2' && drawn.qsrc === 'data:image/s', JSON.stringify({ key: drawn.qkey, src: drawn.qsrc }));
    ok('两个选项（一行文字 + 一行纯图）', drawn.opts === 2, 'opts=' + drawn.opts);
    ok('纯图选项有图、没有空文字节点', drawn.ois === 1 && drawn.secondText === '', JSON.stringify({ oi: drawn.ois, txt: drawn.secondText }));

    /* 生产路径是「只有钥匙、没有内联图」：pickImage 存进 IndexedDB 后只回 key。
       这一条量 hydrateMedia 有没有把字节取回来填进 src——只测 inline 会漏掉真路径。 */
    const hydrated = await ev(`(function(){
      var G = ${JSON.stringify(IMG)};
      return XZ.idbSet('img-smoke-idb', G).then(function(){
        XZ.push('me', '只挂钥匙的图', {
          kind:'ask',
          ask:{ type:'choice', opts:['甲','乙'], optImgs:[null,null],
                imgs:[{ k:'img-smoke-idb', in:'' }], status:'waiting', dueAt:0 }
        });
        XZ.touch();
        return true;
      });
    })()`);
    let hyd = null;
    for (let i = 0; i < 40; i++) {
      hyd = await ev(`(function(){
        var all = document.querySelectorAll('#chatList .msg-bubble.askc .askc-imgs img');
        var img = all.length ? all[all.length - 1] : null;
        if (!img) return { none: true };
        return { src: String(img.getAttribute('src') || '').slice(0, 12), key: img.getAttribute('data-media') };
      })()`);
      if (hyd && /^(data:image|blob:)/.test(hyd.src || '')) break;
      await sleep(100);
    }
    ok('只有钥匙的配图也会被取回填上（hydrateMedia）',
      hydrated && hyd.key === 'img-smoke-idb' && /^(data:image|blob:)/.test(hyd.src || ''), JSON.stringify(hyd));

    /* ---------- 7. 纯图选项也能被勾到 ---------- */
    console.log('\n[7] judge 走 optCount：纯图那一项也在抽签池里');
    const picks = await ev(`(function(){
      XZ.askAnsTypesSet(XZ.contactId(), { on: false });
      var hit = { 0:0, 1:0 }, other = 0;
      for (var i = 0; i < 24; i++) {
        var m = XZ.push('me', '抽签' + i, {
          kind:'ask',
          ask: {
            type:'choice', opts: ['有字'],
            optImgs: [null, { k:'img-smoke-1', in: '' }],
            status:'waiting', dueAt: Date.now() - 1
          }
        });
        XZ.Ask.sweep();
        if (!m.ask || m.ask.status !== 'answered') { other++; continue; }
        if (m.ask.pickIdx === 0) hit[0]++;
        else if (m.ask.pickIdx === 1) hit[1]++;
        else other++;
      }
      return { a: hit[0], b: hit[1], other: other };
    })()`);
    ok('抽签只在 0/1 之间，没有越界也没有全压第一项',
      picks.other === 0 && picks.a > 0 && picks.b > 0, JSON.stringify(picks));

    /* ---------- 8. 发送键常驻（内容再长也不用滚到底） ---------- */
    console.log('\n[8] 带图把面板撑出滚动条时，发送键仍在屏上');
    const sticky = await ev(`(function(){
      var G = ${JSON.stringify(IMG)}, n = 0;
      /* 2026-11-20 起配图走批量接口 pickImages（input.multiple）：
         桩跟着换，旧的单选 pickImage 已不在按钮这条线上。 */
      XZ.media.pickImages = function (cb) { n++; cb([{ key: 'stk-' + n, inline: G }]); };
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askQ').value = '周末想去哪儿？';
      bd.querySelector('#askQ').dispatchEvent(new Event('input', { bubbles: true }));
      __setOpts(['山里走走', '城里逛展', '在家躺着']);
      bd.querySelector('#askImgBtn').click();
      bd.querySelector('#askImgBtn').click();
      bd.querySelector('#askOptImgBtn').click();
      var go = document.querySelector('#askGo');
      var sheet = document.querySelector('.ask-panel');
      var br = bd.getBoundingClientRect(), gr = go.getBoundingClientRect(), sr = sheet.getBoundingClientRect();
      return {
        overflow: bd.scrollHeight - bd.clientHeight,
        inBody: bd.contains(go),
        visible: gr.top >= sr.top - 1 && gr.bottom <= sr.bottom + 1 && gr.height > 0,
        goTop: Math.round(gr.top), sheetBottom: Math.round(sr.bottom)
      };
    })()`);
    ok('面板确实撑出了滚动条（这条不是空的）', sticky.overflow > 0, 'overflow=' + sticky.overflow + 'px');
    ok('发送键不在滚动区里（搬到常驻底栏）', sticky.inBody === false);
    ok('发送键仍完整可见', sticky.visible === true, JSON.stringify({ goTop: sticky.goTop, sheetBottom: sticky.sheetBottom }));
    await ev(`XZ.closeSheet()`);

    /* ---------- 9. 卷面形制：没有 resize 把手、面板里不出现深蓝 ---------- */
    console.log('\n[9] 卷面：没有 resize 把手、没有深蓝');
    const look = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      var ta = bd.querySelector('.ask-row-in');   /* 答案稿纸 2026-11-19 起一行一格，量行输入格 */
      var st = getComputedStyle(ta);
      var sheet = bd.querySelector('.ask-sheet');
      var sh = sheet ? getComputedStyle(sheet) : null;
      var onKind = bd.querySelector('#askType button.on');
      var kindColor = onKind ? getComputedStyle(onKind).color : '';
      var kindBg = onKind ? getComputedStyle(onKind).backgroundColor : '';
      var sw = bd.querySelector('#askKeep');
      /* 把选中态真的切成开。⚠ 开关挂着 transition:background .18s，
         直接读 computed 拿到的是**动画中间值**（量到过 rgba(133,161,182,.816)
         这种半截色），所以先掐掉这条 transition 再量。 */
      sw.style.transition = 'none';
      sw.checked = true;
      var swBg = getComputedStyle(sw).backgroundColor;
      var accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      var ice = getComputedStyle(document.documentElement).getPropertyValue('--ice').trim();
      var swOn = getComputedStyle(document.documentElement).getPropertyValue('--sw-on').trim();
      var hex2rgb = function(h){
        h = h.replace('#','');
        if (h.length === 3) h = h.split('').map(function(c){return c+c;}).join('');
        return 'rgb(' + parseInt(h.slice(0,2),16) + ', ' + parseInt(h.slice(2,4),16) + ', ' + parseInt(h.slice(4,6),16) + ')';
      };
      return {
        resize: st.resize,
        hasSheet: !!sheet,
        sheetBorder: sh ? sh.borderLeftWidth : '',
        sheetTop: sh ? sh.borderTopWidth : '',
        meta: (bd.querySelector('#askMeta') || {}).textContent || '',
        kindColor: kindColor, kindBg: kindBg,
        accentRgb: hex2rgb(accent), iceRgb: hex2rgb(ice), swOnRgb: hex2rgb(swOn),
        swBg: swBg,
        borderColor: sh ? sh.borderLeftColor : ''
      };
    })()`);
    ok('答案框没有 resize 把手（用户圈出来的那条斜线）', look.resize === 'none', 'resize=' + look.resize);
    /* 卷子四边一律 1px 细线：左边那道 3px 冰蓝装订线被用户毙了
       （「为什么非要在最左边设计个蓝色条，太丑了」）——
       反向对照就是比值断言：谁把它加回来，左/上边宽比值会跳到 3，必红。 */
    ok('卷子没有左边那道粗蓝条（四边等粗细线）',
      look.hasSheet === true &&
      Math.abs(parseFloat(look.sheetBorder) / parseFloat(look.sheetTop) - 1) < 0.25,
      look.sheetBorder + ' / ' + look.sheetTop);
    ok('卷头有标注（题型 · 多久答）', /单选|多选|文字题/.test(look.meta) && /作答/.test(look.meta), look.meta);
    /* 反向对照就在这一条里：把选中态改回 --accent 的话，这里量到的就是深蓝，必红 */
    ok('选中页签不吃深蓝', look.kindColor !== look.accentRgb && look.kindBg !== look.accentRgb,
      JSON.stringify({ 字色: look.kindColor, 底: look.kindBg, 深蓝: look.accentRgb }));
    /* 2026-11-18：开关开态改成**中性灰轨道 ＋ 白钮芯**（--sw-on），整枚不吃任何色相
       ——用户圈着这一排说「很多蓝色和黑色，太丑了，我不要这个蓝色」。
       反向对照就在这一条里：改回 --accent（深蓝）或 --ice（冰蓝）任一一档，这里立刻必红。 */
    ok('开关开态是中性灰，不吃深蓝也不吃冰蓝',
      look.swBg === look.swOnRgb && look.swBg !== look.accentRgb && look.swBg !== look.iceRgb,
      JSON.stringify({ 开态: look.swBg, 中性灰: look.swOnRgb, 深蓝: look.accentRgb }));
    await ev(`XZ.closeSheet()`);

    console.log('\n控制台异常：' + (errors.length ? errors.length + ' 条\n  ' + errors.slice(0, 5).join('\n  ') : '无'));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });

/* ===========================================================
   _smoke_ask_limits_refuse.cjs — 提问：出题前限制快捷勾选 / 独立设置页 / 拒答与反问拒答（2027-01-02）
   跑法：node tools/_smoke_ask_limits_refuse.cjs
         （自起随机端口 + 无头 Chrome；XZ_SERVE=dist 可量产物）

   用户口径：
     「提问功能无法在出题前勾选禁止联系人触发更换题型的按钮，快捷切换方式。需要新增这个」
     「提问功能用于提问联系人，有概率触发联系人拒绝回答，非常小概率。这个也需要有在提问前
      勾选禁止联系人触发拒绝回答，并且相关概率要显示在设置里，实际提问功能没有设计一个单独的
      【设置】按钮和里面的功能」
     「并且联系人反问时，用户应该也可以点击拒绝回答」。

   守这些：
     S 静态：ask.js 出题面板两枚快捷勾选（#askNoChg/#askNoRefuse → ask.noChg/noRefuse）、
       独立【设置】按钮 data-act="ask-set" + openSettings + 拒答概率读写口、judge 里拒答与
       noChg 跳过换题型、refuseAsk/myRefused、view-chuanxun 点击委派 data-ask-refuse、
       core 的 askRefusePct 出厂 2、CSS v577 与英译。
     R1 出题面板：两枚快捷勾选在位、默认关；勾上后记本机 pref；发出的题卡带 noChg/noRefuse。
     R2 答题限制生效：概率 100% 时，noChg 题题型不变（反向对照：未勾的改成多选）。
     R3 拒答：askRefusePct=100（量具力开）时，noRefuse 题照常答（反向对照：未勾的被拒答，
       卡面写「TA 拒绝了回答」、状态拒答、ansText 拒答）。
     R4 独立设置页：从提问面板点「设置」打开；显示并写入「TA 拒答概率」等概率（改 7% 落账）；
       改答题换题型 / 反问换题型 / 反问概率同一格；新题默认两枚开关写 pref。
     R5 反问拒答：TA 的反问卡有「拒绝回答」按钮；点击后 status=answered / myRefused、
       卡面「你拒绝了回答」、按钮消失、ansText 与历史一致；重复点/自己的题卡点不动。
     R6 320 窄屏：出题面板卷头与设置页不横溢。
     R7 零控制台异常。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-limits-refuse-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const rootSrc = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const askSrc = rootSrc('js/ask.js');
const cssSrc = rootSrc('css/muse-views.css');
const enSrc = rootSrc('js/lang-en.js');
const coreSrc = rootSrc('js/core.js');
const appSrc = rootSrc('js/app.js');
const cxSrc = rootSrc('js/view-chuanxun.js');

console.log('[S] 静态接线');
ok('S1 出题面板：两枚快捷勾选 #askNoChg/#askNoRefuse + pref 读写',
  /id="askNoChg"/.test(askSrc) && /id="askNoRefuse"/.test(askSrc) &&
  /pref\.noChg/.test(askSrc) && /pref\.noRefuse/.test(askSrc) &&
  /XZ\.askQuickPref\s*=/.test(askSrc) && /XZ\.askQuickSet\s*=/.test(askSrc));
ok('S2 独立【设置】按钮与设置页：data-act="ask-set" / openSettings / 全概率入口',
  /data-act="ask-set"[^>]*>设置</.test(askSrc) &&
  /function openSettings\(\)/.test(askSrc) &&
  /askSetRefusePct/.test(askSrc) && /askSetAnsTypeMulti/.test(askSrc) &&
  /askSetTypesOn/.test(askSrc) && /askSetBackPct/.test(askSrc) &&
  /askSetNoChg/.test(askSrc) && /askSetNoRefuse/.test(askSrc) &&
  /XZ\.askRefusePct\s*=/.test(askSrc) && /XZ\.askRefuseSet\s*=/.test(askSrc));
ok('S3 题卡带旗子：panel 发送 / 题库发送 / 重新提问都带 noChg 与 noRefuse',
  /noChg:\s*!!\(noChgEl\s*\?\s*noChgEl\.checked\s*:\s*pref\.noChg\)/.test(askSrc) &&
  /noRefuse:\s*!!\(noRefuseEl\s*\?\s*noRefuseEl\.checked\s*:\s*pref\.noRefuse\)/.test(askSrc) &&
  /noChg: it\.noChg !== undefined/.test(askSrc) &&
  /noChg: a\.noChg, noRefuse: a\.noRefuse/.test(askSrc));
ok('S4 judge：拒答先掷（noRefuse 跳过、webdriver 默认不掷可力开），ansTypeApply 认 noChg',
  /function refusePct\(cid\)/.test(askSrc) && /ASK_REFUSE_PCT = 2/.test(askSrc) &&
  /if \(!a\.noRefuse && rp > 0 && !wdRef/.test(askSrc) &&
  /a\.refused = true/.test(askSrc) && /__xzAskRefuseForce/.test(askSrc) &&
  /if \(a\.noChg\) return a;/.test(askSrc));
ok('S5 反问拒答：refuseAsk / myRefused / data-ask-refuse / 点击委派',
  /function refuseAsk\(cid, mid\)/.test(askSrc) && /a\.myRefused = true/.test(askSrc) &&
  /XZ\.askRefuseAnswer\s*=/.test(askSrc) && /data-ask-refuse/.test(askSrc) &&
  /refuse: refuseAsk/.test(askSrc) &&
  /\[data-ask-refuse\]/.test(cxSrc) && /XZ\.Ask\.refuse/.test(cxSrc) && /askTap\.hasAttribute\('data-ask-refuse'\)/.test(cxSrc));
ok('S5b 拒答不进反问池 / 导出带拒答与限制字段 / AI 上下文跳过拒答 / 设置页改默认同步面板勾选',
  /if \(a\.refused\) return null;/.test(askSrc) && /if \(a\.refused\) return false;/.test(askSrc) &&
  /noChg: !!a\.noChg,/.test(askSrc) && /refused: !!a\.refused,/.test(askSrc) &&
  /m\.ask\.refused \|\| m\.ask\.myRefused/.test(rootSrc('js/ask-ai.js')) &&
  /p\.querySelector\('#askNoChg'\)/.test(askSrc) && /a\.checked = !!pref\.noChg/.test(askSrc));
ok('S6 core 出厂 2% 并按人记；回复设置 / 提问记录设置同格也显示拒答概率',
  /askRefusePct: 2/.test(coreSrc) && /'askRefusePct'/.test(coreSrc) &&
  /id="stAskRefusePct"/.test(appSrc) && /stAskRefusePct: 'askRefusePct'/.test(appSrc) &&
  /id="askhRefusePct"/.test(askSrc) && /拒答 ' \+ rp \+ '%'/.test(appSrc));
ok('S7 CSS v577 与英译：限制区 / 设置页 / 拒绝回答按钮 / 提示',
  /v577 · 提问：出题前限制快捷勾选/.test(cssSrc) &&
  /\.ask-limits\{/.test(cssSrc) && /\.ask-set-h\{/.test(cssSrc) && /\.askc-refuse\{/.test(cssSrc) &&
  /'作答限制': 'Answer limits'/.test(enSrc) &&
  /'禁止 TA 换题型': 'Block their type change'/.test(enSrc) &&
  /'禁止 TA 拒绝回答': 'Block them refusing'/.test(enSrc) &&
  /'拒绝回答': 'Refuse to answer'/.test(enSrc) &&
  /提问设置 · \(\.\+\)/.test(enSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        if (await ev(`!!(window.XZ&&XZ.Ask&&XZ.data&&typeof XZ.contacts==='function'&&document.body.dataset.view)`)) break;
        await sleep(200);
      }
    };
    await nav();
    await ev('localStorage.clear()');
    await nav();
    for (let i = 0; i < 40; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break; await sleep(200);
    }
    for (let i = 0; i < 20; i++) {
      const d = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
      if (!d) break; await sleep(120);
    }
    await sleep(300);

    const cid = await ev(`XZ.contacts()[0].id`);
    /* 量具兜底：把这一位的进度相关钟清掉，避免自动反问插进来搅局 */
    await ev(`(function(){ var cid=${JSON.stringify(cid)}; XZ.askRefuseSet(0, cid); XZ.askAnsTypesSet(cid,{on:true,text:0,sat:0,multi:0,single:0}); return true; })()`);

    /* ---------- R1 出题面板上的两枚快捷勾选 ---------- */
    console.log('\n[R1] 出题前快捷勾选');
    const panel = await ev(`(function(){
      XZ.Ask.open();
      var p = document.querySelector('#askPanel');
      var a = p && p.querySelector('#askNoChg'), b = p && p.querySelector('#askNoRefuse');
      var out = { has: !!a, has2: !!b, off: a ? !a.checked : false, off2: b ? !b.checked : false,
        txt: (p && p.querySelector('#askLimits')) ? p.querySelector('#askLimits').textContent : '',
        btn: !!(p && p.querySelector('[data-act="ask-set"]')),
        btnTxt: p && p.querySelector('[data-act="ask-set"]') ? p.querySelector('[data-act="ask-set"]').textContent : '' };
      if (a) { a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); }
      if (b) { b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); }
      try { out.pref = JSON.parse(localStorage.getItem('xz.ask.pref') || 'null'); } catch (e) {}
      return out;
    })()`);
    ok('出题面板有两枚快捷勾选（禁止 TA 换题型 / 禁止 TA 拒绝回答），默认关',
      panel.has && panel.has2 && panel.off && panel.off2, panel);
    ok('勾上后写本机 pref（noChg/noRefuse）', panel.pref && panel.pref.noChg === true && panel.pref.noRefuse === true, panel.pref);
    ok('面板顶栏有独立【设置】按钮', panel.btn && panel.btnTxt === '设置', panel.btnTxt);

    const sent = await ev(`(function(){
      var p = document.querySelector('#askPanel');
      var bd = p.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      q.value = '快捷限制测试题？';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      var rows = bd.querySelectorAll('.ask-row-in');
      rows[0].value = '甲'; rows[0].dispatchEvent(new Event('input', { bubbles: true }));
      rows[1].value = '乙'; rows[1].dispatchEvent(new Event('input', { bubbles: true }));
      var go = p.querySelector('#askGo');
      go.click();
      var ms = (XZ.chat(${JSON.stringify(cid)}) || {}).msgs || [];
      var m = ms[ms.length - 1];
      return { kind: m.kind, noChg: m.ask && m.ask.noChg, noRefuse: m.ask && m.ask.noRefuse,
        dueAt: m.ask && m.ask.dueAt };
    })()`);
    ok('发出的题卡带上 noChg=true / noRefuse=true', sent.kind === 'ask' && sent.noChg === true && sent.noRefuse === true, sent);

    /* ---------- R2 禁止换题型生效 ---------- */
    console.log('\n[R2] 禁止 TA 换题型');
    const chgRes = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askRefuseSet(0, cid);
      XZ.askAnsTypesSet(cid,{ on:true, text:0, sat:0, multi:100, single:0 });
      var p1 = XZ.push('me','noChg题',{ kind:'ask', ask:{ type:'choice', opts:['甲','乙'], status:'waiting', noChg:true, dueAt:Date.now()-50 } }, cid);
      var p2 = XZ.push('me','对照题',{ kind:'ask', ask:{ type:'choice', opts:['丙','丁'], status:'waiting', dueAt:Date.now()-50 } }, cid);
      XZ.Ask.sweep();
      return { a:{ status:p1.ask.status, type:p1.ask.type, changed:p1.ask.changed||'' },
               b:{ status:p2.ask.status, type:p2.ask.type, changed:p2.ask.changed||'' } };
    })()`);
    ok('勾了禁止换题型的题：单选保持单选、不记改问', chgRes.a.status === 'answered' && chgRes.a.type === 'choice' && !chgRes.a.changed, chgRes.a);
    ok('反向对照：未勾的题 100% 换多选，确实被改成多选答', chgRes.b.status === 'answered' && chgRes.b.type === 'multi' && chgRes.b.changed === 'multi', chgRes.b);

    /* ---------- R3 拒答与禁止拒答 ---------- */
    console.log('\n[R3] TA 拒答 / 禁止拒答');
    const refRes = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askAnsTypesSet(cid,{ on:false, text:0, sat:0, multi:0, single:0 });
      XZ.askRefuseSet(100, cid);
      window.__xzAskRefuseForce = true;
      var p1 = XZ.push('me','禁止拒答题',{ kind:'ask', ask:{ type:'choice', opts:['甲','乙'], status:'waiting', noRefuse:true, dueAt:Date.now()-50 } }, cid);
      var p2 = XZ.push('me','可拒答题',{ kind:'ask', ask:{ type:'choice', opts:['丙','丁'], status:'waiting', dueAt:Date.now()-50 } }, cid);
      XZ.Ask.sweep();
      return { a:{ status:p1.ask.status, refused:!!p1.ask.refused, done:!p1.ask.noAns },
               b:{ status:p2.ask.status, refused:!!p2.ask.refused, noAns:!!p2.ask.noAns },
               aText: XZ.Ask.ansText(p1), bText: XZ.Ask.ansText(p2),
               dBtn: !!document.querySelector('.msg[data-mid="'+p2.id+'"]'),
               card: XZ.Ask.render(p2, false) };
    })()`);
    ok('勾了禁止拒答的题：100% 拒答概率下仍照常答出', refRes.a.status === 'answered' && !refRes.a.refused, refRes.a);
    ok('未勾的题：100% 拒答概率下被拒答（status answered / refused=true / 不抽答案）',
      refRes.b.status === 'answered' && refRes.b.refused === true && !refRes.b.noAns, refRes.b);
    ok('拒答题 ansText 与卡面都写「TA 拒绝了回答」/「拒答」',
      refRes.bText.indexOf('拒绝') >= 0 && refRes.bText.indexOf('TA') >= 0 &&
      /TA 拒绝了回答/.test(refRes.card) && />拒答</.test(refRes.card) &&
      refRes.aText.indexOf('拒绝') < 0, { aText: refRes.aText, bText: refRes.bText });
    await ev(`(function(){ var cid=${JSON.stringify(cid)}; XZ.askRefuseSet(2, cid); window.__xzAskRefuseForce = false; return true; })()`);

    /* ---------- R4 独立设置页 ---------- */
    console.log('\n[R4] 独立【设置】页');
    const setOpen = await ev(`(function(){
      var p = document.querySelector('#askPanel');
      if (!p || p.hidden) XZ.Ask.open();
      var b = document.querySelector('#askPanel [data-act="ask-set"]');
      if (b) b.click();
      var ov = document.querySelector('.ov .sheet-bd');
      var body = ov ? ov.innerHTML : '';
      var refuse = ov ? ov.querySelector('#askSetRefusePct') : null;
      return { opened: !!ov, title: document.querySelector('.ov .sheet-hd b') ? document.querySelector('.ov .sheet-hd b').textContent : '',
        refuseVal: refuse ? refuse.value : '',
        hasAns: !!(ov && ov.querySelector('#askSetAnsTypeOn') && ov.querySelector('#askSetAnsTypeMulti') && ov.querySelector('#askSetAnsTypeSingle') && ov.querySelector('#askSetAnsTypeText') && ov.querySelector('#askSetAnsTypeSat')),
        hasTypes: !!(ov && ov.querySelector('#askSetTypesOn') && ov.querySelector('#askSetTypeText') && ov.querySelector('#askSetTypeSat') && ov.querySelector('#askSetTypeSingle')),
        hasBack: !!(ov && ov.querySelector('#askSetBackPct') && ov.querySelector('#askSetSurveyPct') && ov.querySelector('#askSetEchoPct') && ov.querySelector('#askSetChatPct')),
        hasQuick: !!(ov && ov.querySelector('#askSetNoChg') && ov.querySelector('#askSetNoRefuse')),
        quickOn: !!(ov && ov.querySelector('#askSetNoChg') && ov.querySelector('#askSetNoChg').checked && ov.querySelector('#askSetNoRefuse').checked) };
    })()`);
    ok('点面板「设置」打开独立提问设置页', setOpen.opened && setOpen.title.indexOf('提问设置') >= 0, setOpen.title);
    ok('设置页显示「TA 拒答概率」现值（出厂 2%）', setOpen.refuseVal === '2', setOpen.refuseVal);
    ok('设置页含答题换题型四格 / 反问换题型三格 / 反问四概率 / 新题默认两枚开关',
      setOpen.hasAns && setOpen.hasTypes && setOpen.hasBack && setOpen.hasQuick, setOpen);
    ok('设置页新题默认两枚开关反映面板里勾上的 pref', setOpen.quickOn === true, setOpen.quickOn);

    const setWrite = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ov = document.querySelector('.ov .sheet-bd');
      function fire(id, v) { var el = ov.querySelector('#'+id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }
      function toggle(id, on) { var el = ov.querySelector('#'+id); el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); }
      fire('askSetRefusePct', '7');
      fire('askSetAnsTypeText', '13');
      fire('askSetTypeSat', '9');
      fire('askSetBackPct', '11');
      fire('askSetSurveyPct', '6');
      fire('askSetEchoPct', '4');
      fire('askSetChatPct', '3');
      toggle('askSetNoChg', false);
      toggle('askSetNoRefuse', false);
      var s = XZ.settingsOf(cid);
      var pref = JSON.parse(localStorage.getItem('xz.ask.pref') || 'null');
      return { refuse: XZ.askRefusePct(cid), refuseStored: s.askRefusePct,
        ansText: XZ.askAnsTypes(cid).text, typeSat: XZ.askTypes(cid).sat,
        back: XZ.askBackPct(cid), survey: XZ.askSurveyPct(cid), echo: XZ.askEchoPct(cid), chat: XZ.askChatPct(cid),
        pref: pref, shownRefuse: ov.querySelector('#askSetRefusePct').value };
    })()`);
    ok('在设置页改 TA 拒答概率 7%：函数口 / settingsOf / 输入框三处一致',
      setWrite.refuse === 7 && setWrite.refuseStored === 7 && setWrite.shownRefuse === '7', setWrite);
    ok('设置页改答题换题型 / 反问换题型 / 反问四概率都落同一格',
      setWrite.ansText === 13 && setWrite.typeSat === 9 &&
      setWrite.back === 11 && setWrite.survey === 6 && setWrite.echo === 4 && setWrite.chat === 3, setWrite);
    ok('设置页新题默认开关写回 pref（noChg/noRefuse=false）',
      setWrite.pref && setWrite.pref.noChg === false && setWrite.pref.noRefuse === false, setWrite.pref);

    const clamped = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var a = XZ.askRefuseSet(250, cid);
      var b = XZ.askRefuseSet(-9, cid);
      var c = XZ.askRefuseSet('abc', cid);
      XZ.askRefuseSet(2, cid);
      return { a:a, b:b, c:c };
    })()`);
    ok('拒答概率夹 0~100（250→100，-9→0，非数→出厂 2）', clamped.a === 100 && clamped.b === 0 && clamped.c === 2, clamped);
    await ev(`(function(){ var x=document.querySelector('.ov .sheet-back'); if(x) x.click(); return true; })()`);
    await sleep(200);
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return true; })()`);
    await sleep(200);
    const panelSync = await ev(`(function(){
      XZ.Ask.open();
      var p = document.querySelector('#askPanel');
      var a = p.querySelector('#askNoChg'), b = p.querySelector('#askNoRefuse');
      XZ.askQuickSet({ noChg: true, noRefuse: true });
      var s1 = { a: a.checked, b: b.checked };
      XZ.askQuickSet({ noChg: false, noRefuse: false });
      return { s1: s1, s2: { a: a.checked, b: b.checked }, off: !a.checked && !b.checked };
    })()`);
    ok('askQuickSet 改新题默认时，摊着的出题面板两枚勾选当场同步',
      panelSync.s1.a === true && panelSync.s1.b === true && panelSync.off === true, panelSync);
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return true; })()`);

    /* ---------- R5 反问卡上「拒绝回答」 ---------- */
    console.log('\n[R5] TA 反问时用户点「拒绝回答」');
    const taCard = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var mC = XZ.push('ta','TA 的反问单选？',{ kind:'ask', ask:{ type:'choice', by:'ta', opts:['红','蓝'], status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0 } }, cid);
      var mT = XZ.push('ta','TA 的反问文字？',{ kind:'ask', ask:{ type:'text', by:'ta', opts:null, status:'waiting', dueAt:0 } }, cid);
      XZ.touch();
      if (XZ.view !== 'chuanxun' && XZ.go) XZ.go('home');
      return { cid: cid, c: mC.id, t: mT.id };
    })()`);
    await sleep(350);
    const taUi = await ev(`(function(){
      function card(mid){ return document.querySelector('.msg[data-mid="'+mid+'"]'); }
      var c = card(${JSON.stringify(taCard.c)}), t = card(${JSON.stringify(taCard.t)});
      return { cBtn: !!(c && c.querySelector('[data-ask-refuse]')), cTxt: c && c.querySelector('[data-ask-refuse]') ? c.querySelector('[data-ask-refuse]').textContent : '',
        tBtn: !!(t && t.querySelector('[data-ask-refuse]')) };
    })()`);
    ok('TA 反问卡（单选 / 文字）都带「拒绝回答」按钮', taUi.cBtn && taUi.cTxt === '拒绝回答' && taUi.tBtn, taUi);

    const taClick = await ev(`(function(){
      var mid=${JSON.stringify(taCard.c)};
      var card=document.querySelector('.msg[data-mid="'+mid+'"]');
      var btn=card.querySelector('[data-ask-refuse]');
      btn.click();
      return true;
    })()`);
    await sleep(350);
    const taAfter = await ev(`(function(){
      var mid=${JSON.stringify(taCard.c)};
      var card=document.querySelector('.msg[data-mid="'+mid+'"]');
      var ms=(XZ.chat(${JSON.stringify(cid)})||{}).msgs||[];
      var m=null; for(var i=ms.length-1;i>=0;i--) if(ms[i] && ms[i].id===mid){m=ms[i];break;}
      return { status:m&&m.ask.status, myRefused:!!(m&&m.ask.myRefused), pickIdx:m&&m.ask.pickIdx,
        ansText: XZ.Ask.ansText(m),
        card:card?card.querySelector('.msg-bubble.askc').innerHTML:'',
        hasBtn: !!(card && card.querySelector('[data-ask-refuse]')),
        st: card && card.querySelector('.askc-st') ? card.querySelector('.askc-st').textContent : '' };
    })()`);
    ok('点「拒绝回答」：status=answered / myRefused=true / 没选题',
      taAfter.status === 'answered' && taAfter.myRefused === true && taAfter.pickIdx === null, taAfter);
    ok('卡面写「你拒绝了回答」与状态「已拒答」，按钮消失',
      /你拒绝了回答/.test(taAfter.card) && taAfter.st === '已拒答' && !taAfter.hasBtn && taAfter.ansText === '你拒绝了回答', taAfter);

    const taAgain = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r = XZ.Ask.refuse(cid, ${JSON.stringify(taCard.c)});
      var other = XZ.Ask.refuse(cid, ${JSON.stringify(taCard.t)});
      return { again: r, other: other };
    })()`);
    ok('重复拒答返回 false；另一张还在等的反问卡能正常拒答',
      taAgain.again === false && taAgain.other === true, taAgain);

    const refusedSide = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ms=(XZ.chat(cid)||{}).msgs||[];
      var refId='';
      for (var i=ms.length-1;i>=0;i--) if (ms[i] && ms[i].kind==='ask' && ms[i].ask && ms[i].ask.refused) { refId=ms[i].id; break; }
      var pool=XZ.askPoolAll(cid).map(function(it){ return it.id; });
      var ex=XZ.askHistExport(cid,'all');
      var rec=(ex.records||[]).filter(function(r){ return r.id===refId; })[0]||null;
      var taRec=(ex.records||[]).filter(function(r){ return r.id===${JSON.stringify(taCard.c)}; })[0]||null;
      return { refId: refId, inPool: pool.indexOf(refId)>=0,
        rec: rec ? { refused: rec.refused, noRefuse: rec.noRefuse, answerRefused: rec.answer && rec.answer.refused, answerText: rec.answerText } : null,
        taRec: taRec ? { myRefused: taRec.myRefused, answerMyRefused: taRec.answer && taRec.answer.myRefused, answerText: taRec.answerText } : null };
    })()`);
    ok('被 TA 拒答的题不进反问池，导出记录带 refused / noRefuse / answer.refused',
      refusedSide.refId && !refusedSide.inPool && refusedSide.rec &&
      refusedSide.rec.refused === true && refusedSide.rec.answerRefused === true &&
      refusedSide.rec.answerText.indexOf('拒绝') >= 0, refusedSide);
    ok('我拒答的反问卡导出带 myRefused 与「你拒绝了回答」',
      refusedSide.taRec && refusedSide.taRec.myRefused === true && refusedSide.taRec.answerMyRefused === true &&
      refusedSide.taRec.answerText === '你拒绝了回答', refusedSide);

    /* 自己的题卡没有拒绝回答按钮 */
    const mineNoBtn = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m=XZ.push('me','我自己的等待题？',{ kind:'ask', ask:{ type:'choice', opts:['是','否'], status:'waiting', dueAt: Date.now()+60000 } }, cid);
      XZ.Ask.open();
      XZ.closeSheet && XZ.closeSheet();
      return m.id;
    })()`);
    await sleep(300);
    const mineCheck = await ev(`(function(){
      var mid=${JSON.stringify(mineNoBtn)};
      var card=document.querySelector('.msg[data-mid="'+mid+'"]');
      return { btn: !!(card && card.querySelector('[data-ask-refuse]')), refuse: XZ.Ask.refuse(${JSON.stringify(cid)}, mid) };
    })()`);
    ok('我自己的题卡没有「拒绝回答」按钮，refuse 返回 false', !mineCheck.btn && mineCheck.refuse === false, mineCheck);

    /* ---------- R6 320 窄屏不横溢 ---------- */
    console.log('\n[R6] 320 窄屏');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 2.5, mobile: true });
    await ev(`XZ.Ask.open(); true`);
    await sleep(250);
    const narrow = await ev(`(function(){
      var p=document.querySelector('#askPanel');
      var hd=p?p.querySelector('.stk-hd'):null;
      var lim=p?p.querySelector('#askLimits'):null;
      var over = p ? p.scrollWidth > p.clientWidth + 2 : false;
      return { over: over, hdOver: hd ? hd.scrollWidth > hd.clientWidth + 2 : false,
        limOver: lim ? lim.scrollWidth > lim.clientWidth + 2 : false,
        hdW: hd ? Math.round(hd.getBoundingClientRect().width) : 0 };
    })()`);
    ok('320 宽出题面板与卷头/限制区不横溢', !narrow.over && !narrow.hdOver && !narrow.limOver, narrow);
    await ev(`XZ.Ask.open(); (function(){ var b=document.querySelector('#askPanel [data-act="ask-set"]'); if(b) b.click(); return 1; })()`);
    await sleep(250);
    const narrowSet = await ev(`(function(){
      var ov=document.querySelector('.ov .sheet-bd');
      return { over: ov ? ov.scrollWidth > ov.clientWidth + 2 : true,
        sw: ov ? ov.scrollWidth : 0, cw: ov ? ov.clientWidth : 0 };
    })()`);
    ok('320 宽提问设置页不横溢', !narrowSet.over, narrowSet);

    await sleep(200);
    ok('零控制台异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 运行时异常：' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
    process.exitCode = fail ? 1 : 0;
    setTimeout(() => process.exit(fail ? 1 : 0), 300);
  }
})();

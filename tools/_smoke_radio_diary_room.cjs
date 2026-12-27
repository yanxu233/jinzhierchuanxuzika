/* ===========================================================
   _smoke_radio_diary_room.cjs — 电台 / TA 的日记（2026-12-16；小屋同日撤场）
   跑法：node tools/_smoke_radio_diary_room.cjs（自起 8991 静态服务）

   量这些：
   1. 静态：index/manifest/sw 三张清单都带 view-radio.js 与 diary.js；core FEATS 有 radio、
      默认档带 diary 且 load 白名单放行；侧边栏 GROUPS 有电台行；CSS 有功能开关隐藏闸；
      watch 有 TA 的日记页签；联系人主页已撤掉 room 小屋（六枚页签）。
   2. 电台：侧边栏真点「电台」进 #/radio；六枚频道；播放 → 正在播出 → 暂停；下一句换稿；
      切雨天台改呼号；TA 的私语台织出真实账里的句子；点播进节目单并落 localStorage；
      离开后清理定时器（不报错）。
   3. 反向监视：监视页六枚页签含「TA 的日记」；真点开有纸页、标题与 >=3 段；今天那一页
      落进 data.diary；往前翻一天生成新一页且不覆盖今天；翻回来同一页内容不变；重开仍在。
   4. 小屋撤场：联系人主页只有六枚页签、没有「小屋」页签，XZ.pfRoomOf / paneRoom 与 .rm-scene 样式都已移除。
   5. 全程无控制台异常。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8991;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-rdr-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态：清单 / 功能开关 / 页签');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const idx = read('index.html');
  const man = read('tools/shell-manifest.json');
  const sw = read('sw.js');
  const core = read('js/core.js');
  const app = read('js/app.js');
  const css = read('css/muse-views.css');
  const watch = read('js/watch.js');
  const prof = read('js/view-profile.js');
  ok('index.html 带 view-radio.js（按需）与 diary.js（defer）',
    idx.indexOf('js/view-radio.js') >= 0 && idx.indexOf('js/diary.js') >= 0);
  ok('shell-manifest 与 sw.js SHELL 都登记了两份脚本',
    man.indexOf('"js/view-radio.js"') >= 0 && man.indexOf('"js/diary.js"') >= 0 &&
    sw.indexOf("'./js/view-radio.js'") >= 0 && sw.indexOf("'./js/diary.js'") >= 0);
  ok('core FEATS 有 radio / defaults 有 diary / load 白名单有 diary',
    /id:\s*'radio'[\s\S]{0,80}name:\s*'电台'/.test(core) &&
    /diary:\s*\{\}/.test(core) && core.indexOf("'diary'") >= 0);
  ok('侧边栏顶部有电台按钮（不再占列表行）、DRAWER_FEAT 挂 radio、路由有 ViewRadio',
    /data-k="radio"[\s\S]{0,160}DI\.radio/.test(app) && !/\{ k: 'radio', ic: DI\.radio/.test(app) &&
    /radio:\s*'radio'/.test(app) && /radio:\s*'ViewRadio'/.test(app) && /radio:\s*'js\/view-radio\.js'/.test(app));
  ok('CSS 有功能开关隐藏闸 html[data-feat-radio="0"] .dw-qbtn[data-k="radio"]',
    css.indexOf('html[data-feat-radio="0"] .dw-qbtn[data-k="radio"]') >= 0);
  ok('监视页有「TA 的日记」页签与 diaryHTML',
    watch.indexOf('data-wtab="diary"') >= 0 && watch.indexOf('function diaryHTML') >= 0 &&
    watch.indexOf('paintDiary') >= 0);
  ok('日记正文与联系人胶囊不再撞名：正文走 .dia-line、胶囊 .dia-p 单独一条，小字 ≥11px',
    watch.indexOf('<p class="dia-line">') >= 0 && watch.indexOf('class="dia-p') >= 0 &&
    /\.dia-line\{margin:0;font-size:14\.5px/.test(css) &&
    /\.dia-mood\{font-size:11px/.test(css) && /\.dia-seen\{font-size:11px/.test(css));
  const diary = read('js/diary.js');
  ok('diary.js：系统旁白不计入聊天句数、事实收口到 5 句保留收尾',
    diary.indexOf("m.from !== 'me' && m.from !== 'ta'") >= 0 &&
    diary.indexOf('chatOut') >= 0 && diary.indexOf('factsOf(cid, day).slice(0, 5)') >= 0);
  ok('diary.js：写过的页全部保留（不再按 14 天删），能算最早记录日',
    diary.indexOf('KEEP_DAYS') < 0 && diary.indexOf('earliestKey') >= 0);
  ok('watch.js：按最早记录翻页并记住上次联系人与日期',
    watch.indexOf('earliestKey') >= 0 && watch.indexOf('DIA_LAST_KEY') >= 0 &&
    watch.indexOf('diaSaveLast(diaState.cid, day)') >= 0 && watch.indexOf('diaMaxBack') < 0);
  ok('英文壳词表补齐日记 UI（引导语 / 印章 / 空态 / 页脚 / 今天）',
    (function () {
      var le = read('js/lang-en.js');
      return le.indexOf("'已偷看': 'Peeked'") >= 0 && le.indexOf("'未翻过': 'Unopened'") >= 0 &&
        le.indexOf("'这里收着 TA 自己写下的日记") >= 0 && le.indexOf("'一页日记': 'A diary page'") >= 0 &&
        le.indexOf('pages saved · back to $2 · diary stays on this device') >= 0 && le.indexOf('· Today') >= 0;
    })());
  ok('联系人主页已撤掉 room 小屋（页签表/painters/JS/CSS 都没了）',
    prof.indexOf("k: 'room'") < 0 && prof.indexOf('paneRoom') < 0 && prof.indexOf('XZ.pfRoomOf') < 0 &&
    css.indexOf('.rm-scene') < 0);
  const radio = read('js/view-radio.js');
  const mm = read('js/minimax.js');
  const lang = read('js/lang-en.js');
  ok('电台朗读接当前联系人的 MiniMax 音色、未接通有明示',
    radio.indexOf('function voiceReason') >= 0 && radio.indexOf('XZ.MiniMax.speak(vr.cid') >= 0 &&
    radio.indexOf('朗读 · 未接通') >= 0 && radio.indexOf('rdVoiceNote') >= 0 &&
    radio.indexOf('SPEAK_GAP_MS') >= 0 && mm.indexOf('speakReq') >= 0 &&
    css.indexOf('.rd-vnote') >= 0);
  ok('电台扩充：每台声景 / 睡眠定时 / 单句循环 / 收藏与点播管理都接线',
    radio.indexOf('var BEDS') >= 0 && radio.indexOf('function startBed') >= 0 &&
    radio.indexOf('applyBedVol') >= 0 && radio.indexOf('sleepMin') >= 0 &&
    radio.indexOf('state.loop') >= 0 && radio.indexOf('FAV_KEY') >= 0 &&
    radio.indexOf('buildFavList') >= 0 && radio.indexOf('rdSleep') >= 0 &&
    radio.indexOf('rdLoop') >= 0 && radio.indexOf('rdFav') >= 0 &&
    radio.indexOf('delReq') >= 0 &&
    css.indexOf('.rd-opt') >= 0 && css.indexOf('.rd-chip') >= 0 &&
    css.indexOf('.rd-req-t') >= 0 && css.indexOf('.rd-fav-t') >= 0 &&
    lang.indexOf('声景') >= 0 && lang.indexOf('单句循环') >= 0 && lang.indexOf('收藏本句') >= 0);
  ok('电台主播：话题聊天走 MiniMax 文本接口、世界观与人设可设',
    radio.indexOf('rdHostEdit') >= 0 && radio.indexOf('rdHostSave') >= 0 &&
    radio.indexOf('rdTopicGo') >= 0 && radio.indexOf('rdTopicIn') >= 0 &&
    radio.indexOf('hostSystemPrompt') >= 0 && radio.indexOf('XZ.MiniMax.chat') >= 0 &&
    radio.indexOf("CHAT_KEY = 'xuzika-radio-chat-v1'") >= 0 &&
    radio.indexOf('hostWorldview') >= 0 && radio.indexOf('hostPersona') >= 0 &&
    radio.indexOf('saveHostSettings') >= 0 &&
    mm.indexOf('function chat') >= 0 && mm.indexOf('/chat/completions') >= 0 &&
    mm.indexOf('chatModel') >= 0 && mm.indexOf('mmChatModel') >= 0 &&
    read('js/core.js').indexOf('hostPersonaByCid') >= 0 &&
    css.indexOf('.rd-chatlog') >= 0 && css.indexOf('.rd-msg') >= 0 &&
    css.indexOf('.rd-hostline') >= 0 &&
    lang.indexOf('世界观') >= 0 && lang.indexOf('保存主播设定') >= 0 && lang.indexOf('听 TA 说') >= 0);
  ok('电台主播修口：进度锚点/取消/重试/清洗/清空/群聊提示/镜像备份都接线',
    radio.indexOf('function savePos') >= 0 && radio.indexOf('function isHostLine') >= 0 &&
    radio.indexOf('function cleanReply') >= 0 && radio.indexOf('function cancelChat') >= 0 &&
    radio.indexOf('rdChatClear') >= 0 && radio.indexOf('data-chat-retry') >= 0 &&
    radio.indexOf('timeoutMs: 30000') >= 0 && radio.indexOf('state.chatAbort') >= 0 &&
    mm.indexOf('opts.signal') >= 0 && mm.indexOf('timeoutMs') >= 0 &&
    mm.indexOf('cancelled') >= 0 && mm.indexOf('tryNext = true') >= 0 &&
    read('js/ask-ai.js').indexOf('hostWorldview') >= 0 &&
    read('js/ask-ai.js').indexOf('hostPersonaByCid') >= 0 &&
    css.indexOf('.rd-msg.is-err') >= 0 && css.indexOf('.rd-msg-retry') >= 0 &&
    lang.indexOf('清空聊天记录') >= 0 && lang.indexOf('重 试') >= 0 && lang.indexOf('取 消') >= 0);
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT_DIR, p);
    if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };
    const clearOverlays = async () => {
      for (let i = 0; i < 40; i++) {
        const had = await ev(`(function(){
          var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
          var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
          var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
          return !!h;})()`).catch(() => false);
        if (had) return;
        await sleep(100);
      }
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'rdr' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('聊天页没起来');
    }
    await sleep(400);
    await clearOverlays();

    /* ---------- [1] 电台 ---------- */
    console.log('\n[1] 电台：入口 / 播放 / 频道 / 点播');
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    ok('抽屉顶部有电台按钮（序字卡字标右侧），列表里不再重复摆一行',
      await ev(`!!document.querySelector('.dw-qbtn[data-k="radio"]') && !document.querySelector('.drawer-item[data-k="radio"]')`));
    await ev(`document.querySelector('.dw-qbtn[data-k="radio"]').click(); 1`);
    ok('点电台进 #/radio 且页面在', await waitFor(`location.hash.indexOf('#/radio')===0 && !!document.querySelector('.view.rd-page')`, 8000));
    await sleep(250);
    ok('六枚频道按钮都在', await ev(`document.querySelectorAll('.rd-chan').length === 6`));
    ok('节目单已有稿子（>=4 句）', await ev(`document.querySelectorAll('.rd-qi').length >= 4`));
    ok('频道稿子已扩充：深夜台节目单 >= 18 句', await ev(`document.querySelectorAll('#rdQueue .rd-qi').length >= 18`));
    ok('新增控件都在：声景滑杆 / 睡眠定时 / 单句循环 / 收藏本句（v551：状态写在 aria-label，名字与状态是两行小字）',
      await ev(`!!document.querySelector('#rdVol') && !!document.querySelector('#rdVolVal') &&
        document.querySelector('#rdSleep').getAttribute('aria-label') === '睡眠 · 关' &&
        document.querySelector('#rdLoop').getAttribute('aria-pressed') === 'false' &&
        document.querySelector('#rdFav').getAttribute('aria-label') === '收藏本句'`));
    const line0 = await ev(`document.querySelector('#rdLine').textContent`);
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(200);
    ok('点播放 → 正在播出 / 按钮变暂停',
      await ev(`document.querySelector('#rdState').textContent === '正在播出' && document.querySelector('#rdPlay').getAttribute('aria-label') === '暂停'`));
    await ev(`document.querySelector('#rdNext').click(); 1`); await sleep(150);
    ok('下一句换稿', await ev(`document.querySelector('#rdLine').textContent !== ${JSON.stringify(line0)}`));
    const nightLine = await ev(`document.querySelector('#rdLine').textContent`);
    await ev(`document.querySelector('.rd-chan[data-ch="rain"]').click(); 1`); await sleep(150);
    ok('切雨天台 → 呼号 FM 86.4',
      await ev(`document.querySelector('#rdFreq').textContent === 'FM 86.4'`));
    ok('切台换稿且雨天台节目单也 >= 18 句',
      await ev(`document.querySelector('#rdLine').textContent !== ${JSON.stringify(nightLine)} &&
        document.querySelectorAll('#rdQueue .rd-qi').length >= 18`));
    await ev(`document.querySelector('.rd-chan[data-ch="night"]').click(); 1`); await sleep(150);
    ok('切回深夜台接回刚才那一句（按台记进度）',
      await ev(`document.querySelector('#rdLine').textContent === ${JSON.stringify(nightLine)}`));
    await ev(`document.querySelector('.rd-chan[data-ch="whisper"]').click(); 1`); await sleep(150);
    ok('TA 的私语台织出真实账里的句子',
      await ev(`(function(){var q=document.querySelector('#rdQueue').textContent;return /今天|天气|状态|消息|句话|信箱|礼物|精神体/.test(q);})()`));
    ok('私语台节目单 >= 10 句（真实账 + 通用稿）',
      await ev(`document.querySelectorAll('#rdQueue .rd-qi').length >= 10`));
    await ev(`(function(){var i=document.querySelector('#rdReqIn');i.value='今晚早点睡';document.querySelector('#rdReqGo').click();return 1;})()`);
    await sleep(200);
    ok('点播进节目单并落 localStorage',
      await ev(`document.querySelector('#rdQueue').textContent.indexOf('点播：今晚早点睡') >= 0 &&
        (localStorage.getItem('xuzika-radio-req-v1') || '').indexOf('今晚早点睡') >= 0`));
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(150);
    ok('暂停 → 已暂停', await ev(`document.querySelector('#rdState').textContent === '已暂停'`));

    /* 点播管理 / 收藏 / 音量 / 睡眠定时 / 单句循环 */
    await ev(`(function(){var i=document.querySelector('#rdVol');i.value='35';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(80);
    ok('声景音量滑杆 → 读数与 localStorage 都记 35',
      await ev(`document.querySelector('#rdVolVal').textContent === '35' &&
        JSON.parse(localStorage.getItem('xuzika-radio-v1') || '{}').vol === 35`));
    await ev(`(function(){var b=document.querySelector('#rdSleep');b.click();return 1;})()`); await sleep(80);
    ok('睡眠定时点一下 → 15 分倒计时并落盘',
      await ev(`document.querySelector('#rdSleep').getAttribute('aria-label') === '睡眠 · 15:00' &&
        document.querySelector('#rdSleep').getAttribute('aria-pressed') === 'true' &&
        JSON.parse(localStorage.getItem('xuzika-radio-v1') || '{}').sleepMin === 15`));
    await ev(`(function(){var b=document.querySelector('#rdSleep');b.click();return 1;})()`); await sleep(60);
    await ev(`(function(){var b=document.querySelector('#rdSleep');b.click();return 1;})()`); await sleep(60);
    ok('再点 → 30 / 60 分档',
      await ev(`document.querySelector('#rdSleep').getAttribute('aria-label') === '睡眠 · 60:00'`));
    await ev(`(function(){var b=document.querySelector('#rdSleep');b.click();return 1;})()`); await sleep(60);
    ok('点回第四下 → 睡眠定时关',
      await ev(`document.querySelector('#rdSleep').getAttribute('aria-label') === '睡眠 · 关' &&
        JSON.parse(localStorage.getItem('xuzika-radio-v1') || '{}').sleepMin === 0`));
    await ev(`document.querySelector('#rdLoop').click(); 1`); await sleep(60);
    ok('单句循环点开 → aria-pressed / 落盘都为真',
      await ev(`document.querySelector('#rdLoop').getAttribute('aria-pressed') === 'true' &&
        JSON.parse(localStorage.getItem('xuzika-radio-v1') || '{}').loop === true`));
    await ev(`document.querySelector('#rdLoop').click(); 1`); await sleep(60);
    ok('再点关掉单句循环',
      await ev(`document.querySelector('#rdLoop').getAttribute('aria-pressed') === 'false'`));

    /* 收藏当前这一句（正好是刚点播的那句），再从收藏里点播、删掉 */
    const reqLine = await ev(`document.querySelector('#rdLine').textContent`);
    ok('当前句就是刚点播的「点播：今晚早点睡」',
      reqLine === '点播：今晚早点睡', reqLine);
    await ev(`document.querySelector('#rdFav').click(); 1`); await sleep(100);
    ok('点收藏本句 → 按钮变已收藏、收藏单里有这一句',
      await ev(`document.querySelector('#rdFav').getAttribute('aria-label') === '已收藏' && document.querySelector('#rdFav .rd-tool-s').textContent === '已收藏' &&
        document.querySelector('#rdFav').getAttribute('aria-pressed') === 'true' &&
        document.querySelectorAll('#rdFavList .rd-fav-row').length === 1 &&
        (localStorage.getItem('xuzika-radio-fav-v1') || '').indexOf('今晚早点睡') >= 0`));
    await ev(`document.querySelector('#rdFavList .rd-fav-t').click(); 1`); await sleep(120);
    ok('点收藏那一句 → 播收藏单（共 1 句、当前句就是它）',
      await ev(`document.querySelector('#rdCount').textContent === '共 1 句' &&
        document.querySelector('#rdLine').textContent === ${JSON.stringify(reqLine)}`));
    await ev(`document.querySelector('#rdFavList .rd-fav-del').click(); 1`); await sleep(120);
    ok('删掉收藏 → 收藏清空并回到频道节目单',
      await ev(`(localStorage.getItem('xuzika-radio-fav-v1') || '[]') === '[]' &&
        document.querySelectorAll('#rdQueue .rd-qi').length >= 10 &&
        !!document.querySelector('#rdFavList .rd-empty') &&
        document.querySelector('#rdFav').getAttribute('aria-label') === '收藏本句'`));

    ok('点播管理列出这一条点播', await ev(`document.querySelectorAll('#rdReqList .rd-req-row').length === 1 &&
      document.querySelector('#rdReqList .rd-req-t').textContent === '今晚早点睡'`));

    /* 朗读接入：没配 MiniMax 时明确写「未接通」，不假装开着；接通用这一位的音色，
       一句念完（onEnded）再接下一句；关掉朗读不发声；没绑音色回落「未接通」。 */
    const radioCid = await ev(`XZ.contactId()`);
    ok('没配 MiniMax → 朗读钮写「未接通」并提示去哪儿配',
      await ev(`document.querySelector('#rdVoice').getAttribute('aria-label') === '朗读 · 未接通' &&
        document.querySelector('#rdVoice').getAttribute('aria-pressed') === 'false' &&
        /MiniMax|音色|voice_id/.test(document.querySelector('#rdVoiceNote').textContent)`));
    await ev(`(function(){
      window.__spk = []; window.__stops = 0; window.__vq = '';
      XZ.MiniMax.cfg = function(){ return { on: true, key: 'test-key' }; };
      XZ.MiniMax.usable = function(){ return true; };
      XZ.MiniMax.voiceFor = function(cid){ window.__vq = cid; return 'voice-test'; };
      XZ.MiniMax.stop = function(){ window.__stops++; };
      XZ.MiniMax.speak = function(cid, text, cb){
        window.__spk.push({ cid: cid, text: String(text) });
        setTimeout(function(){ if (cb) cb(); }, 60);
      };
      document.dispatchEvent(new CustomEvent('xz:data'));
      return 1;
    })()`); await sleep(100);
    ok('接通后按钮写「朗读 · 开」并写出这一位的音色',
      await ev(`document.querySelector('#rdVoice').getAttribute('aria-label') === '朗读 · 开' &&
        /MiniMax/.test(document.querySelector('#rdVoiceNote').textContent)`));
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(120);
    ok('播放 → 用当前联系人的音色念当前这一句',
      await ev(`window.__spk.length >= 1 && window.__spk[0].cid === ${JSON.stringify(radioCid)} &&
        window.__spk[0].text === document.querySelector('#rdLine').textContent &&
        window.__vq === ${JSON.stringify(radioCid)}`));
    ok('念完这一句 → 自动进下一句并接着念',
      await (async () => {
        const end = Date.now() + 3000;
        while (Date.now() < end) {
          if (await ev(`window.__spk.length >= 2`).catch(() => false)) break;
          await sleep(80);
        }
        return await ev(`window.__spk.length >= 2 &&
          window.__spk[1].text === document.querySelector('#rdLine').textContent`);
      })());
    const stopN = await ev(`window.__stops`);
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(60);
    const spkN = await ev(`window.__spk.length`);
    await sleep(900);
    ok('暂停 → 停掉语音且不再自动接下一句',
      await ev(`window.__spk.length === ${spkN} && window.__stops > ${stopN}`));
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(120);
    await ev(`document.querySelector('#rdVoice').click(); 1`); await sleep(150);
    ok('点朗读关掉 → 按钮写「关」、不再念',
      await ev(`document.querySelector('#rdVoice').getAttribute('aria-label') === '朗读 · 关' &&
        document.querySelector('#rdVoiceNote').textContent.indexOf('朗读关着') >= 0`));
    const spkOff = await ev(`window.__spk.length`);
    await sleep(400);
    ok('关掉朗读后播放不偷偷发声', await ev(`window.__spk.length === ${spkOff}`));
    await ev(`document.querySelector('#rdVoice').click(); 1`); await sleep(150);
    ok('再点朗读 → 开并立刻补念当前句',
      await ev(`document.querySelector('#rdVoice').getAttribute('aria-label') === '朗读 · 开' && window.__spk.length === ${spkOff + 1}`));
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(100);
    await ev(`(function(){XZ.MiniMax.voiceFor = function(){ return ''; };document.dispatchEvent(new CustomEvent('xz:data'));return 1;})()`);
    await sleep(100);
    ok('没绑音色 → 回到「未接通」并提示 voice_id，点它不会翻成开',
      await ev(`document.querySelector('#rdVoice').getAttribute('aria-label') === '朗读 · 未接通' &&
        /voice_id/.test(document.querySelector('#rdVoiceNote').textContent)`));
    await ev(`document.querySelector('#rdVoice').click(); 1`); await sleep(100);
    ok('未接通时点朗读不翻成开',
      await ev(`document.querySelector('#rdVoice').getAttribute('aria-label') === '朗读 · 未接通'`));
    await ev(`document.querySelector('#rdReqList .rd-req-del').click(); 1`); await sleep(150);
    ok('删掉点播 → localStorage / 节目单 / 列表都不再有它',
      await ev(`(localStorage.getItem('xuzika-radio-req-v1') || '').indexOf('今晚早点睡') < 0 &&
        document.querySelector('#rdQueue').textContent.indexOf('点播：今晚早点睡') < 0 &&
        document.querySelectorAll('#rdReqList .rd-req-row').length === 0 &&
        !!document.querySelector('#rdReqList .rd-empty')`));

    /* ---------- [1b] 主播设定与话题聊天 ---------- */
    console.log('\n[1b] 电台主播：设定世界观/人设 · 话题聊天 · 回复进节目单/朗读');
    await ev(`(function(){XZ.MiniMax.voiceFor = function(){ return 'voice-test'; }; document.dispatchEvent(new CustomEvent('xz:data')); return 1;})()`);
    await sleep(80);
    ok('主播设定区显示当前联系人，可编辑世界观与人设',
      await ev(`document.querySelector('#rdHostName').textContent === XZ.contactName(XZ.contactId()) &&
        document.querySelector('#rdHostState').textContent.indexOf('MiniMax') >= 0 &&
        !!document.querySelector('#rdHostEdit') &&
        document.querySelector('#rdChatHint').textContent.indexOf(XZ.contactName()) >= 0`));
    await ev(`document.querySelector('#rdHostEdit').click(); 1`); await sleep(80);
    ok('点编辑 → 展开世界观/人设输入框',
      await ev(`!document.querySelector('#rdHostBox').hidden &&
        !!document.querySelector('#rdWorld') && !!document.querySelector('#rdPersona')`));
    await ev(`(function(){
      document.querySelector('#rdWorld').value = '海边小城，冬天很长';
      document.querySelector('#rdPersona').value = '说话慢、爱讲旧事的电台主播';
      document.querySelector('#rdHostSave').click(); return 1;
    })()`);
    await sleep(100);
    ok('保存主播设定 → 与 AI 出题共用一份、摘要写已设',
      await ev(`XZ.AskAI.cfg().worldview === '海边小城，冬天很长' &&
        XZ.AskAI.personaOf(XZ.contactId()) === '说话慢、爱讲旧事的电台主播' &&
        document.querySelector('#rdHostLine').textContent.indexOf('世界观：已设') >= 0 &&
        document.querySelector('#rdHostLine').textContent.indexOf('人设：已设') >= 0 &&
        document.querySelector('#rdHostBox').hidden === true`));
    const mirror = await ev(`(function(){
      XZ.AskAI.set({worldview:'临时世界'});
      var w = XZ.data.minimax && XZ.data.minimax.hostWorldview;
      XZ.AskAI.setPersona(XZ.contactId(), '临时人设');
      var p = XZ.data.minimax && XZ.data.minimax.hostPersonaByCid && XZ.data.minimax.hostPersonaByCid[XZ.contactId()];
      XZ.AskAI.set({worldview:''});
      XZ.AskAI.setPersona(XZ.contactId(), '');
      var w2 = XZ.data.minimax && XZ.data.minimax.hostWorldview;
      var p2 = XZ.data.minimax && XZ.data.minimax.hostPersonaByCid && XZ.data.minimax.hostPersonaByCid[XZ.contactId()];
      XZ.AskAI.set({worldview:'海边小城，冬天很长'});
      XZ.AskAI.setPersona(XZ.contactId(), '说话慢、爱讲旧事的电台主播');
      return { w:w, p:p, w2:w2, p2:p2 };
    })()`);
    ok('AI 出题侧修改/清空世界观与人设同步镜像到 minimax 备份（清空不留旧值）',
      mirror.w === '临时世界' && mirror.p === '临时人设' && mirror.w2 === '' && !mirror.p2, JSON.stringify(mirror));
    await ev(`(function(){
      window.__chatCalls = []; window.__chatMode = 'ok';
      XZ.MiniMax.chatUsable = function(){ return true; };
      XZ.MiniMax.why = function(e){ return String((e && e.message) || e); };
      XZ.MiniMax.chat = function(msgs, opt){
        window.__chatCalls.push({ msgs: msgs, opt: opt });
        if (window.__chatMode === 'fail') return Promise.reject(new Error('网络断了'));
        if (window.__chatMode === 'slow') {
          return new Promise(function(res, rej){
            if (opt && opt.signal) opt.signal.addEventListener('abort', function(){ var e = new Error('Aborted'); e.cancelled = true; rej(e); });
          });
        }
        if (window.__chatMode === 'retry') return Promise.resolve('重试成功的一句。');
        return Promise.resolve('**「今晚的雨声，正好配你这句话。」**');
      };
      document.dispatchEvent(new CustomEvent('xz:data')); return 1;
    })()`);
    await sleep(60);
    const qBeforeChat = await ev(`document.querySelectorAll('#rdQueue .rd-qi').length`);
    await ev(`(function(){var i=document.querySelector('#rdTopicIn');i.value='今晚想聊聊雨声';document.querySelector('#rdTopicGo').click();return 1;})()`);
    await sleep(160);
    ok('话题发给主播：system 提示带世界观/人设/联系人，history 含用户话题，并带取消信号与超时',
      await ev(`window.__chatCalls.length === 1 && (function(){
        var c = window.__chatCalls[0], m = c.msgs;
        return c.opt && c.opt.maxTokens === 500 && c.opt.timeoutMs === 30000 && !!c.opt.signal &&
          m[0].role === 'system' && m[0].content.indexOf('海边小城') >= 0 &&
          m[0].content.indexOf('爱讲旧事') >= 0 && m[0].content.indexOf(XZ.contactName()) >= 0 &&
          m.some(function(x){ return x.role === 'user' && x.content === '今晚想聊聊雨声'; });
      })()`));
    ok('主播回复清洗 markdown/引号后进聊天记录、落 localStorage 并插入节目单',
      await ev(`document.querySelector('#rdChatLog').textContent.indexOf('今晚想聊聊雨声') >= 0 &&
        document.querySelector('#rdChatLog').textContent.indexOf('今晚的雨声，正好配你这句话。') >= 0 &&
        document.querySelector('#rdQueue').textContent.indexOf('主播：今晚的雨声，正好配你这句话。') >= 0 &&
        document.querySelectorAll('#rdQueue .rd-qi').length === ${qBeforeChat + 1} &&
        (localStorage.getItem('xuzika-radio-chat-v1:' + XZ.contactId()) || '').indexOf('今晚的雨声') >= 0 &&
        (localStorage.getItem('xuzika-radio-chat-v1:' + XZ.contactId()) || '').indexOf('**') < 0`));
    const spkBeforeChat = await ev(`window.__spk.length`);
    await ev(`document.querySelector('#rdChatLog .rd-msg-play').click(); 1`); await sleep(100);
    ok('点听 TA 说 → 用当前联系人的 MiniMax 音色念主播这句',
      await ev(`window.__spk.length === ${spkBeforeChat + 1} &&
        window.__spk[window.__spk.length - 1].text === '今晚的雨声，正好配你这句话。' &&
        window.__spk[window.__spk.length - 1].cid === XZ.contactId()`));
    await ev(`(function(){ XZ.MiniMax.chatUsable = function(){ return false; }; document.dispatchEvent(new CustomEvent('xz:data')); return 1; })()`);
    await sleep(60);
    await ev(`(function(){var i=document.querySelector('#rdTopicIn');i.value='没接通会怎样';document.querySelector('#rdTopicGo').click();return 1;})()`);
    await sleep(80);
    ok('MiniMax 未接通时开聊 → 不请求接口、明示去配 Key',
      await ev(`window.__chatCalls.length === 1 &&
        document.querySelector('#rdChatState').textContent.indexOf('未接通') >= 0 &&
        document.querySelector('#rdChatHint').textContent.indexOf('MiniMax') >= 0 &&
        (localStorage.getItem('xuzika-radio-chat-v1:' + XZ.contactId()) || '').indexOf('没接通会怎样') < 0`));
    await ev(`(function(){ XZ.MiniMax.chatUsable = function(){ return true; }; document.dispatchEvent(new CustomEvent('xz:data')); return 1; })()`);

    /* ---------- [1c] 主播聊天修口：重试 / 取消 / 播放中听 TA 说 / 清空 / 进度锚点 / 群聊 / 窄屏 ---------- */
    console.log('\n[1c] 主播聊天修口：错误重试 · 取消 · 播放中朗读 · 清空 · 进度锚点 · 群聊/窄屏');
    await ev(`window.__chatMode = 'fail'; 1`);
    await ev(`(function(){var i=document.querySelector('#rdTopicIn');i.value='再聊一句';document.querySelector('#rdTopicGo').click();return 1;})()`);
    await sleep(140);
    ok('主播没接通时留错误气泡与重试按钮，用户消息不丢',
      await ev(`(function(){
        var box = document.querySelector('#rdChatLog');
        return !!box.querySelector('.rd-msg.is-err') &&
          box.querySelector('.rd-msg.is-err .rd-msg-tx').textContent.indexOf('网络断了') >= 0 &&
          !!box.querySelector('.rd-msg-retry') &&
          box.textContent.indexOf('再聊一句') >= 0 &&
          document.querySelector('#rdChatState').textContent.indexOf('没接通') >= 0;
      })()`));
    await ev(`window.__chatMode = 'retry'; 1`);
    await ev(`document.querySelector('#rdChatLog .rd-msg-retry').click(); 1`);
    await sleep(160);
    ok('点重试不重复发用户消息、成功后回复进记录且错误气泡消失',
      await ev(`(function(){
        var box = document.querySelector('#rdChatLog');
        var msgs = [];
        try { msgs = JSON.parse(localStorage.getItem('xuzika-radio-chat-v1:' + XZ.contactId()) || '[]'); } catch (e) {}
        var userCount = msgs.filter(function(m){ return m.role === 'me' && m.t === '再聊一句'; }).length;
        return !box.querySelector('.rd-msg.is-err') && !box.querySelector('.rd-msg-retry') &&
          box.textContent.indexOf('重试成功的一句。') >= 0 &&
          document.querySelector('#rdQueue').textContent.indexOf('主播：重试成功的一句。') >= 0 &&
          userCount === 1 &&
          document.querySelector('#rdChatState').textContent === '已接通';
      })()`));
    await ev(`window.__chatMode = 'slow'; 1`);
    await ev(`(function(){var i=document.querySelector('#rdTopicIn');i.value='慢慢回';document.querySelector('#rdTopicGo').click();return 1;})()`);
    await sleep(100);
    ok('等主播回时按钮变取消、输入框锁住',
      await ev(`document.querySelector('#rdTopicGo').textContent === '取 消' &&
        document.querySelector('#rdTopicIn').disabled === true`));
    await ev(`document.querySelector('#rdTopicGo').click(); 1`);
    await sleep(120);
    ok('点取消 → 中止请求、恢复可聊、提示已取消且不留错误泡',
      await ev(`document.querySelector('#rdTopicGo').textContent === '开 聊' &&
        document.querySelector('#rdTopicIn').disabled === false &&
        document.querySelector('#rdChatState').textContent.indexOf('已取消') >= 0 &&
        !document.querySelector('#rdChatLog .rd-msg.is-err')`));

    await ev(`window.__chatMode = 'ok'; document.querySelector('#rdPlay').click(); 1`); await sleep(120);
    const taText = await ev(`(function(){var tx=document.querySelector('#rdChatLog .rd-msg.is-ta .rd-msg-tx');return tx?tx.textContent:'';})()`);
    const spkBeforePlayChat = await ev(`window.__spk.length`);
    await ev(`document.querySelector('#rdChatLog .rd-msg-play').click(); 1`); await sleep(25);
    ok('播放中点听 TA 说：电台不停播，念的是聊天里那一句',
      await ev(`document.querySelector('#rdState').textContent === '正在播出' &&
        document.querySelector('#rdPlay').getAttribute('aria-label') === '暂停' &&
        window.__spk.length >= ${spkBeforePlayChat + 1} &&
        window.__spk[window.__spk.length - 1].text === ${JSON.stringify(taText)}`), taText);
    await sleep(120);
    await ev(`document.querySelector('#rdPlay').click(); 1`); await sleep(160);

    await ev(`document.querySelector('#rdChatClear').click(); 1`); await sleep(80);
    ok('清空聊天记录 → localStorage/日志清掉、节目单里的主播句保留',
      await ev(`(localStorage.getItem('xuzika-radio-chat-v1:' + XZ.contactId()) || '[]') === '[]' &&
        !!document.querySelector('#rdChatLog .rd-empty') &&
        document.querySelectorAll('#rdChatLog .rd-msg').length === 0 &&
        document.querySelector('#rdQueue').textContent.indexOf('主播：') >= 0`));

    const posTarget = await ev(`(function(){
      var items = [].slice.call(document.querySelectorAll('#rdQueue .rd-qi'));
      var cur = items.findIndex(function(li){ return li.classList.contains('on'); });
      var pick = null, base = -1;
      for (var i = 0; i < items.length; i++) {
        var t = items[i].querySelector('.rd-qt').textContent;
        if (t.indexOf('主播：') === 0) continue;
        base++;
        if (i > cur && !pick) pick = { i: i, base: base };
      }
      if (!pick) {
        for (var j = 0; j < items.length; j++) {
          var t2 = items[j].querySelector('.rd-qt').textContent;
          if (t2.indexOf('主播：') !== 0) { pick = { i: j, base: 0 }; break; }
        }
      }
      if (!pick) return null;
      items[pick.i].click();
      return pick;
    })()`);
    await sleep(140);
    const posNow = await ev(`(function(){
      var cur = document.querySelector('#rdLine').textContent;
      var items = [].slice.call(document.querySelectorAll('#rdQueue .rd-qi'));
      var base = 0;
      for (var i = 0; i < items.length; i++) {
        var t = items[i].querySelector('.rd-qt').textContent;
        if (t.indexOf('主播：') === 0) continue;
        if (t === cur) break;
        base++;
      }
      var saved = JSON.parse(localStorage.getItem('xuzika-radio-v1') || '{}');
      return { cur: cur, base: base, saved: saved.pos ? saved.pos[saved.ch] : null };
    })()`);
    ok('普通句进度按正式节目单记，不把临时主播行算进去',
      !!posTarget && posNow.cur.indexOf('主播：') !== 0 && posNow.saved === posNow.base, JSON.stringify(posNow));
    await ev(`XZ.go('home'); 1`); await sleep(300);
    await ev(`XZ.go('radio'); 1`);
    ok('离开再进电台接回同一句普通节目',
      await waitFor(`!!document.querySelector('.view.rd-page') && document.querySelector('#rdLine').textContent === ${JSON.stringify(posNow.cur)}`, 6000));

    await ev(`(function(){ window.__vfOrig = XZ.MiniMax.voiceFor; XZ.MiniMax.voiceFor = function(){ return ''; }; document.dispatchEvent(new CustomEvent('xz:data')); return 1; })()`);
    await sleep(80);
    ok('聊天已接通但没绑 voice_id → 提示能聊但不会自动念',
      await ev(`document.querySelector('#rdChatHint').textContent.indexOf('voice_id') >= 0 &&
        document.querySelector('#rdChatState').textContent === '已接通'`));
    await ev(`(function(){ XZ.MiniMax.voiceFor = window.__vfOrig; document.dispatchEvent(new CustomEvent('xz:data')); return 1; })()`);
    await sleep(60);
    await ev(`(function(){ window.__isGroupOrig = XZ.isGroup; XZ.isGroup = function(){ return true; }; document.dispatchEvent(new CustomEvent('xz:data')); return 1; })()`);
    await sleep(80);
    ok('群聊里主播区明示没有单独主播、编辑与开聊都禁用',
      await ev(`document.querySelector('#rdHostState').textContent === '群聊无单独主播' &&
        document.querySelector('#rdChatHint').textContent.indexOf('群聊') >= 0 &&
        document.querySelector('#rdTopicGo').disabled === true &&
        document.querySelector('#rdHostEdit').disabled === true`));
    await ev(`(function(){ XZ.isGroup = window.__isGroupOrig; document.dispatchEvent(new CustomEvent('xz:data')); return 1; })()`);
    await sleep(80);

    const lay430 = await ev(`(function(){
      var host = document.querySelector('.rd-hostsec').getBoundingClientRect();
      var chat = document.querySelector('.rd-chatsec').getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, w: innerWidth, hr: host.right, cr: chat.right };
    })()`);
    ok('430 宽：主播设定与聊天区不横溢', lay430.sw <= lay430.w + 1 && lay430.hr <= lay430.w + 1 && lay430.cr <= lay430.w + 1, JSON.stringify(lay430));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
    await sleep(150);
    await ev(`document.querySelector('#rdHostEdit').click(); 1`); await sleep(80);
    const lay320 = await ev(`(function(){
      var host = document.querySelector('.rd-hostsec').getBoundingClientRect();
      var chat = document.querySelector('.rd-chatsec').getBoundingClientRect();
      var box = document.querySelector('#rdHostBox').getBoundingClientRect();
      var inp = document.querySelector('#rdTopicIn').getBoundingClientRect();
      var btn = document.querySelector('#rdTopicGo').getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, w: innerWidth, hr: host.right, cr: chat.right, br: box.right, ir: inp.right, gr: btn.right };
    })()`);
    ok('320 宽：主播设定与聊天区不横溢、按钮不出屏',
      lay320.sw <= lay320.w + 1 && lay320.hr <= lay320.w + 1 && lay320.cr <= lay320.w + 1 &&
      lay320.br <= lay320.w + 1 && lay320.ir <= lay320.w + 1 && lay320.gr <= lay320.w + 1, JSON.stringify(lay320));
    await ev(`document.querySelector('#rdHostClose').click(); 1`); await sleep(60);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await sleep(120);

    /* ---------- [2] TA 的日记 ---------- */
    console.log('\n[2] 反向监视：TA 的日记');
    await ev(`XZ.go('watch?tab=diary'); 1`);
    ok('监视页起来并落在 TA 的日记页签', await waitFor(`location.hash.indexOf('watch')>0 && !!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000));
    await sleep(300);
    ok('页签条含「TA 的日记」且共七枚',
      await ev(`(function(){var bs=[].map.call(document.querySelectorAll('.wv-tab'),function(b){return b.textContent;});return bs.indexOf('TA 的日记')>=0 && bs.length===7;})()`));
    ok('纸页有标题与 >=3 段（正文走 .dia-line，不再与联系人胶囊 .dia-p 撞名）',
      await ev(`(function(){var s=document.querySelector('#diaSheet');return !!s.querySelector('.dia-paper') && !!s.querySelector('.dia-title').textContent.trim() && s.querySelectorAll('.dia-line').length>=3 && s.querySelectorAll('p.dia-p').length===0;})()`));
    const sty = await ev(`(function(){
        var ln=document.querySelector('#diaSheet .dia-line'), ch=document.querySelector('#diaPeople .dia-p');
        if(!ln||!ch) return { miss: true };
        var a=getComputedStyle(ln), b=getComputedStyle(ch);
        return { lb: a.borderTopWidth, lp: a.paddingLeft, cb: b.borderTopWidth, cp: b.paddingLeft, cf: b.fontSize };
      })()`);
    ok('正文段落无胶囊边框/内距，联系人胶囊保留药丸形与 12.5px',
      !!sty && sty.lb === '0px' && sty.lp === '0px' && parseFloat(sty.cb) > 0 && parseFloat(sty.cp) >= 10 &&
      parseFloat(sty.cf) >= 12 && parseFloat(sty.cf) <= 13, JSON.stringify(sty));
    const cid = await ev(`XZ.contactId()`);
    const todayK = await ev(`XZ.Diary.todayKey()`);
    let todayTxt = await ev(`document.querySelector('#diaSheet .dia-paper').textContent`);
    ok('收尾句固定排最后一段（忙日也不会被 slice 切掉）',
      await ev(`(function(){var ls=document.querySelectorAll('#diaSheet .dia-line');if(ls.length<3)return false;
        var last=ls[ls.length-1].textContent;
        var tails=['剩下的就不写了，明天再说。','写完这一页，就该关灯了。','字写得有点歪，你看到也别笑。','今天到这儿吧。','要是你正好翻到这一页，就当我在跟你说话。','明天也照常过。'];
        return tails.indexOf(last)>=0;})()`));
    ok('今天那一页落进 data.diary[cid] 且 seen=true',
      await ev(`(function(){var b=(XZ.data.diary||{})[${JSON.stringify(cid)}]||{};var p=b[${JSON.stringify(todayK)}];return !!p && p.seen===true && Array.isArray(p.lines) && p.lines.length>=3;})()`));
    /* 系统旁白不再被算进聊天句数：先落两句真话，再塞 3 条 system 旁白，删缓存重织后句数应不变 */
    await ev(`(function(){var cid=${JSON.stringify(cid)};XZ.push('me','小字测试一句',{},cid);XZ.push('me','小字测试二句',{},cid);return 1;})()`);
    const cntBefore = await ev(`(function(){var cid=${JSON.stringify(cid)}, day=${JSON.stringify(todayK)};
      var b=(XZ.data.diary||{})[cid]||{}; delete b[day]; if(XZ.touch)XZ.touch();
      var p=XZ.Diary.peek(cid,day); var m=(p.lines.join(' ').match(/说了 (\\d+) 句话/)||[]); return m?Number(m[1]):-1;})()`);
    await ev(`(function(){for(var i=0;i<3;i++)XZ.push('system','旁白测试'+i,{},${JSON.stringify(cid)});return 1;})()`);
    const cntAfter = await ev(`(function(){var cid=${JSON.stringify(cid)}, day=${JSON.stringify(todayK)};
      var b=(XZ.data.diary||{})[cid]||{}; delete b[day]; if(XZ.touch)XZ.touch();
      var p=XZ.Diary.peek(cid,day); var m=(p.lines.join(' ').match(/说了 (\\d+) 句话/)||[]); return m?Number(m[1]):-1;})()`);
    ok('系统旁白不计入「今天你找我说了 N 句话」', cntBefore === 2 && cntBefore === cntAfter, JSON.stringify({ cntBefore, cntAfter }));
    await ev(`XZ.go('home'); 1`); await sleep(400);
    await ev(`XZ.go('watch?tab=diary'); 1`);
    await waitFor(`!!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000);
    await sleep(300);
    todayTxt = await ev(`document.querySelector('#diaSheet .dia-paper').textContent`);
    /* 造一条 20 天前的旧聊天记录：翻页下界应能越过旧的 14 天，保留全部历史 */
    await ev(`(function(){XZ.push('me','很久以前的一句',{t:Date.now()-20*86400000},${JSON.stringify(cid)});return 1;})()`);
    await ev(`XZ.go('home'); 1`); await sleep(400);
    await ev(`XZ.go('watch?tab=diary'); 1`);
    await waitFor(`!!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000);
    await sleep(300);
    await ev(`document.querySelector('#diaPrev').click(); 1`); await sleep(200);
    const yK = await ev(`XZ.Diary.dayOffsetKey(-1)`);
    ok('往前翻一天 → 生成昨天那一页、不覆盖今天',
      await ev(`(function(){var b=(XZ.data.diary||{})[${JSON.stringify(cid)}]||{};return !!b[${JSON.stringify(yK)}] && !!b[${JSON.stringify(todayK)}];})()`));
    await ev(`document.querySelector('#diaNext').click(); 1`); await sleep(200);
    ok('翻回今天同一页内容不变',
      await ev(`document.querySelector('#diaSheet .dia-paper').textContent === ${JSON.stringify(todayTxt)}`));
    /* 翻页下界＝这位联系人最早记录那天（20 天前）；写过的页全部保留，不再按 14 天删 */
    const oldDay = await ev(`XZ.Diary.dayOffsetKey(-20)`);
    const earliest = await ev(`XZ.Diary.earliestKey(${JSON.stringify(cid)})`);
    ok('earliestKey 认出最早记录日（20 天前）', earliest === oldDay, earliest + ' vs ' + oldDay);
    await ev(`(function(){for(var i=0;i<60;i++){var b=document.querySelector('#diaPrev');if(!b||b.disabled)break;b.click();}return 1;})()`);
    await sleep(700);
    const keptAll = await ev(`(function(){var b=(XZ.data.diary||{})[${JSON.stringify(cid)}]||{};var ks=Object.keys(b);return { n: ks.length, hasOld: !!b[${JSON.stringify(oldDay)}], hasNew: !!b[${JSON.stringify(todayK)}] };})()`);
    ok('能一路翻到最早记录那天（20 天前）并停在最早一天',
      await ev(`document.querySelector('#diaPrev').disabled === true &&
        document.querySelector('#diaDay').textContent.trim() === XZ.Diary.dayLabel(${JSON.stringify(oldDay)})`));
    ok('超过 14 天的历史页全部保留（>=21 页，不再按 14 天删）', keptAll.n >= 21 && keptAll.hasOld && keptAll.hasNew, JSON.stringify(keptAll));
    ok('页脚写最早日期与页数（不再写固定天数上限）',
      await ev(`(function(){var t=document.querySelector('#diaFoot').textContent;return t.indexOf('最早到') >= 0 && t.indexOf(XZ.Diary.dayLabel(${JSON.stringify(oldDay)})) >= 0 && t.indexOf('天') < 0;})()`));
    await ev(`(function(){for(var i=0;i<60;i++){var b=document.querySelector('#diaNext');if(!b||b.disabled)break;b.click();}return 1;})()`);
    await sleep(300);
    ok('一路翻回今天', await ev(`document.querySelector('#diaNext').disabled === true && document.querySelector('#diaDay').textContent.indexOf('今天') >= 0`));
    /* 记住上次看的日期与联系人（离开监视页再进来不重置） */
    await ev(`document.querySelector('#diaPrev').click(); 1`); await sleep(120);
    await ev(`document.querySelector('#diaPrev').click(); 1`); await sleep(120);
    const keptLabel = await ev(`document.querySelector('#diaDay').textContent.trim()`);
    await ev(`XZ.go('home'); 1`); await sleep(450);
    await ev(`XZ.go('watch?tab=diary'); 1`);
    await waitFor(`!!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000);
    await sleep(300);
    ok('重进监视页记住上次看的日期（停在前天，不重置回今天）',
      await ev(`document.querySelector('#diaDay').textContent.trim() === ${JSON.stringify(keptLabel)}`));
    const c2id = await ev(`XZ.addContact({name:'记忆测试'}).id`);
    await ev(`XZ.go('home'); 1`); await sleep(450);
    await ev(`XZ.go('watch?tab=diary'); 1`);
    await waitFor(`!!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000);
    await sleep(300);
    await ev(`(function(){var b=document.querySelector('#diaPeople .dia-p[data-dcid="${c2id}"]');if(b)b.click();return b?1:0;})()`);
    await sleep(150);
    await ev(`XZ.go('home'); 1`); await sleep(450);
    await ev(`XZ.go('watch?tab=diary'); 1`);
    await waitFor(`!!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000);
    await sleep(300);
    ok('重进监视页记住上次看的联系人（仍选中第二位）',
      await ev(`(function(){var on=document.querySelector('#diaPeople .dia-p.on');return !!on && on.getAttribute('data-dcid') === ${JSON.stringify(c2id)};})()`));
    /* 还原：选回 c0、翻回今天、删掉测试联系人 */
    await ev(`(function(){var b=document.querySelector('#diaPeople .dia-p[data-dcid="${cid}"]');if(b)b.click();return 1;})()`);
    await sleep(150);
    await ev(`(function(){for(var i=0;i<60;i++){var b=document.querySelector('#diaNext');if(!b||b.disabled)break;b.click();}return 1;})()`);
    await sleep(250);
    await ev(`XZ.delContact(${JSON.stringify(c2id)}); 1`);

    /* ---------- [3] 小屋已撤场 ---------- */
    console.log('\n[3] 小屋已撤场：联系人主页只剩六枚页签');
    await ev(`XZ.go('profile?cid=' + encodeURIComponent(${JSON.stringify(cid)})); 1`);
    ok('联系人主页起来且只有六枚页签、没有「小屋」',
      await waitFor(`!!document.querySelector('.view.pfpage') && document.querySelectorAll('.pf-tab').length===6 && !document.querySelector('.pf-tab[data-k="room"]')`, 8000));
    await sleep(350);
    ok('小屋场景和面板不再渲染，XZ.pfRoomOf 已移除',
      await ev(`!document.querySelector('.rm-scene') && !document.querySelector('.rm-slot') && typeof XZ.pfRoomOf === 'undefined' && typeof XZ.pfRoomSet === 'undefined'`));
    await sleep(900);

    /* ---------- [4] 刷新后留存 ---------- */
    console.log('\n[4] 刷新后留存');
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '2#/home' });
    await waitFor(`location.search.indexOf(${JSON.stringify(tok)}2) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000);
    await sleep(450);
    await clearOverlays();
    await ev(`XZ.go('profile?cid=' + encodeURIComponent(${JSON.stringify(cid)})); 1`);
    await waitFor(`!!document.querySelector('.view.pfpage') && document.querySelectorAll('.pf-tab').length===6`, 10000);
    await sleep(300);
    ok('刷新后联系人主页仍没有「小屋」页签',
      await ev(`!document.querySelector('.pf-tab[data-k="room"]') && document.querySelectorAll('.pf-tab').length===6`),
      await ev(`location.hash + ' / ' + (document.querySelector('.view') ? document.querySelector('.view').className : 'no-view')`));
    await ev(`XZ.go('watch?tab=diary'); 1`);
    await waitFor(`!!document.querySelector('.view.wv-page') && !document.querySelector('[data-wtab-body="diary"]').hidden`, 8000);
    await sleep(300);
    ok('刷新后日记还在且内容不漂',
      await ev(`document.querySelector('#diaSheet .dia-paper').textContent === ${JSON.stringify(todayTxt)}`));
    ok('刷新后主播设定还在（AI 出题世界观与联系人的人设一份）',
      await ev(`!!XZ.AskAI && XZ.AskAI.cfg().worldview === '海边小城，冬天很长' &&
        XZ.AskAI.personaOf(${JSON.stringify(cid)}) === '说话慢、爱讲旧事的电台主播'`));

    console.log('\n[5] 控制台：' + errors.length + ' 条异常');
    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL 异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 挂' + (process.env.XZ_SERVE === 'dist' ? '  [dist]' : ''));
    process.exit(fail ? 1 : 0);
  }
})();

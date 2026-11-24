/* ===========================================================
   _smoke_pl_together.cjs — 一起听（播放器精简版，2026-11-18）
   跑法：先起 8766（python -m http.server 8766），再 node tools/_smoke_pl_together.cjs

   量七族（全部带反向对照）：
   [A] 源级：index.html 两件都引且在 app 之前 ∶ 路由＋抽屉入口 ∶ 聊天四处接线 ∶
       own-only 哨兵（源里不许出现任何公开 meting 地址——口径不得回潮）
   [B] 曲库与播放：本机文件（真 wav 字节走 idb）∶ 直链（非法链拒收＝反向）∶
       网易云 own-only（没填＝这一路不出现＝反向；填了 mock 接口＝搜歌/收歌/播放全通）
   [C] TA 侧：回完话掷邀你听（reqProb=0 ＝反向；正在放歌不邀＝反向）∶
       点聊天卡＝进播放器页且真在响 ∶ 曲终切歌（taNextProb=100 说了那句话 ＝正向；
       两格都 0 时按模式自动接下一首＝反向基线）∶ 曲终收藏 ∶ 摘一句（没接口＝反向）
   [D] 我邀 TA：卡落聊天 ∶ TA 用普通气泡答（70/30 两侧都算数）
   [E] 贴底小面板：在放且不在播放器页＝浮着；进播放器页＝收起；刷新后曲库还在
   [F] 设置面板与记账（2026-11-18 晚）：弹层四节齐全 ∶ 概率改了就落（越界夹回＝反向）∶
       「让 TA 全权选歌」预设 ∶ 音量档 ∶ 定时停止真停＋道晚安 ∶ 中段搭话走字卡库
       （taSayProb=0 不搭＝反向）∶ 当前句词（没词不显＝反向）∶ TA 的歌单（清空收起＝反向）∶
       自传 .lrc（认不出标签不收＝反向）∶ 「测一下」真敲接口 ∶ 音乐卡统计（2026-11-19 起动态时间线不摞一起听＝用户圈图直派）
   [G] 贴链接（2026-11-18 晚二批）：网易云歌曲三种壳＋歌单都认、音频直链不误认 ∶
       没配接口也能放（贴歌走网易外链，mock 302 到 wav）∶ 外链不通＝照实不响（反向）∶
       配了接口先取详情再放 ∶ 贴歌单整单导入、再导去重（反向）∶ 没接口导歌单＝照实拒（反向）∶
       接口回空 url（版权/VIP）＝照实不响（反向）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pl-smoke-' + Date.now());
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

/* 一段 8 秒的真 wav（440Hz 细正弦）：本机文件与 mock 接口的音频流都用它。 */
function wavBuf(seconds) {
  const rate = 8000, n = seconds * rate;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * 440 * i / rate)), 44 + i * 2);
  return buf;
}
const WAV = wavBuf(8);

/* mock「自己那台」网易云接口：search ∶ song/url/v1 ∶ lyric ∶ 音频流，四口齐全。
   testHits 专数「测一下」那枚按钮发来的测试搜索（keywords=测试），F15 用。 */
let MOCK = 0, testHits = 0;
function startMock() {
  return new Promise((res) => {
    const srv = http.createServer((rq, rs) => {
      const u = rq.url.split('?')[0];
      const cors = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
      if (u === '/search') {
        if (rq.url.indexOf('%E6%B5%8B%E8%AF%95') >= 0) testHits++;
        rs.writeHead(200, cors);
        rs.end(JSON.stringify({ result: { songs: [{ id: 9001, name: '量具的歌', artists: [{ name: '量具歌手' }], duration: 8000 }] } }));
      } else if (u === '/song/url/v1') {
        /* 9002＝刻意不给声音（版权/VIP 的反向样本）：data[0].url=null，真接口同形 */
        const sid = (rq.url.match(/[?&]id=(\d+)/) || [])[1];
        rs.writeHead(200, cors);
        rs.end(JSON.stringify({ data: [{ url: sid === '9002' ? null : 'http://127.0.0.1:' + MOCK + '/song.wav' }] }));
      } else if (u === '/song/detail') {
        rs.writeHead(200, cors);
        rs.end(JSON.stringify({ songs: [{ id: 9001, name: '量具的歌', ar: [{ name: '量具歌手' }], dt: 8000,
          al: { picUrl: 'https://p2.music.126.net/fake-cover.jpg' }, fee: 8 }] }));
      } else if (u === '/playlist/track/all') {
        rs.writeHead(200, cors);
        rs.end(JSON.stringify({ songs: [
          { id: 9101, name: '单曲甲', ar: [{ name: '量具歌手' }], dt: 8000, al: { picUrl: 'https://p2.music.126.net/cover-9101.jpg' }, fee: 1 },
          { id: 9102, name: '单曲乙', ar: [{ name: '量具歌手' }], dt: 8000, al: { picUrl: 'https://p2.music.126.net/cover-9102.jpg' }, fee: 0 }
        ] }));
      } else if (u === '/song/media/outer/url') {
        /* 网易外链跳转（生产是 302 到 CDN）：mock 照 CDN 说话，跳到本地 wav。
           没配接口的单首播放走的就是这一口。 */
        rs.writeHead(302, { Location: 'http://127.0.0.1:' + MOCK + '/song.wav', 'Access-Control-Allow-Origin': '*' });
        rs.end();
      } else if (u === '/lyric') {
        rs.writeHead(200, cors);
        rs.end(JSON.stringify({ lrc: { lyric: '[00:01.00]第一句量具歌词\n[00:02.00]第二句量具歌词\n[00:03.00]第三句量具歌词\n[00:04.00]第四句量具歌词' } }));
      } else if (u === '/song.wav') {
        /* ⚠ 必须正确应答 Range（206）：Chrome 的媒体引擎 seek 时会发 Range 请求，
           回 200 全量＝引擎把这条连接当坏响应、currentTime 被打回半路（量具 C3 抓的正是它）。
           真·NeteaseCloudMusicApi 背后的 CDN 本来就支持 Range，mock 照它说话。 */
        const range = rq.headers.range;
        if (range) {
          const m = String(range).match(/bytes=(\d*)-(\d*)/);
          let start = m && m[1] ? parseInt(m[1], 10) : 0;
          let end = m && m[2] ? parseInt(m[2], 10) : WAV.length - 1;
          if (!isFinite(start) || start >= WAV.length) { rs.writeHead(416); rs.end(); return; }
          end = Math.min(end, WAV.length - 1);
          const chunk = WAV.slice(start, end + 1);
          rs.writeHead(206, {
            'Content-Type': 'audio/wav',
            'Content-Range': 'bytes ' + start + '-' + end + '/' + WAV.length,
            'Content-Length': chunk.length,
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*'
          });
          rs.end(chunk);
        } else {
          rs.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': WAV.length, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' });
          rs.end(WAV);
        }
      } else { rs.writeHead(404); rs.end(); }
    });
    srv.listen(0, '127.0.0.1', () => { MOCK = srv.address().port; res(srv); });
  });
}

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  /* ---------- [A] 源级 ---------- */
  console.log('\n[A] 源级');
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appjs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const chatjs = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const pljs = fs.readFileSync(path.join(ROOT, 'js/player.js'), 'utf8');
  const iPl = idx.indexOf('js/player.js'), iVp = idx.indexOf('js/view-player.js'), iApp = idx.indexOf('js/app.js');
  ok('A1 index.html 引了 player.js 与 view-player.js，且都在 app.js 之前',
    iPl > 0 && iVp > iPl && iApp > iVp, 'player@' + iPl + ' view@' + iVp + ' app@' + iApp);
  ok('A2 路由认 #/player；侧边栏「其他功能」摆「一起听」入口（2026-11-20 从联系人主页音乐页签搬回）',
    /player:\s*'ViewPlayer'/.test(appjs) && /\{ k: 'player'/.test(appjs) && /k === 'player'\) XZ\.go\('player'\)/.test(appjs));
  ok('A3 聊天四处接线：plinv 分发 ∶ 卡签名 ∶ 点击代理 ∶ 回复链两处钩子（各带守卫＝两处调用）',
    /kind === 'plinv'/.test(chatjs) && /m\.plinv \? JSON\.stringify\(m\.plinv\)/.test(chatjs) &&
    /data-plinv/.test(chatjs) &&
    (chatjs.match(/XZ\.plAfterReply\(/g) || []).length >= 2);
  /* own-only 口径的哨兵：本仓不内置任何公开接口的**主机名**（meting 这个词允许出现在注释里）。 */
  ok('A4 own-only 哨兵：player.js 里不许出现公开接口主机名（口径不得回潮）',
    !/injahow|qijieya|i-meto|vkeys\.cn|moeyao|vercel\.app/i.test(pljs));

  /* ---------- mock 接口与浏览器 ---------- */
  const mockSrv = await startMock();
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    /* 量具没有用户手势：放行自动播放，不然 play() 全被拦＝「真在响」量不了 */
    '--autoplay-policy=no-user-gesture-required',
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
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async () => {
      await send('Page.navigate', { url: BASE + '?_pl=' + Date.now() + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view') && typeof XZ.plRoot === 'function'`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    const WAVB64 = WAV.toString('base64');

    /* ---------- [B] 曲库与播放 ---------- */
    console.log('\n[B] 曲库与播放');
    const addFile = await ev(`(async function(){
      var u8 = Uint8Array.from(atob('${WAVB64}'), function(c){ return c.charCodeAt(0); });
      var f = new File([u8], '量具的歌.wav', { type: 'audio/wav' });
      var r = await XZ.plAddFiles([f]);
      return JSON.stringify(r);
    })()`);
    ok('B1 本机文件收进曲库（真 wav 字节走 idb）', JSON.parse(addFile).ok === 1, addFile);
    const tFile = JSON.parse(await ev(`JSON.stringify(XZ.plTracks().map(function(t){return {id:t.id,src:t.src,name:t.name};}))`))[0];
    ok('B2 曲单一条，来源标「本机」', tFile && tFile.src === 'file', JSON.stringify(tFile));
    const playFile = await ev(`XZ.plPlay('${tFile.id}').then(function(ok){ return ok && XZ.plPos().playing; })`);
    ok('B3 本机文件真在响', playFile === true, String(playFile));
    const rowOn = await ev(`XZ.go('player'); (function(){ return new Promise(function(res){ setTimeout(function(){
      res({ rows: document.querySelectorAll('.pl-row').length, on: !!document.querySelector('.pl-row.on'), view: document.body.dataset.view });
    }, 300); }); })()`);
    ok('B4 播放器页：曲单行在位且正在播那行点亮', rowOn.rows === 1 && rowOn.on === true && rowOn.view === 'player', JSON.stringify(rowOn));

    const badLink = await ev(`String(XZ.plAddLink('notaurl'))`);
    ok('B5 反向：不是 http(s) 的直链当场拒收', badLink === 'null', badLink);
    await ev(`XZ.plAddLink('http://127.0.0.1:${MOCK}/song.wav', '量具直链'); XZ.touch();`);
    const tLink = JSON.parse(await ev(`JSON.stringify(XZ.plTracks().filter(function(t){return t.src==='link';}))`))[0];
    const playLink = await ev(`XZ.plPlay('${tLink.id}').then(function(ok){ return ok && XZ.plPos().playing; })`);
    ok('B6 直链真在响', playLink === true, String(playLink));
    await ev(`XZ.plToggle();`);

    /* 网易云 own-only */
    const noApi = await ev(`(function(){
      var base = XZ.plNcmBase();
      XZ.go('player');
      return new Promise(function(res){ setTimeout(function(){
        res({ base: base, rowHidden: document.getElementById('plNcmRow').hidden,
              note: document.getElementById('plNcmNote').textContent.length > 10 });
      }, 250); });
    })()`);
    ok('B7 反向：没填接口＝own-only 收起网易云那一路（页面写清怎么弄）',
      noApi.base === '' && noApi.rowHidden === true && noApi.note === true, JSON.stringify(noApi));
    await ev(`XZ.plCfg().ncmApi = 'http://127.0.0.1:${MOCK}'; XZ.touch();`);
    await sleep(250);
    const apiOn = await ev(`({ row: !document.getElementById('plNcmRow').hidden, base: XZ.plNcmBase() })`);
    ok('B8 填了自己那台＝网易云那一路出现（且 base 只认自己那台）',
      apiOn.row === true && apiOn.base === 'http://127.0.0.1:' + MOCK, JSON.stringify(apiOn));
    await ev(`document.getElementById('plNcmIn').value = '量具'; document.getElementById('plNcmBtn').click();`);
    await sleep(600);
    const searched = await ev(`(function(){
      var rows = document.querySelectorAll('.pl-res-row');
      if (rows.length !== 1) return { n: rows.length };
      rows[0].querySelector('[data-cv]').click();
      var t = XZ.plTracks().filter(function(x){ return x.src === 'ncm'; })[0];
      return { n: rows.length, t: t ? { nid: t.nid, name: t.name, dur: t.dur } : null };
    })()`);
    ok('B9 mock 接口搜得到、收得进（歌号 ∶ 歌名 ∶ 时长都落库）',
      searched.n === 1 && searched.t && searched.t.nid === '9001' && searched.t.name === '量具的歌' && searched.t.dur === 8, JSON.stringify(searched));
    const tNcmId = await ev(`(XZ.plTracks().find(function(x){ return x.src === 'ncm'; }) || {}).id || ''`);
    const playNcm = await ev(`XZ.plPlay(${JSON.stringify(tNcmId)}).then(function(ok){ return ok && XZ.plPos().playing; })`);
    ok('B10 网易云那路经自己那台接口真在响', playNcm === true, String(playNcm));

    /* ---------- [C] TA 侧 ---------- */
    console.log('\n[C] TA 侧');
    /* 摘一句：ncm 曲目进度过 30% 掷一次（lyricProb=100；接口有词）。轮询等它落地（最多 5 秒）。 */
    await ev(`XZ.plCfg().lyricProb = 100; XZ.data.player.lastLyricAt = 0; XZ.touch();`);
    await ev(`XZ.plSeek(0.5)`);
    const lyric = await ev(`(new Promise(function(res){ var n0 = 0;
      (function poll(){
        var ms = XZ.chat().msgs, hit = null;
        ms.forEach(function(m){ if (m.from === 'ta' && m.text && m.text.indexOf('量具歌词') >= 0) hit = m; });
        if (hit) return res({ hit: true, text: hit.text });
        if (++n0 > 20) return res({ hit: false, done: !!XZ.data.player.lyricDone[XZ.plRoot().current], cur: XZ.plCur() && XZ.plCur().src, pos: XZ.plPos() });
        setTimeout(poll, 250);
      })();
    }))`);
    ok('C1 摘一句：有接口有词＝TA 借这首说话（带——落款）', lyric.hit === true && /—— 量具的歌/.test(lyric.text || ''), JSON.stringify(lyric).slice(0, 120));
    const lyricOnce = await ev(`XZ.plSeek(0.9); (new Promise(function(res){ setTimeout(function(){
      var ms = XZ.chat().msgs, n = 0;
      ms.forEach(function(m){ if (m.text && m.text.indexOf('量具歌词') >= 0) n++; });
      res(n);
    }, 600); }))`);
    ok('C2 反向：同一首只摘一次（进度再过线也不再摘）', lyricOnce === 1, String(lyricOnce));

    /* 曲终：两格都 0 ＝按模式自动接下一首（反向基线：TA 不插手也不断音）。
     ⚠ seek 助手：切歌后 metadata 未就绪的窗口里给 currentTime 赋值会被浏览器**静默忽略**
       （C3 上一版就栽在这：seek 没生效＝永远等不到 ended）。所以 seek 后必须回读确认真到了尾部，
       没到位就等 150ms 再试；期间若已经自然切走（ended 自己响了）也算达成。 */
    async function seekToEnd(id) {
      return await ev(`(async function(){
        var id = ${JSON.stringify(id)};
        var last = null;
        for (var i = 0; i < 20; i++) {
          if (XZ.plRoot().current !== id) return 'switched';
          var pos = XZ.plPos();
          last = { cur: Math.round(pos.cur * 10) / 10, metaDur: pos.metaDur, on: pos.playing };
          if (pos.metaDur > 0) {
            XZ.plSeek(0.998);
            if (XZ.plPos().cur >= pos.metaDur * 0.9) return 'seeked';
          }
          await new Promise(function(r){ setTimeout(r, 150); });
        }
        return 'timeout:' + JSON.stringify(last);
      })()`);
    }
    await ev(`XZ.plCfg().taNextProb = 0; XZ.plCfg().taRandProb = 0; XZ.plCfg().taFavProb = 0; XZ.touch();`);
    const beforeEnd = await ev(`XZ.plRoot().current`);
    const seekR = await seekToEnd(beforeEnd);
    const switched = await ev(`(new Promise(function(res){
      var n0 = 0;
      (function poll(){
        var cur = XZ.plRoot().current;
        if (cur !== ${JSON.stringify(beforeEnd)}) return res({ switched: true, cur: cur.slice(-6), playing: XZ.plPos().playing });
        if (++n0 > 20) return res({ switched: false, cur: cur.slice(-6), playing: XZ.plPos().playing });
        setTimeout(poll, 200);
      })();
    }))`);
    ok('C3 反向基线：曲终 TA 两格全 0＝按顺序自己接下一首，音乐不断',
      seekR !== 'timeout' && switched.switched === true && switched.playing === true,
      JSON.stringify({ beforeEnd: beforeEnd.slice(-6), seek: seekR, switched: switched }));

    /* 曲终 TA 切歌（taNextProb=100）：会说话 ∶ 会换曲 ∶ fav 独立掷（同一发上两件事，一起等） */
    await ev(`XZ.plCfg().taNextProb = 100; XZ.plCfg().taFavProb = 100; XZ.data.player.lastInviteAt = 0; XZ.touch();`);
    const favTrackId = await ev(`XZ.plRoot().current`);
    const seekR2 = await seekToEnd(favTrackId);
    const endTa = await ev(`(new Promise(function(res){
      var n0 = 0;
      (function poll(){
        var said = 0;
        XZ.chat().msgs.forEach(function(m){ if (m.from === 'ta' && m.text && m.text.indexOf('《') >= 0) said++; });
        var t = XZ.plById(${JSON.stringify(favTrackId)});
        if ((said >= 1 && t && t.fav) || ++n0 > 20) return res({ said: said, fav: t ? !!t.fav : null, cur: XZ.plRoot().current.slice(-6) });
        setTimeout(poll, 200);
      })();
    }))`);
    ok('C4 曲终 TA 替你切歌＝说了那句话（带《歌名》）', seekR2 !== 'timeout' && endTa.said >= 1, JSON.stringify({ seek: seekR2, endTa: endTa }));
    ok('C5 曲终 TA 帮你收藏＝t.fav 记一笔', endTa.fav === true, JSON.stringify(endTa));

    /* TA 邀你一起听：reqProb=100 ∶ 冷却清零 ∶ 静止时才邀 */
    await ev(`XZ.plStopAll(); XZ.plCfg().reqProb = 100; XZ.plCfg().coolMin = 1; XZ.data.player.lastInviteAt = 0; XZ.touch();`);
    const invBefore = await ev(`XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv'; }).length`);
    const cidNow = await ev(`XZ.contactId()`);
    await ev(`XZ.plAfterReply(${JSON.stringify(cidNow)})`);
    await sleep(2600);
    const inv = await ev(`(function(){
      var ms = XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'ta'; });
      var last = ms[ms.length - 1];
      return { n: ms.length, has: !!last, name: last && last.plinv && last.plinv.name || '' };
    })()`);
    ok('C6 TA 回完话掷中＝聊天里落一枚邀你听的卡', inv.n === invBefore + 1 && !!inv.has, JSON.stringify(inv));
    /* 反向一：正在放歌不邀；反向二：reqProb=0 不邀 */
    const revPlay = await ev(`(async function(){
      await XZ.plPlay(XZ.plTracks()[0].id);
      XZ.data.player.lastInviteAt = 0;
      var n0 = XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'ta'; }).length;
      XZ.plAfterReply(XZ.contactId());
      await new Promise(function(r){ setTimeout(r, 2400); });
      var n1 = XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'ta'; }).length;
      XZ.plToggle();
      return n1 - n0;
    })()`);
    ok('C7 反向：正在放歌不打断、不邀', revPlay === 0, String(revPlay));
    const revProb = await ev(`(async function(){
      XZ.plCfg().reqProb = 0; XZ.data.player.lastInviteAt = 0; XZ.touch();
      var n0 = XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'ta'; }).length;
      XZ.plAfterReply(XZ.contactId());
      await new Promise(function(r){ setTimeout(r, 2400); });
      return XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'ta'; }).length - n0;
    })()`);
    ok('C8 反向：reqProb=0＝永不邀', revProb === 0, String(revProb));

    /* 点聊天卡＝进播放器页且真在响 */
    await ev(`XZ.go('home');`);
    await sleep(400);
    const clickCard = await ev(`(function(){
      var card = document.querySelector('.pl-card[data-plinv]');
      if (!card) return { found: false };
      card.click();
      return new Promise(function(res){ setTimeout(function(){
        res({ found: true, view: document.body.dataset.view, playing: XZ.plPos().playing });
      }, 900); });
    })()`);
    ok('C9 点聊天里的邀请卡＝进播放器页且真在响',
      clickCard.found === true && clickCard.view === 'player' && clickCard.playing === true, JSON.stringify(clickCard));

    /* ---------- [D] 我邀 TA ---------- */
    console.log('\n[D] 我邀 TA');
    const invMy = await ev(`(function(){
      var cur = XZ.plCur();
      var n0 = XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'me'; }).length;
      XZ.plInviteMy(cur.id);
      var ms = XZ.chat().msgs;
      var last = ms[ms.length - 1];
      return { n0: n0, n1: XZ.chat().msgs.filter(function(m){ return m.kind === 'plinv' && m.from === 'me'; }).length,
               cap: last && last.plinv && last.plinv.name || '' };
    })()`);
    ok('D1 我邀 TA＝「我发出」的卡落聊天', invMy.n1 === invMy.n0 + 1 && !!invMy.cap, JSON.stringify(invMy));
    const taReply = await ev(`(new Promise(function(res){ setTimeout(function(){
      var ms = XZ.chat().msgs;
      var tail = ms.slice(-4).some(function(m){ return m.from === 'ta' && m.text && m.text.length > 0; });
      res(tail);
    }, 4600); }))`);
    ok('D2 TA 过一会儿用普通气泡答（答应 ∶ 先不听，两侧都算数）', taReply === true, String(taReply));

    /* ---------- [E] 贴底小面板与持久 ---------- */
    console.log('\n[E] 贴底小面板与持久');
    const floatOn = await ev(`(function(){
      XZ.go('home');
      return new Promise(function(res){ setTimeout(function(){
        var f = document.querySelector('.pl-float');
        res({ on: !!f, nm: f ? f.querySelector('.plf-nm').textContent : '', view: document.body.dataset.view });
      }, 350); });
    })()`);
    ok('E1 在放且不在播放器页＝贴底小面板浮着（带歌名）', floatOn.on === true && !!floatOn.nm && floatOn.view === 'chuanxun', JSON.stringify(floatOn));
    const floatOff = await ev(`(function(){
      XZ.go('player');
      return new Promise(function(res){ setTimeout(function(){
        res({ on: !!document.querySelector('.pl-float') });
      }, 350); });
    })()`);
    ok('E2 反向：进播放器页＝小面板收起（不跟自家页面叠一层）', floatOff.on === false, JSON.stringify(floatOff));

    /* ---------- [F] 设置面板与记账 ---------- */
    console.log('\n[F] 设置面板与记账');
    const setOpen = await ev(`(function(){
      document.querySelector('.pl-bar [data-act="set"]').click();
      return new Promise(function(res){ setTimeout(function(){
        res({
          sheet: !!document.querySelector('.sheet'),
          req: !!document.getElementById('psReq'), say: !!document.getElementById('psSay'),
          cool: !!document.getElementById('psCool'), vol: !!document.getElementById('psVol'),
          seg: !!document.getElementById('psSleepSeg'), dj: !!document.getElementById('psDJ'),
          test: !!document.getElementById('psTest'), lyrM: !!document.getElementById('psLyrM')
        });
      }, 300); });
    })()`);
    ok('F1 设置弹层四节齐全：概率 ∶ 冷却 ∶ 摘句行数 ∶ 音量 ∶ 定时 seg ∶ 全权预设 ∶ 测一下',
      setOpen.sheet === true && setOpen.req === true && setOpen.say === true && setOpen.cool === true &&
      setOpen.vol === true && setOpen.seg === true && setOpen.dj === true && setOpen.test === true && setOpen.lyrM === true,
      JSON.stringify(setOpen));
    const pctSave = await ev(`(function(){
      var inp = document.getElementById('psReq');
      inp.value = '42';
      inp.dispatchEvent(new Event('change'));
      return XZ.plCfg().reqProb;
    })()`);
    ok('F2 概率格改了就落（reqProb 42）', pctSave === 42, String(pctSave));
    const pctClamp = await ev(`(function(){
      var inp = document.getElementById('psReq');
      inp.value = '300';
      inp.dispatchEvent(new Event('change'));
      return XZ.plCfg().reqProb;
    })()`);
    ok('F3 反向：越界当场夹回（300→100）', pctClamp === 100, String(pctClamp));
    const dj = await ev(`(function(){
      document.getElementById('psDJ').click();
      return { next: XZ.plCfg().taNextProb, rand: XZ.plCfg().taRandProb,
               nextIn: document.getElementById('psNext').value, randIn: document.getElementById('psRand').value };
    })()`);
    ok('F4 「让 TA 全权选歌」＝切 70 ∶ 随手 30（面板两枚同步亮）',
      dj.next === 70 && dj.rand === 30 && Number(dj.nextIn) === 70 && Number(dj.randIn) === 30, JSON.stringify(dj));
    const volSet = await ev(`(function(){
      var r = document.getElementById('psVol');
      r.value = '30';
      r.dispatchEvent(new Event('input'));
      r.dispatchEvent(new Event('change'));
      return XZ.plCfg().vol;
    })()`);
    ok('F5 音量档：input 动现场、change 落存（30）', volSet === 30, String(volSet));
    const volClamp = await ev(`(function(){ var n = XZ.plVol(300); return { n: n, cfg: XZ.plCfg().vol }; })()`);
    ok('F6 反向：音量越界夹回（300→100）', volClamp.n === 100 && volClamp.cfg === 100, JSON.stringify(volClamp));
    const slSet = await ev(`(function(){
      document.querySelector('#psSleepSeg [data-v="30"]').click();
      var at = XZ.plCfg().sleepAt;
      return { at: at, left: at - Date.now(), say: document.getElementById('psSleepVal').textContent };
    })()`);
    ok('F7 「陪你到睡着」30 分档＝落绝对时刻＋倒计时一句',
      slSet.at > Date.now() && slSet.left > 29 * 60000 && slSet.left <= 30 * 60000 + 2000 && /后停/.test(slSet.say),
      JSON.stringify(slSet));
    const slFire = await ev(`(async function(){
      await XZ.plPlay(XZ.plTracks()[0].id);
      var g0 = XZ.chat().msgs.filter(function(m){ return /晚安/.test(m.text || ''); }).length;
      XZ.plCfg().sleepAt = Date.now() + 800; XZ.touch();
      for (var i = 0; i < 40; i++) {
        await new Promise(function(r){ setTimeout(r, 250); });
        var g1 = XZ.chat().msgs.filter(function(m){ return /晚安/.test(m.text || ''); }).length;
        if (!XZ.plCfg().sleepAt && !XZ.plPos().playing && g1 > g0) return { fired: true };
      }
      return { fired: false, sleepAt: XZ.plCfg().sleepAt, playing: XZ.plPos().playing };
    })()`);
    ok('F8 到点真停：渐弱停声＋清钟＋道一声晚安', slFire.fired === true, JSON.stringify(slFire));

    /* 中段搭话：一条干净的直链轨，概率拉满；反向再一条概率归零。
       2026-11-20 出厂预设卡清空后，主字卡池得自己建，否则抽不到话（fixture 缺口，不是产品 bug）。 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '一起听搭话测试', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['中段搭话的一句']);
      XZ.touch(); return true;
    })()`);
    const tSay = JSON.parse(await ev(`(function(){
      var t = XZ.plAddLink('http://127.0.0.1:${MOCK}/song.wav', '量具的中段话');
      return JSON.stringify({ id: t.id });
    })()`));
    const sayHit = await ev(`(async function(){
      XZ.plCfg().taSayProb = 100; XZ.plCfg().lyricProb = 0; XZ.plCfg().taNextProb = 0; XZ.plCfg().taRandProb = 0; XZ.plCfg().taFavProb = 0; XZ.touch();
      var cid = XZ.contactId();
      var n0 = XZ.chat(cid).msgs.filter(function(m){ return m.from === 'ta' && m.text; }).length;
      await XZ.plPlay(${JSON.stringify(tSay.id)});
      /* metadata 没就绪时 seek 会被静默忽略（C3 的坑）：seek 后回读确认真过 45% */
      for (var i = 0; i < 20; i++) {
        var pos = XZ.plPos();
        if (pos.metaDur > 0) { XZ.plSeek(0.5); if (XZ.plPos().cur >= pos.metaDur * 0.45) break; }
        await new Promise(function(r){ setTimeout(r, 150); });
      }
      for (var j = 0; j < 16; j++) {
        await new Promise(function(r){ setTimeout(r, 250); });
        var n1 = XZ.chat(cid).msgs.filter(function(m){ return m.from === 'ta' && m.text; }).length;
        if (n1 > n0) return { said: true, done: !!XZ.plRoot().chatDone[${JSON.stringify(tSay.id)}] };
      }
      return { said: false, done: !!XZ.plRoot().chatDone[${JSON.stringify(tSay.id)}] };
    })()`);
    ok('F9 听到中段搭一句：taSayProb=100＝从主字卡库抽一句进聊天',
      sayHit.said === true && sayHit.done === true, JSON.stringify(sayHit));
    const tSay2 = JSON.parse(await ev(`(function(){
      var t = XZ.plAddLink('http://127.0.0.1:${MOCK}/song.wav', '量具的中段反话');
      return JSON.stringify({ id: t.id });
    })()`));
    const sayRev = await ev(`(async function(){
      XZ.plCfg().taSayProb = 0; XZ.touch();
      var cid = XZ.contactId();
      var n0 = XZ.chat(cid).msgs.filter(function(m){ return m.from === 'ta' && m.text; }).length;
      await XZ.plPlay(${JSON.stringify(tSay2.id)});
      for (var i = 0; i < 20; i++) {
        var pos = XZ.plPos();
        if (pos.metaDur > 0) { XZ.plSeek(0.5); if (XZ.plPos().cur >= pos.metaDur * 0.45) break; }
        await new Promise(function(r){ setTimeout(r, 150); });
      }
      await new Promise(function(r){ setTimeout(r, 1500); });
      var n1 = XZ.chat(cid).msgs.filter(function(m){ return m.from === 'ta' && m.text; }).length;
      XZ.plStopAll();
      return n1 - n0;
    })()`);
    ok('F10 反向：taSayProb=0＝中段不搭话', sayRev === 0, String(sayRev));

    const lyrDom = await ev(`(async function(){
      XZ.go('player');
      await new Promise(function(r){ setTimeout(r, 350); });
      var t = XZ.plTracks().filter(function(x){ return x.src === 'ncm'; })[0];
      await XZ.plPlay(t.id);
      for (var i = 0; i < 20; i++) {
        var pos = XZ.plPos();
        if (pos.metaDur > 0) { XZ.plSeek(0.5); if (XZ.plPos().cur >= pos.metaDur * 0.45) break; }
        await new Promise(function(r){ setTimeout(r, 150); });
      }
      await new Promise(function(r){ setTimeout(r, 350); });
      var el = document.getElementById('plLyr');
      var withLyric = { hidden: el.hidden, txt: el.textContent };
      var t2 = XZ.plTracks().filter(function(x){ return x.src === 'file'; })[0];
      await XZ.plPlay(t2.id);
      await new Promise(function(r){ setTimeout(r, 350); });
      return { withLyric: withLyric, withoutHidden: document.getElementById('plLyr').hidden };
    })()`);
    ok('F11 正在播当前句：有词显一句；没词整行不出现（反向）',
      /量具歌词/.test(lyrDom.withLyric.txt) && lyrDom.withLyric.hidden === false && lyrDom.withoutHidden === true,
      JSON.stringify(lyrDom));

    const favSec = await ev(`(function(){
      var wrap = document.getElementById('plFavWrap');
      var n0 = wrap.hidden ? 0 : document.querySelectorAll('#plFavRows .pl-row').length;
      var t = XZ.plTracks().find(function(x){ return !x.fav; });
      if (!t) return { none: true };
      t.fav = 1; XZ.touch();
      return new Promise(function(res){ setTimeout(function(){
        res({ none: false, shown: !document.getElementById('plFavWrap').hidden,
              n1: document.querySelectorAll('#plFavRows .pl-row').length, n0: n0 });
      }, 250); });
    })()`);
    ok('F12 TA 的歌单：fav 落了就添一行（小节跟着出现）',
      favSec.none === false && favSec.shown === true && favSec.n1 === favSec.n0 + 1, JSON.stringify(favSec));
    const favRev = await ev(`(function(){
      XZ.plTracks().forEach(function(x){ x.fav = 0; }); XZ.touch();
      return new Promise(function(res){ setTimeout(function(){ res(document.getElementById('plFavWrap').hidden); }, 250); });
    })()`);
    ok('F13 反向：一首都没收藏＝小节收起', favRev === true, String(favRev));

    const lrcSet = await ev(`(async function(){
      var t = XZ.plTracks().find(function(x){ return x.src === 'file'; });
      var good = await XZ.plLrcSet(t.id, '[00:01.00]自己配的第一句\\n[00:02.00]自己配的第二句');
      var bad = await XZ.plLrcSet(t.id, '这不是词，一行时间标签都没有');
      var lines = await XZ.plLyricsOf(t);
      return { goodN: good && good.n, bad: bad === null, first: lines && lines[0] && lines[0].txt, lrc: t.lrc };
    })()`);
    ok('F14 自传 .lrc：认得出时间标签才收（认不出＝反向不收）；plLyricsOf 优先用自传的词',
      lrcSet.goodN === 2 && lrcSet.bad === true && lrcSet.first === '自己配的第一句' && lrcSet.lrc === 1,
      JSON.stringify(lrcSet));
    const hits0 = testHits;
    await ev(`document.getElementById('psTest').click()`);
    await sleep(900);
    ok('F15 「测一下」真去敲那台接口（mock 收到那条测试搜索）', testHits === hits0 + 1, 'hits ' + hits0 + '→' + testHits);

    const feedRow = await ev(`(async function(){
      XZ.closeSheet();
      XZ.go('profile');
      await new Promise(function(r){ setTimeout(r, 650); });
      var feedBtn = Array.prototype.slice.call(document.querySelectorAll('.pf-tab')).find(function(b){ return b.dataset.k === 'status'; });
      if (!feedBtn) return { tab: false };
      feedBtn.click();
      await new Promise(function(r){ setTimeout(r, 300); });
      var caps = Array.prototype.slice.call(document.querySelectorAll('.feed-cap')).map(function(x){ return x.textContent; });
      return { tab: true, has: caps.indexOf('一起听') >= 0, n: caps.filter(function(c){ return c === '一起听'; }).length,
               logged: XZ.plLogOf(XZ.contactId()).length >= 1 };
    })()`);
    /* 2026-11-19 用户圈图直派：一起听不再进动态时间线（「为什么一起听也有个卡片在这个页面」）
       ——账照记（plLog 还在），统计读口 XZ.plStats 仍在（入口 2026-11-20 搬去侧边栏）。 */
    ok('F16 动态时间线不再摞一起听（账照记）',
      feedRow.tab === true && feedRow.has === false && feedRow.logged === true, JSON.stringify(feedRow));
    const pfm = await ev(`(async function(){
      var tab = document.querySelector('.pf-tab[data-k="music"]');
      var card = document.getElementById('pfMusicGo');
      return { tab: !!tab, card: !!card, hash: location.hash };
    })()`);
    ok('F17 联系人主页不再有音乐页签与入口卡（一起听改从侧边栏进）',
      pfm.tab === false && pfm.card === false, JSON.stringify(pfm));

    /* ---------- [G] 贴链接（网易云歌曲 / 歌单） ---------- */
    console.log('\n[G] 贴链接');
    const parseNcm = await ev(`(function(){
      var P = XZ.plParseNcm;
      return {
        a: P('https://music.163.com/#/song?id=432486474'),
        b: P('https://music.163.com/song?id=432486474&userid=1'),
        c: P('分享单曲《某某》：https://y.music.163.com/m/song?id=432486474&uct=xx'),
        d: P('https://music.163.com/#/playlist?id=123456'),
        e: P('https://example.com/a.mp3'),
        f: P('随便一句话')
      };
    })()`);
    ok('G1 认链接：歌曲三种壳（含分享文案整段）＋歌单都认；音频直链/闲话不误认',
      parseNcm.a && parseNcm.a.kind === 'song' && parseNcm.a.id === '432486474' &&
      parseNcm.b && parseNcm.b.id === '432486474' &&
      parseNcm.c && parseNcm.c.id === '432486474' &&
      parseNcm.d && parseNcm.d.kind === 'playlist' && parseNcm.d.id === '123456' &&
      parseNcm.e === null && parseNcm.f === null, JSON.stringify(parseNcm));
    /* 没配接口也能放：贴歌曲链接走网易外链跳转（mock 的 /song/media/outer/url 302 到 wav） */
    const sayNoApi = await ev(`(async function(){
      var saved = XZ.plCfg().ncmApi;
      XZ.plCfg().ncmApi = ''; XZ.plOuterBase = 'http://127.0.0.1:${MOCK}';
      var r = await XZ.plAddSmart('https://music.163.com/#/song?id=432486474');
      var t = XZ.plTracks().filter(function(x){ return x.src === 'ncm' && x.nid === '432486474'; })[0];
      var plays = t ? await XZ.plPlay(t.id) : false;
      XZ.plCfg().ncmApi = saved; XZ.touch();
      return { ok: r.ok, added: !!t, plays: plays };
    })()`);
    ok('G2 没配接口也能放：贴歌曲链接（你给的那种 #/song?id=…）收进曲单，走网易外链真放响',
      sayNoApi.ok === true && sayNoApi.added === true && sayNoApi.plays === true, JSON.stringify(sayNoApi));
    const deadOuter = await ev(`(async function(){
      var saved = XZ.plCfg().ncmApi;
      XZ.plCfg().ncmApi = ''; XZ.plOuterBase = 'http://127.0.0.1:1';
      var r = await XZ.plAddSmart('https://music.163.com/song?id=7001');
      var t = XZ.plTracks().filter(function(x){ return x.src === 'ncm' && x.nid === '7001'; })[0];
      var plays = t ? await XZ.plPlay(t.id) : null;
      /* play() 的 promise 对「连不上」可能先 resolve 后报错：等一拍，以元素 error 为准 */
      await new Promise(function(res){ setTimeout(res, 1200); });
      var err = XZ.plPos().err;
      XZ.plStopAll();
      XZ.plCfg().ncmApi = saved; XZ.plOuterBase = '';
      return { ok: r.ok, added: !!t, plays: plays, err: err };
    })()`);
    ok('G3 反向：外链不通＝元素报错、不当成放起来了',
      deadOuter.ok === true && deadOuter.added === true && deadOuter.err === true, JSON.stringify(deadOuter));
    const songAdd = await ev(`(async function(){
      var r = await XZ.plAddSmart('https://music.163.com/#/song?id=7002');
      var t = XZ.plTracks().filter(function(x){ return x.src === 'ncm' && x.nid === '7002'; })[0];
      var plays = t ? await XZ.plPlay(t.id) : false;
      return { ok: r.ok, added: !!t, name: t && t.name, plays: plays };
    })()`);
    ok('G4 配了接口：贴歌先经自己那台取详情（歌名对得上）再放响',
      songAdd.ok === true && songAdd.added === true && songAdd.name === '量具的歌' && songAdd.plays === true, JSON.stringify(songAdd));
    const plAdd = await ev(`(async function(){
      var r1 = await XZ.plAddSmart('https://music.163.com/#/playlist?id=555');
      var r2 = await XZ.plAddSmart('https://music.163.com/#/playlist?id=555');
      var ids = XZ.plTracks().filter(function(x){ return x.nid === '9101' || x.nid === '9102'; }).length;
      return { a1: r1.ok, added: r1.added, a2: r2.ok, added2: r2.added, ids: ids };
    })()`);
    ok('G5 贴歌单链接＝整单导进来（两首落库）；再导一遍＝反向：按歌号去重一首不加',
      plAdd.a1 === true && plAdd.added === 2 && plAdd.a2 === true && plAdd.added2 === 0 && plAdd.ids === 2, JSON.stringify(plAdd));
    const noApiPl = await ev(`(async function(){
      var saved = XZ.plCfg().ncmApi;
      XZ.plCfg().ncmApi = '';
      var r = await XZ.plImportPlaylist('999');
      XZ.plCfg().ncmApi = saved; XZ.touch();
      return { ok: r.ok, kind: r.kind };
    })()`);
    ok('G6 反向：没接口导歌单＝照实拒（浏览器读不到歌单列表），不乱收',
      noApiPl.ok === false && noApiPl.kind === 'need-api', JSON.stringify(noApiPl));
    const nullUrl = await ev(`(async function(){
      var t = XZ.plAddNcm('9002', '没版权的歌', '量具歌手', 8);
      var ok = await XZ.plPlay(t.id);
      return { ok: ok };
    })()`);
    ok('G7 反向：那台接口回了空 url（版权/VIP）＝照实不响、不当成功', nullUrl.ok === false, JSON.stringify(nullUrl));

    console.log('\n[H] 封面/会员标记/批量/贴链接预览（2026-11-19）');
    /* H1 贴歌先「看一眼」：配接口取到歌名/封面/fee，且**不写库**（确认才写）；换个没加过的歌号。 */
    const insSong = await ev(`(async function(){
      var r = await XZ.plInspectNcm('https://music.163.com/#/song?id=432499999');
      var n = XZ.plTracks().filter(function(t){ return t.src==='ncm' && t.nid==='432499999'; }).length;
      return { ok:r.ok, kind:r.kind, name:r.name, cover:r.cover, fee:r.fee, libN:n };
    })()`);
    ok('H1 贴歌预览：配接口取到歌名/封面/fee，且只看不写库',
      insSong.ok === true && insSong.kind === 'song' && insSong.name === '量具的歌' &&
      typeof insSong.cover === 'string' && insSong.cover.indexOf('https://') === 0 && insSong.libN === 0,
      JSON.stringify(insSong));
    /* H2 歌单预览：总数/会员数/前几首摘要，同样不写库 */
    const insPl = await ev(`(async function(){
      var r = await XZ.plInspectNcm('https://music.163.com/#/playlist?id=777');
      return { ok:r.ok, kind:r.kind, total:r.total, vip:r.vip, sampleN:r.sample && r.sample.length };
    })()`);
    ok('H2 歌单预览：报出总数与会员数、带摘要，只看不写库',
      insPl.ok === true && insPl.kind === 'playlist' && insPl.total === 2 && insPl.vip === 1 && insPl.sampleN === 2,
      JSON.stringify(insPl));
    /* H3 反向：没接口预览＝照实 need-api，不假装读得到（歌曲仍可贴链接放，见 G2） */
    const insNoApi = await ev(`(async function(){
      var saved = XZ.plCfg().ncmApi;
      XZ.plCfg().ncmApi = '';
      var a = await XZ.plInspectNcm('https://music.163.com/#/song?id=888');
      var b = await XZ.plInspectNcm('https://music.163.com/#/playlist?id=888');
      XZ.plCfg().ncmApi = saved;
      return { aOk:a.ok, aKind:a.kind, bOk:b.ok, bKind:b.kind };
    })()`);
    ok('H3 反向：没接口预览＝need-api（歌/单都照实说，不编造）',
      insNoApi.aOk === false && insNoApi.aKind === 'need-api' && insNoApi.bOk === false && insNoApi.bKind === 'need-api',
      JSON.stringify(insNoApi));
    /* H4 贴歌落库带封面/fee（G4 那首 7002）：封面是外链字符串，fee=8 不算会员 */
    const songMeta = await ev(`(function(){
      var t = XZ.plTracks().filter(function(x){ return x.src==='ncm' && x.nid==='7002'; })[0];
      return { cover: t && t.cover, fee: t && t.fee, vip: XZ.plIsVip(t) };
    })()`);
    ok('H4 贴歌落库：封面外链与 fee 一起存；fee=8 不误判会员',
      typeof songMeta.cover === 'string' && songMeta.cover.indexOf('https://') === 0 && songMeta.fee === 8 && songMeta.vip === false,
      JSON.stringify(songMeta));
    /* H5 歌单导入：每首带封面与 fee，9101(fee=1) 进会员清单，9102(fee=0) 不进 */
    const plMeta = await ev(`(function(){
      var a = XZ.plTracks().filter(function(x){ return x.nid==='9101'; })[0];
      var b = XZ.plTracks().filter(function(x){ return x.nid==='9102'; })[0];
      return { aFee:a&&a.fee, aCover:!!(a&&a.cover), bFee:b&&b.fee, bCover:!!(b&&b.cover),
               aVip:XZ.plIsVip(a), bVip:XZ.plIsVip(b) };
    })()`);
    ok('H5 歌单导入：逐首带封面/fee，会员判定只认 fee=1/4',
      plMeta.aFee === 1 && plMeta.aCover === true && plMeta.bFee === 0 && plMeta.bCover === true &&
      plMeta.aVip === true && plMeta.bVip === false, JSON.stringify(plMeta));
    /* H6 批量加入 TA 的歌单：正向落标记，重复加＝反向（0 变化），再移除可撤销 */
    const batchFav = await ev(`(function(){
      var t = XZ.plTracks()[0];
      var r1 = XZ.plBatchFav([t.id], true), fav1 = !!XZ.plById(t.id).fav;
      var r2 = XZ.plBatchFav([t.id], true);
      var r3 = XZ.plBatchFav([t.id], false), fav3 = !!XZ.plById(t.id).fav;
      return { n1:r1.changed, fav1:fav1, n2:r2.changed, n3:r3.changed, fav3:fav3 };
    })()`);
    ok('H6 批量加入歌单：落标记 ∶ 重复加不重复 ∶ 可撤销（三向）',
      batchFav.n1 === 1 && batchFav.fav1 === true && batchFav.n2 === 0 && batchFav.n3 === 1 && batchFav.fav3 === false,
      JSON.stringify(batchFav));
    /* H7 批量删除：只删选中的（含不存在的 id 不误伤），一次 touch */
    const batchDel = await ev(`(function(){
      var before = XZ.plTracks().length;
      var victim = XZ.plTracks()[XZ.plTracks().length - 1], vid = victim.id;
      var r = XZ.plBatchDel([vid, 'no-such-id']);
      return { removed:r.removed, before:before, after:XZ.plTracks().length, gone:!XZ.plById(vid) };
    })()`);
    ok('H7 批量删除：只删选中、无效 id 不误伤、数量对得上',
      batchDel.removed === 1 && batchDel.after === batchDel.before - 1 && batchDel.gone === true,
      JSON.stringify(batchDel));
    /* H8 反向：脏 cover（非 http）/脏 fee（NaN）在 plRoot 当场被抹掉，不进渲染 */
    const scrub = await ev(`(function(){
      var p = XZ.plRoot();
      p.tracks.push({ id:'dirty1', name:'脏数据', artist:'x', src:'ncm', nid:'999999', cover:123, fee:'oops' });
      XZ.plRoot();
      var t = XZ.plById('dirty1');
      var out = { hasCover:'cover' in t, hasFee:'fee' in t };
      var i = p.tracks.findIndex(function(x){ return x.id==='dirty1'; });
      if (i >= 0) p.tracks.splice(i, 1);
      return out;
    })()`);
    ok('H8 反向：脏封面/脏 fee 被清洗掉（只认 http 外链与数字）',
      scrub.hasCover === false && scrub.hasFee === false, JSON.stringify(scrub));
    /* H9 源级哨兵：新增这一批没有引入登录票据、没有内置公开 meting 实例（own-only 不回潮） */
    const srcGuard = {
      p: fs.readFileSync(path.join(ROOT, 'js/player.js'), 'utf8'),
      v: fs.readFileSync(path.join(ROOT, 'js/view-player.js'), 'utf8')
    };
    const allSrc = srcGuard.p + '\n' + srcGuard.v;
    ok('H9 源级哨兵：没有登录接口 / MUSIC_U 票据 / 内置公开 meting 实例（own-only 不回潮）',
      !/login\/qr|MUSIC_U|ncmCookie|api\.injaho|api\.qijieya|allorigins|cors\.sh/i.test(allSrc));

    const persist = await ev(`(function(){
      XZ.flush();
      return { n: XZ.plTracks().length, cur: XZ.plRoot().current, mode: XZ.plRoot().mode,
               plays: XZ.plTracks().reduce(function(a, t){ return a + (t.plays || 0); }, 0),
               log: XZ.plRoot().log.length, firstAt: XZ.plRoot().firstAt > 0,
               vol: XZ.plCfg().vol, sayP: XZ.plCfg().taSayProb };
    })()`);
    await send('Page.navigate', { url: BASE + '?_pl2=' + Date.now() + '#/home' });
    await sleep(1500);
    const afterReload = await ev(`({ n: XZ.plTracks().length, cur: XZ.plRoot().current, api: XZ.plCfg().ncmApi.indexOf('http://127.0.0.1') === 0,
               plays: XZ.plTracks().reduce(function(a, t){ return a + (t.plays || 0); }, 0),
               log: XZ.plRoot().log.length, firstAt: XZ.plRoot().firstAt > 0,
               vol: XZ.plCfg().vol, sayP: XZ.plCfg().taSayProb })`);
    ok('E3 刷新后曲库 ∶ 正在播 ∶ 接口地址都还在（rpAuto 同手法零迁移）',
      afterReload.n === persist.n && afterReload.cur === persist.cur && afterReload.api === true,
      JSON.stringify({ before: persist, after: afterReload }));
    ok('F18 刷新后新账也都在：听过几次 ∶ 听歌的账 ∶ 第一次一起听 ∶ 音量档 ∶ 搭话概率',
      afterReload.plays === persist.plays && afterReload.log === persist.log &&
      afterReload.firstAt === persist.firstAt && afterReload.vol === persist.vol && afterReload.sayP === persist.sayP,
      JSON.stringify({ plays: afterReload.plays, log: afterReload.log, firstAt: afterReload.firstAt, vol: afterReload.vol, sayP: afterReload.sayP }));

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { mockSrv.close(); } catch (e) {}
  }
})();

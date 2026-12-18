/* ===========================================================
   _smoke_group.cjs —— 群聊（2026-11-21，言字卡 chats.js 同款伪联系人模型）
   （用户：「现在只能单独添加联系人……在切换联系人那里可以拉群聊」）

   判据（全部带反向对照）：
     [1] 抽屉建群走 UI 全程：＋新的 → 选择行 → 创建群聊 → 勾成员 → 建群，
         落地进群（isGroup／members／hero 群名）
     [2] 群头像＝成员拼格（faceHTML 出 .group-ava），单聊反向无拼格
     [3] 群里回话有署名：.msg-sender ＋ 成员自己的头像；sender 在成员名单里
     [4] 单聊反向：回话无 .msg-sender
     [5] push 自动署名（程序口）：无 sender 就地抽一位；显式 sender 优先
     [6] 拍一拍成员：点头像面板抬头是成员名，动作落 pokeWho，回话由被拍者来
     [7] 群编辑器：改名、拉人/踢人落系统行、全不勾被拦（toast）
     [8] 闸门：群页通话钮隐藏／外观页无装扮页签／齿轮无回复设置与通话设置行／
         长按头像不进精神体／信箱 chips 无群；单聊反向（钮都在）
     [9] 成员被删：群名单留快照条目，memberName 念快照名
     [10] 刷新持久：kind/members/消息（含 sender）都还在
     [11] 导出署名：chatExportText 群聊 ta 行署成员名
     [12] 删群：聊天一起没，activeChat 回单聊

   用法：node tools/_smoke_group.cjs   （需先 python -m http.server 8766）
   =========================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const APP_PORT = 8766;
const BASE = 'http://127.0.0.1:' + APP_PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-group-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const pass = [], fail = [];
const ok = (n, x) => { pass.push(n); console.log('  PASS  ' + n + (x ? '  ' + x : '')); };
const no = (n, x) => { fail.push(n); console.log('  FAIL  ' + n + (x ? '  ' + x : '')); };

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=430,900', BASE
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && new RegExp('127\\.0\\.0\\.1:' + APP_PORT).test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errs.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0]);
      }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception && (d.exception.description || d.exception.value) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 等应用真挂起来再量：Chrome 带 URL 启动，CDP 附上时脚本可能还没跑完（并发时尤甚） */
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    /* 真鼠标点：按元素中心发 mousePressed/Released（不用 el.click()，那是模拟） */
    const mouseClick = async (sel) => {
      const r = await ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        var b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      })()`);
      if (!r) throw new Error('点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    };
    /* 轮询直到条件为真（超时 ms），返回最后一值 */
    const until = async (expr, ms, step) => {
      const deadline = Date.now() + (ms || 8000);
      let v = false;
      while (Date.now() < deadline) {
        v = await ev(expr).catch(() => false);
        if (v) return v;
        await sleep(step || 250);
      }
      return v;
    };
    const shot = async (name) => {
      try {
        const s = await send('Page.captureScreenshot', { format: 'png' });
        const dir = path.join(__dirname, '..', '_shots');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, name), Buffer.from(s.result.data, 'base64'));
      } catch (e) { console.log('  （截图没存下：' + e.message + '）'); }
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) break; await sleep(250); }
    await sleep(1200);
    /* 开屏那层（#boot）淡干净之前真鼠标点到的都是它（spirit_back 同一条课）。
       UI 全程用真点的段落必须先等它退场。 */
    for (let i = 0; i < 40; i++) {
      if (await ev('(function(){var b=document.getElementById("boot");return !b || b.parentNode === null || parseFloat(getComputedStyle(b).opacity) === 0;})()').catch(() => false)) break;
      await sleep(250);
    }

    console.log('\n[0] 铺底：主字卡组（出厂空库）＋ 两位联系人 ＋ 骰子调快');
    /* 公告卡（2026-12-01 起不点不关）会盖住页面中段，真点落在 .hello-note 上就
       悄悄丢了——[6] 拍一拍、[8] 删群此前一直红在这里。
       ⚠ 这张卡是开屏退场**之后**才创建的：固定时点去点会扑空（扑空后卡才出现，
         后面整段真点全打在卡上）。轮询到它出现再点，并等 450ms 退场动画走完。 */
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok'); if(o){o.click(); return 'ok';} return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);
    /* 出厂即空库：不建主字卡组＝planReply 空回＝一条都不落（AGENTS 口径） */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '群测卡', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['在的。', '嗯嗯你说。', '好呀好呀。', '我刚看到啦。', '这个不错诶。', '等一下哈。', '笑死我了。', '回头跟你说。']);
      return g.id;
    })()`);
    const bCid = await ev(`XZ.addContact({ name: '小乙', gender: 'she' }).id`);
    const cCid = await ev(`XZ.addContact({ name: '小丙', gender: 'he' }).id`);
    await ev(`(function(){
      var s = XZ.behaviorOf('c0');
      s.replyMin = 0.5; s.replyMax = 1.2; s.bubbles = 1;
      s.rnProb = 0; s.strayProb = 0; s.pokeProb = 0; s.rcProb = 0;
      s.quoteProb = 0; s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0;
      s.emojiProb = 0; s.kaomojiProb = 0;
      XZ.save(); return true;
    })()`);
    await ev('XZ.switchContact("c0")');
    ok('铺底完成', 'b=' + bCid + ' c=' + cCid);

    console.log('\n[1] 抽屉建群：＋新的 → 创建群聊 → 勾成员 → 建群');
    /* 首访公告的遮罩会吃掉真点（它与抽屉顶部的 .dw-add 不再同一高度了）——先摘掉。 */
    await ev(`document.querySelectorAll('.confirm,.night-ask').forEach(function(e){e.remove()}); 1`);
    await ev('XZ.openDrawer("contacts")');
    await sleep(400);
    await mouseClick('.dw-add[data-act="add"]');
    await sleep(450);
    const hasChoice = await ev('!!document.querySelector("#acGroup")');
    hasChoice ? ok('选择行摊开（添加联系人/创建群聊）') : no('选择行摊开（添加联系人/创建群聊）');
    await mouseClick('#acGroup');
    await sleep(450);
    const editorUp = await ev('!!document.querySelector("#grName") && document.querySelectorAll(".member-pick[data-pick]").length >= 3');
    editorUp ? ok('群编辑器开着，成员选择器列出单聊联系人') : no('群编辑器开着，成员选择器列出单聊联系人');
    await ev(`(function(){
      var n = document.querySelector('#grName');
      n.value = '测试群';
      n.dispatchEvent(new Event('input', { bubbles: true }));
      /* 勾前两位（c0 与 小乙）——c0 出厂那位也算成员 */
      var rows = document.querySelectorAll('.member-pick[data-pick]');
      rows[0].click(); rows[1].click();
      return rows.length;
    })()`);
    const cntTxt = await ev('(document.querySelector("#grCount")||{}).textContent || ""');
    /2 位成员/.test(cntTxt) ? ok('成员计数跟着勾选走', cntTxt) : no('成员计数跟着勾选走', cntTxt);
    await mouseClick('#grSave');
    await sleep(600);
    const gid = await ev('XZ.contactId()');
    const isG = await ev('XZ.isGroup(XZ.contactId())');
    const memN = await ev('XZ.membersOf(XZ.contactId()).length');
    const gName = await ev('XZ.contactName(XZ.contactId())');
    (isG && memN === 2 && gName === '测试群')
      ? ok('建群落地：当前这本就是群', 'gid=' + gid + ' members=' + memN + ' name=' + gName)
      : no('建群落地：当前这本就是群', 'isG=' + isG + ' n=' + memN + ' name=' + gName);
    const heroName = await ev('document.querySelector("#cxName").textContent');
    heroName === '测试群' ? ok('聊天页顶栏写群名') : no('聊天页顶栏写群名', heroName);
    /* 2026-12-01：群的回话走 base 的 1~40 秒等待，而下面 [3] 只等 20 秒——
       抽到 >20 秒就假红（此前一直这么红着）。把这一本的等待钉成 0.5~1.2 秒
       （与上面 c0 同口径），判的仍是「群里回话有没有署名」，不是运气抽得多快。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 0.5; s.replyMax = 1.2; s.bubbles = 1;
      s.rnProb = 0; s.strayProb = 0; s.pokeProb = 0; s.rcProb = 0;
      s.quoteProb = 0; s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0;
      XZ.save(); return true;
    })()`);
    const emptyHint = await ev('(document.querySelector(".chat-empty .se-hint")||{}).textContent || ""');
    /群里会有人/.test(emptyHint) ? ok('空态文案是群版') : no('空态文案是群版', emptyHint);
    await ev('XZ.closeDrawer()');

    console.log('\n[2] 群头像＝成员拼格；单聊反向无拼格');
    const gAva = await ev(`XZ.faceHTML(${JSON.stringify(gid)})`);
    (/group-ava g2/.test(gAva) && (gAva.match(/gava-cell/g) || []).length === 2)
      ? ok('群头像拼格两格') : no('群头像拼格两格', gAva.slice(0, 80));
    const sAva = await ev('XZ.faceHTML("c0")');
    /group-ava/.test(sAva) ? no('单聊头像没有拼格', sAva.slice(0, 80)) : ok('单聊头像没有拼格（反向）');

    console.log('\n[3] 群里回话有署名');
    await ev(`(function(){
      var i = document.querySelector('#cxInput');
      i.value = '群里大家好';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await mouseClick('#cxSend');
    const taMsg = await until(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].from === 'ta') return ms[i];
      return null;
    })()`, 20000, 400);
    const taOk = taMsg && taMsg.sender;
    (taOk && await ev(`XZ.liveMembers(${JSON.stringify(gid)}).some(function(mm){return mm.id===${JSON.stringify(taMsg ? taMsg.sender : '')}})`) )
      ? ok('回话带 sender 且在成员名单里', 'sender=' + (taMsg && taMsg.sender))
      : no('回话带 sender 且在成员名单里', JSON.stringify(taMsg && { s: taMsg.sender, t: taMsg.text }));
    if (taMsg && taMsg.sender) {
      const label = await until(`(function(){
        var row = document.querySelector('.msg[data-mid="${taMsg.id}"]');
        var l = row && row.querySelector('.msg-sender');
        return l ? l.textContent : '';
      })()`, 6000, 200);
      const want = await ev(`XZ.memberName(${JSON.stringify(gid)}, ${JSON.stringify(taMsg.sender)})`);
      label === want ? ok('署名行写的是发言人名字', label) : no('署名行写的是发言人名字', label + ' ≠ ' + want);
      const rowAva = await ev(`(function(){
        var row = document.querySelector('.msg[data-mid="${taMsg.id}"]');
        if (!row) return '';
        var m = row.querySelector('.mav');
        return m ? m.innerHTML : '';
      })()`);
      (/group-ava/.test(rowAva)) ? no('气泡旁头像不是群拼格（反向）', rowAva.slice(0, 60)) : ok('气泡旁头像不是群拼格（是成员自己的脸或占位）');
      await shot('group_reply.png');
    }

    console.log('\n[4] 单聊反向：回话无署名');
    await ev('XZ.switchContact("c0")');
    await sleep(500);
    const t0c0 = Date.now() - 1000;
    await ev(`(function(){
      var i = document.querySelector('#cxInput');
      i.value = '单聊一下';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await mouseClick('#cxSend');
    const ta2 = await until(`(function(){
      var ms = XZ.chat("c0").msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].from === 'ta' && ms[i].t > ${t0c0}) return ms[i];
      return null;
    })()`, 20000, 400);
    if (ta2 && ta2.id) {
      const hasLabel = await ev(`!!document.querySelector('.msg[data-mid="${ta2.id}"] .msg-sender')`);
      const hasSender = !!ta2.sender;
      (!hasLabel && !hasSender) ? ok('单聊回话无署名（反向）') : no('单聊回话无署名（反向）', 'label=' + hasLabel + ' sender=' + hasSender);
    } else no('单聊回话无署名（反向）', '没等到回话');

    console.log('\n[5] push 自动署名：无 sender 抽一位；显式 sender 优先');
    const autoM = await ev(`XZ.push('ta', '自动署名一句', null, ${JSON.stringify(gid)})`);
    (!!autoM.sender && await ev(`XZ.liveMembers(${JSON.stringify(gid)}).some(function(mm){return mm.id===${JSON.stringify(autoM.sender)}})`) === true)
      ? ok('自动署名落在活成员', autoM.sender) : no('自动署名落在活成员', JSON.stringify(autoM.sender));
    const expM = await ev(`XZ.push('ta', '指定小乙说', { sender: ${JSON.stringify(bCid)} }, ${JSON.stringify(gid)})`);
    expM.sender === bCid ? ok('显式 sender 优先', expM.sender) : no('显式 sender 优先', JSON.stringify(expM.sender));
    const sysM = await ev(`XZ.push('system', '系统行不署名', null, ${JSON.stringify(gid)})`);
    !sysM.sender ? ok('system 行不署名') : no('system 行不署名', JSON.stringify(sysM.sender));

    console.log('\n[6] 拍一拍成员：面板抬头是成员名，动作落 pokeWho，回话由被拍者来');
    await ev(`XZ.switchContact(${JSON.stringify(gid)})`);
    await sleep(500);
    /* 群页点一条 ta 消息旁的头像（真鼠标点 .mav） */
    const pkMid = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].from === 'ta' && ms[i].sender) return ms[i].id;
      return '';
    })()`);
    const pkWhoBefore = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].id === ${JSON.stringify(pkMid)}) return ms[i].sender;
      return '';
    })()`);
    await mouseClick(`.msg[data-mid="${pkMid}"] .mav`);
    await sleep(450);
    const pkTitle = await ev('(document.querySelector("#pokePanel .stk-t")||{}).textContent || ""');
    const pkWant = await ev(`XZ.memberName(${JSON.stringify(gid)}, ${JSON.stringify(pkWhoBefore)})`);
    pkTitle === ('拍 · ' + pkWant) ? ok('拍一拍面板抬头写成员名', pkTitle) : no('拍一拍面板抬头写成员名', pkTitle + ' ≠ 拍 · ' + pkWant);
    await mouseClick('#pokePanel .pk-i');
    const pokeM = await until(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].from === 'me' && ms[i].kind === 'poke') return ms[i];
      return null;
    })()`, 6000, 200);
    (pokeM && pokeM.pokeWho === pkWhoBefore) ? ok('拍一拍记录带 pokeWho', pokeM.pokeWho) : no('拍一拍记录带 pokeWho', JSON.stringify(pokeM && pokeM.pokeWho));
    const pkReply = await until(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].from === 'ta' && ms[i].t > (Date.now() - 8000)) return ms[i];
      return null;
    })()`, 8000, 300);
    (pkReply && pkReply.sender === pkWhoBefore) ? ok('被拍的成员来回话', pkReply.sender) : no('被拍的成员来回话', JSON.stringify(pkReply && pkReply.sender));
    const pokeLine = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].kind === 'poke') return XZ.pokeSay(ms[i].from, ms[i].text, undefined, ms[i].pokeWho ? XZ.memberName(${JSON.stringify(gid)}, ms[i].pokeWho) : '');
      return '';
    })()`);
    pokeLine.indexOf(pkWant) >= 0 ? ok('拍一拍那句署的是成员名', pokeLine) : no('拍一拍那句署的是成员名', pokeLine);

    console.log('\n[7] 群编辑器：改名、拉人/踢人落系统行、全不勾被拦');
    await ev(`XZ.openGroupEditor(${JSON.stringify(gid)})`);
    await sleep(450);
    /* 全不勾 → 存 → 拦（这回存档被拦下，名单原样） */
    await ev(`(function(){
      document.querySelectorAll('.member-pick[data-pick]').forEach(function(r){ if (r.classList.contains('on')) r.click(); });
      return true;
    })()`);
    await mouseClick('#grSave');
    await sleep(350);
    const toast1 = await ev('(document.querySelector(".toast-stack")||{}).textContent || ""');
    /至少勾选一位成员/.test(toast1) ? ok('全不勾被拦（toast 说人话）') : no('全不勾被拦（toast 说人话）', toast1);
    /* 把原两位重新勾回来（上一步只是点了勾、没存进去），再勾上第三位（小丙）＋改名 */
    await ev(`(function(){
      var n = document.querySelector('#grName');
      n.value = '新群名';
      var rows = document.querySelectorAll('.member-pick[data-pick]');
      for (var i = 0; i < rows.length; i++) {
        var id = rows[i].getAttribute('data-pick');
        var want = (id === 'c0' || id === ${JSON.stringify(bCid)} || id === ${JSON.stringify(cCid)});
        if (want !== rows[i].classList.contains('on')) rows[i].click();
      }
      return true;
    })()`);
    const sysBase = await ev(`XZ.chat(${JSON.stringify(gid)}).msgs.length`);
    await mouseClick('#grSave');
    await sleep(500);
    const gName2 = await ev(`XZ.contactName(${JSON.stringify(gid)})`);
    gName2 === '新群名' ? ok('群名改掉') : no('群名改掉', gName2);
    const memN2 = await ev(`XZ.membersOf(${JSON.stringify(gid)}).length`);
    memN2 === 3 ? ok('拉人进名单', 'members=' + memN2) : no('拉人进名单', 'members=' + memN2);
    const joinLine = await until(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= ${sysBase}; i--) if (ms[i].from === 'system' && /拉进了群聊/.test(ms[i].text)) return ms[i].text;
      return '';
    })()`, 4000, 200);
    joinLine ? ok('拉人落系统行', joinLine) : no('拉人落系统行');
    /* 踢掉小丙 */
    await ev(`XZ.openGroupEditor(${JSON.stringify(gid)})`);
    await sleep(450);
    await ev(`(function(){
      var rows = document.querySelectorAll('.member-pick[data-pick]');
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute('data-pick') === ${JSON.stringify(cCid)} && rows[i].classList.contains('on')) rows[i].click();
      }
      return true;
    })()`);
    await mouseClick('#grSave');
    await sleep(500);
    const leaveLine = await until(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].from === 'system' && /离开了群聊/.test(ms[i].text)) return ms[i].text;
      return '';
    })()`, 4000, 200);
    leaveLine ? ok('踢人落系统行', leaveLine) : no('踢人落系统行');
    await ev('XZ.closeSheet()');

    console.log('\n[7b] 我 · 在这个群里：群聊能设自己的群头像与昵称');
    await ev(`XZ.openGroupEditor(${JSON.stringify(gid)})`);
    await sleep(450);
    const meSec = await ev(`(function(){
      var sec = [].some.call(document.querySelectorAll('.lk-sec'), function (x) {
        return /我 · 在这个群里/.test(x.textContent || '');
      });
      return { name: !!document.querySelector('#grMeName'), ava: !!document.querySelector('#grMeAva'), sec: sec };
    })()`);
    (meSec.name && meSec.ava && meSec.sec)
      ? ok('群编辑器里有「我 · 在这个群里」一格（头像＋昵称）', JSON.stringify(meSec))
      : no('群编辑器里有「我 · 在这个群里」一格（头像＋昵称）', JSON.stringify(meSec));
    /* 真选一张图：1×1 PNG → File → input.files → change，与用户点「上传我的群头像」同一条路。 */
    await ev(`(function(){
      var bin = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
      var u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      var dt = new DataTransfer();
      dt.items.add(new File([u], 'me.png', { type: 'image/png' }));
      var inp = document.querySelector('#grMeFile');
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    const mePv = await until(`!!document.querySelector('#grMeAva img')`, 5000, 100);
    mePv ? ok('选图后当场换预览') : no('选图后当场换预览');
    await ev(`(function(){ document.querySelector('#grMeName').value = '群里的我'; return true; })()`);
    await mouseClick('#grSave');
    await sleep(650);
    const meSaved = await ev(`XZ.meOf(${JSON.stringify(gid)})`);
    (meSaved.name === '群里的我' && /^data:image\//.test(meSaved.avatar))
      ? ok('我的群昵称与头像落进这个群', JSON.stringify({ name: meSaved.name, ava: meSaved.avatar.slice(0, 24) }))
      : no('我的群昵称与头像落进这个群', JSON.stringify(meSaved));
    const meNameRT = await ev(`XZ.meName(${JSON.stringify(gid)})`);
    meNameRT === '群里的我' ? ok('meName 读这个群的昵称') : no('meName 读这个群的昵称', meNameRT);
    const meHTMLEl = await ev(`XZ.meHTML(${JSON.stringify(gid)})`);
    /<img src="data:image\//.test(meHTMLEl) ? ok('meHTML 用这个群的头像') : no('meHTML 用这个群的头像', meHTMLEl.slice(0, 60));
    await ev('XZ.closeDrawer()');
    await ev(`XZ.switchContact(${JSON.stringify(gid)})`);
    await sleep(500);
    const meInRow = await until(`(function(){
      var imgs = document.querySelectorAll('.msg-out .mav.me img');
      return imgs.length ? imgs[imgs.length - 1].getAttribute('src') : '';
    })()`, 5000, 150);
    /^data:image\//.test(meInRow) ? ok('群里我自己那条消息的头像换成新图') : no('群里我自己那条消息的头像换成新图', String(meInRow).slice(0, 60));

    console.log('\n[7c] 群聊不出每日留言：不抽句、不投卡、不排钟、老卡按普通文字读');
    const c0Daily = await ev(`(function(){
      XZ.dailyCardTick();
      var ms = XZ.chat('c0').msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].kind === 'daily' && ms[i].daily) return ms[i].id;
      return '';
    })()`);
    c0Daily ? ok('单聊照旧每天一张今日留言卡（反向对照）', c0Daily) : no('单聊照旧每天一张今日留言卡（反向对照）');
    const gEnsure = await ev(`XZ.dailyEnsure(${JSON.stringify(gid)})`);
    (gEnsure === null) ? ok('dailyEnsure 对群直接回空（不抽今天那句）') : no('dailyEnsure 对群直接回空（不抽今天那句）', JSON.stringify(gEnsure));
    const gLogNew = await ev(`!((XZ.data.dailyLogByCid || {})[${JSON.stringify(gid)}])`);
    gLogNew ? ok('群名下不新起每日留言的账') : no('群名下不新起每日留言的账', '已有账');
    await ev(`XZ.dailyCardTick()`);
    const gDailyN = await ev(`XZ.chat(${JSON.stringify(gid)}).msgs.filter(function (m) { return m.kind === 'daily'; }).length`);
    gDailyN === 0 ? ok('群聊里一张今日留言卡都不投') : no('群聊里一张今日留言卡都不投', 'n=' + gDailyN);
    const gReply = await ev(`XZ.dailyReply('回一句', ${JSON.stringify(gid)})`);
    (gReply && gReply.ok === false && gReply.why === 'group')
      ? ok('群里回不了每日留言（ok:false / why:group）', JSON.stringify(gReply))
      : no('群里回不了每日留言（ok:false / why:group）', JSON.stringify(gReply));
    /* 老档里落在群名下的在途回复：dailyTick 也不该再递。 */
    await ev(`(function(){
      XZ.data.dailyLogByCid = XZ.data.dailyLogByCid || {};
      XZ.data.dailyLogByCid[${JSON.stringify(gid)}] = [{ d: new Date().toDateString(), t: Date.now(), text: '旧留言', mine: '旧回话', mineAt: Date.now() - 1000, ta: '', taAt: Date.now() - 500, taDone: false, miss: false }];
      return true;
    })()`);
    const gMsgBefore = await ev(`XZ.chat(${JSON.stringify(gid)}).msgs.length`);
    await ev(`XZ.dailyTick()`);
    await sleep(350);
    const gMsgAfter = await ev(`XZ.chat(${JSON.stringify(gid)}).msgs.length`);
    (gMsgAfter === gMsgBefore) ? ok('群聊不递老档里那条在途留言（反向对照）') : no('群聊不递老档里那条在途留言（反向对照）', gMsgBefore + '→' + gMsgAfter);
    /* 老卡（已经在群里的 m.daily）按普通文字气泡读，不再画成留言卡。 */
    await ev(`XZ.push('ta', '旧留言那句', { kind: 'daily', daily: { d: new Date().toDateString(), text: '旧留言那句', mine: '', ta: '' } }, ${JSON.stringify(gid)})`);
    await ev('XZ.touch()');
    await sleep(600);
    const noDmc = await ev(`!document.querySelector('.dmc-card')`);
    const hasDmText = await ev(`(function(){
      var rows = document.querySelectorAll('.msg .msg-bubble');
      for (var i = rows.length - 1; i >= 0; i--) if (/旧留言那句/.test(rows[i].textContent || '')) return true;
      return false;
    })()`);
    (noDmc && hasDmText) ? ok('群里的老留言卡按普通文字气泡读（不再画卡）') : no('群里的老留言卡按普通文字气泡读（不再画卡）', 'noDmc=' + noDmc + ' text=' + hasDmText);

    console.log('\n[8] 闸门：群页通话钮在（选人拨）／外观页无装扮页签／齿轮无回复设置与通话设置行／长按头像不进精神体／信箱 chips 无群');
    /* 2026-11-26 群通话上线：钮不再藏；点开菜单还是只有语音/视频两枚，
       选中哪一档才摊选人名单。反向对照：没有活成员时才藏。 */
    const callShown = await ev('(function(){ var b = document.querySelector(\'[data-act="call"]\'); return !!b && b.hidden !== true; })()');
    callShown ? ok('群页通话钮在（选人拨）') : no('群页通话钮在（选人拨）');
    const menuTwo = await ev('document.querySelectorAll("#cxCallMenu [data-call]").length === 2');
    menuTwo ? ok('群通话菜单仍是两枚') : no('群通话菜单仍是两枚');
    /* 2026-11-28 装扮并进「外观」当第四枚页签：群里那道守卫从「抽屉不摆 deco 行」
       变成「外观页签里没有装扮那一枚」（openAppearance 按 isGroup 收）。
       2026-12-03 美化设置多了一枚「屏幕」页签（屏幕适配／底栏按钮／开屏图片搬进来），
       2026-12-16 又多「字体」一枚（全站字体独立成页），总数从七／八变成 八／九；
       判据仍只钉「有没有 deco 那一枚」＋总数。 */
    await ev('XZ.openDrawer(); XZ.closeDrawer(); XZ.openAppearance(); 1');
    await sleep(500);
    const decoTabGone = await ev('!document.querySelector(\'.sheet-tabs [data-tk="deco"]\')'
      + ' && document.querySelectorAll(".sheet-tabs [data-tk]").length === 8');
    decoTabGone ? ok('群聊美化设置页只有八页签（没有装扮权限那枚）') : no('群聊美化设置页只有八页签（没有装扮权限那枚）');
    await ev('XZ.closeSheet()');
    await ev('XZ.openDevicePanel()');
    await sleep(450);
    const devRows = await ev(`(function(){
      return {
        ta: !!document.querySelector('.dv-row[data-k="ta"]'),
        callset: !!document.querySelector('.dv-row[data-k="callset"]'),
        sound: !!document.querySelector('.dv-row[data-k="sound"]')
      };
    })()`);
    /* 2026-12-05：通话设置／音效设置跟着 MiniMax 一起搬进侧边栏「这一位」——
       设备目录里三行都不该再有（回复设置 ta 也从 v161 起不在设备页）。 */
    (!devRows.ta && !devRows.callset && !devRows.sound) ? ok('齿轮目录：回复设置/通话设置/音效设置都不在设备组', JSON.stringify(devRows)) : no('齿轮目录：回复设置/通话设置/音效设置都不在设备组', JSON.stringify(devRows));
    await ev('XZ.closeSheet()');
    /* 抽屉「这一位」在群里的过滤（2026-12-05）：群没有单独的 TA／音色／通话，
       回复设置、MiniMax 语音、通话设置三行收起；音效设置是这台设备的声音，照常摆。 */
    await ev('XZ.openDrawer()');
    await sleep(320);
    const gDrawer = await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`);
    (gDrawer === 'appearance,grp,sound') ? ok('群聊「这一位」：群聊设置＋美化设置＋音效设置（回复设置/AI 出题/通话设置与 MiniMax 语音收起）', gDrawer) : no('群聊「这一位」：群聊设置＋美化设置＋音效设置（回复设置/MiniMax/通话设置收起）', gDrawer);
    await ev('XZ.closeDrawer()');
    /* v153：设置从弹层升成路由页（#/settings）——查完必须回聊天页，
       下面长按群头像用的 #cxAva 只在聊天页上。 */
    await ev(`XZ.go('home')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#cxAva')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);
    /* 长按群头像：hash 不动、不进精神体 */
    const hashBefore = await ev('location.hash');
    await ev(`(function(){
      var el = document.querySelector('#cxAva');
      var b = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1,
        clientX: b.left + b.width / 2, clientY: b.top + b.height / 2
      }));
      return true;
    })()`);
    await sleep(850);
    const hashAfterLP = await ev('location.hash');
    (hashAfterLP === hashBefore && hashAfterLP.indexOf('/spirit') < 0) ? ok('长按群头像不进精神体') : no('长按群头像不进精神体', hashAfterLP);
    await ev(`(function(){
      var el = document.querySelector('#cxAva');
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
      return true;
    })()`);
    await ev(`location.hash = ${JSON.stringify('#/spirit?cid=' + gid)}`);
    await sleep(150);
    const groupSpiritRoute = await until(`document.body.dataset.view === 'chuanxun' && location.hash.indexOf('/spirit') < 0`, 3000, 100);
    groupSpiritRoute ? ok('直接路由群 cid 也不进精神体') : no('直接路由群 cid 也不进精神体', await ev('location.hash'));
    await ev(`location.hash = '#/spirit?cid=not-a-contact'`);
    await sleep(150);
    const badSpiritRoute = await until(`document.body.dataset.view === 'chuanxun' && location.hash.indexOf('/spirit') < 0`, 3000, 100);
    badSpiritRoute ? ok('无效 cid 回落聊天页，不冒用第一位') : no('无效 cid 回落聊天页，不冒用第一位', await ev('location.hash'));
    /* 信箱 chips 无群（有成员名才算数——单只剩一位时 chips 整排不摆） */
    await ev('location.hash = "#/letter"');
    await sleep(900);
    const chipInfo = await ev(`(function(){
      var chips = Array.prototype.map.call(document.querySelectorAll('#ltWho .fchip'), function (b) { return b.textContent; });
      return { n: chips.length, txt: chips.join('|') };
    })()`);
    (chipInfo.n >= 2 && chipInfo.txt.indexOf('小乙') >= 0 && chipInfo.txt.indexOf('测试群') < 0 && chipInfo.txt.indexOf('新群名') < 0)
      ? ok('信箱联系人 chips 有成员、无群', chipInfo.txt)
      : no('信箱联系人 chips 有成员、无群', JSON.stringify(chipInfo));
    await ev('XZ.go("home")');
    await sleep(700);

    console.log('\n[8b] 单聊反向：通话钮与装扮页签都在');
    await ev('XZ.switchContact("c0")');
    await sleep(500);
    const callBack = await ev('(function(){ var b = document.querySelector(\'[data-act="call"]\'); return !!b && b.hidden !== true; })()');
    callBack ? ok('单聊通话钮在（反向）') : no('单聊通话钮在（反向）');
    await ev('XZ.openDrawer(); XZ.closeDrawer(); XZ.openAppearance(); 1');
    await sleep(500);
    const decoBack = await ev('!!document.querySelector(\'.sheet-tabs [data-tk="deco"]\')'
      + ' && document.querySelectorAll(".sheet-tabs [data-tk]").length === 9');
    decoBack ? ok('单聊美化设置页九页签、装扮权限那枚在（反向）') : no('单聊美化设置页九页签、装扮权限那枚在（反向）');
    await ev('XZ.closeSheet()');

    console.log('\n[9] 成员被删：群名单留快照，memberName 念快照名');
    const bName = await ev(`XZ.contactName(${JSON.stringify(bCid)})`);
    await ev(`XZ.delContact(${JSON.stringify(bCid)})`);
    const deadKept = await ev(`(function(){
      var ms = XZ.membersOf(${JSON.stringify(gid)});
      for (var i = 0; i < ms.length; i++) if (ms[i].id === ${JSON.stringify(bCid)}) return ms[i];
      return null;
    })()`);
    (!!deadKept && deadKept.name === bName) ? ok('群名单留快照条目', JSON.stringify(deadKept)) : no('群名单留快照条目', JSON.stringify(deadKept));
    const deadName = await ev(`XZ.memberName(${JSON.stringify(gid)}, ${JSON.stringify(bCid)})`);
    deadName === bName ? ok('memberName 念快照名（历史署名还在）', deadName) : no('memberName 念快照名（历史署名还在）', deadName);
    const deadFace = await ev(`XZ.memberFaceHTML(${JSON.stringify(bCid)})`);
    /svg/.test(deadFace) && !/group-ava/.test(deadFace) ? ok('被删成员的头像回落默认人形（不冒用第一位的脸）') : no('被删成员的头像回落默认人形', deadFace.slice(0, 60));
    const spkNotDead = await ev(`(function(){
      for (var i = 0; i < 20; i++) { var s = XZ.pickSpeaker(${JSON.stringify(gid)}); if (s === ${JSON.stringify(bCid)}) return s; }
      return 'never';
    })()`);
    spkNotDead === 'never' ? ok('pickSpeaker 不再掷被删成员') : no('pickSpeaker 不再掷被删成员', spkNotDead);

    console.log('\n[10] 刷新持久：kind/members/消息（含 sender）都在');
    await send('Page.reload');
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) break; await sleep(250); }
    await sleep(800);
    /* 刷新＝开屏那层又来一遍：真点（[12] 删群）之前先等它退场 */
    for (let i = 0; i < 40; i++) {
      if (await ev('(function(){var b=document.getElementById("boot");return !b || b.parentNode === null || parseFloat(getComputedStyle(b).opacity) === 0;})()').catch(() => false)) break;
      await sleep(250);
    }
    const pIsG = await ev(`XZ.isGroup(${JSON.stringify(gid)})`);
    /* 刷新会把公告卡再放一遍（2026-12-01 起不点不关）：[12] 删群那两下真点
       此前就丢在这张卡上。同样轮询等它出现再点。 */
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok'); if(o){o.click(); return 'ok';} return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);
    const pMem = await ev(`XZ.membersOf(${JSON.stringify(gid)}).length`);
    const pSnd = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = 0; i < ms.length; i++) if (ms[i].from === 'ta' && ms[i].sender) return ms[i].sender;
      return '';
    })()`);
    (pIsG && pMem >= 2 && !!pSnd) ? ok('刷新后群照旧', 'members=' + pMem + ' sender=' + pSnd) : no('刷新后群照旧', 'isG=' + pIsG + ' n=' + pMem + ' snd=' + pSnd);

    console.log('\n[11] 导出署名');
    const expTxt = await ev(`XZ.chatExportText(${JSON.stringify(gid)})`);
    const expWho = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(gid)}).msgs;
      for (var i = 0; i < ms.length; i++) if (ms[i].from === 'ta' && ms[i].sender) return XZ.memberName(${JSON.stringify(gid)}, ms[i].sender);
      return '';
    })()`);
    (expWho && expTxt.indexOf('] ' + expWho + '：') >= 0) ? ok('导出行署成员名', expWho) : no('导出行署成员名', expWho);

    console.log('\n[12] 删群：聊天一起没，activeChat 回单聊');
    const c0Alive = await ev('XZ.contacts().some(function(c){return c.id==="c0"})');
    if (!c0Alive) await ev('XZ.switchContact("c0")');
    await ev(`XZ.openGroupEditor(${JSON.stringify(gid)})`);
    await sleep(450);
    /* 群编辑器 2026-12-05 多了「我 · 在这个群里」一节，删群那行被推到折叠线以下；
       真鼠标点前先把它滚进可视区（用户也要滚一下才点得到）。 */
    await ev(`(function(){ var b = document.querySelector('#grDel'); if (b) b.scrollIntoView({ block: 'center' }); return true; })()`);
    await sleep(250);
    await mouseClick('#grDel');
    await sleep(400);
    await mouseClick('.confirm [data-r="1"]');
    await sleep(500);
    const gone = await ev(`!XZ.contacts().some(function(c){return c.id===${JSON.stringify(gid)}})`);
    const bookGone = await ev(`!XZ.data.chats[${JSON.stringify(gid)}]`);
    const backSingle = await ev('!XZ.isGroup(XZ.contactId())');
    (gone && bookGone && backSingle) ? ok('删群干净：人/账/当前位都回去', JSON.stringify({ gone: gone, book: bookGone, cur: backSingle })) : no('删群干净：人/账/当前位都回去', JSON.stringify({ gone: gone, book: bookGone, cur: backSingle }));
    await shot('group_after_delete.png');

    console.log('\n通过 ' + pass.length + ' / 失败 ' + fail.length);
    const real = errs.filter(e => !/view-letter/.test(e));
    if (real.length) console.log('控制台异常：\n  ' + real.join('\n  '));
    else console.log('控制台异常：无');
    if (fail.length) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：', e.message);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();

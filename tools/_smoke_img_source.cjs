/* 选图来源：手机上选图先问「系统相册 / 浏览文件」（2026-12-02）
   用户（Redmi K80 Pro，Chrome 加到桌面／APK／via）：「表情包选择来源的时候直接就是相册，
   没法浏览文件」。病根是 accept="image/*" 被系统读成「只要图片」，把相册网格端出来。
   改法：js/img-source.js 那层捕获，触屏上拦下图片文件框，弹一张两行的菜单；
   「浏览文件」另起一枚**不带 accept** 的 input（类型限制一撤，系统才给文件管理）。
   2026-12-24 收窄：只有字卡库批量添图（带 data-srcmenu 的图片框）才弹这张菜单；
   聊天「添加图片」等普通选图入口一律不拦、直接开系统相册。
   本量具 **真鼠标点** 菜单行（CDP Input），并带反向对照：
     · 触屏档普通图片框（聊天加图/头像）不拦、不弹菜单、不 preventDefault；
     · 桌面档（无触屏）点图片文件框同样不弹菜单、不 preventDefault；
     · 触屏档点**非图片**的文件框（导入 JSON 那类）不拦。
   交回这一段不碰真系统选择器：把「浏览文件」新建的那枚 input 记下来，
   自己塞一张 File 再派 change——等于模拟用户挑完文件。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8873, CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-imgsrc-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b); });
});

/* ---- 源码口径 ---- */
const src = read('js/img-source.js');
const css = read('css/muse-views.css');
const shell = JSON.parse(read('tools/shell-manifest.json'));
chk('源码：触屏才拦（桌面零变化）', /if \(!isCoarse\(\)\) return;/.test(src) && /matchMedia\('\(pointer: coarse\)'\)/.test(src));
const cardsSrc = read('js/view-cards.js');
const mediaSrc = read('js/media.js');
const cxSrc = read('js/view-chuanxun.js');
chk('源码：只拦点名要菜单的图片框（data-srcmenu）', /function wantsMenu\(el\) \{ return isImgInput\(el\) && el\.hasAttribute\('data-srcmenu'\)/.test(src) && /if \(!wantsMenu\(e\.target\)\) return;/.test(src));
chk('源码：字卡库批量添图点名要菜单', /function pickPictures\(g\)[\s\S]{0,1200}\}, \{ anim: true, srcMenu: true \}\);/.test(cardsSrc));
chk('源码：聊天加图不点名（直接开系统相册）', /function sendImage\(\)[\s\S]{0,900}\}, \{ anim: true \}\);/.test(cxSrc) && !/function sendImage\(\)[\s\S]{0,900}srcMenu/.test(cxSrc));
chk('源码：媒体选择器按 opts.srcMenu 挂/摘标记（复用同一枚 input 不串台）', /opts && opts\.srcMenu\) input\.setAttribute\('data-srcmenu', '1'\)/.test(mediaSrc) && /else input\.removeAttribute\('data-srcmenu'\)/.test(mediaSrc));
chk('源码：带 capture 的（拍照）一律放行', /hasAttribute\('capture'\)/.test(src) && /return false/.test(src));
chk('源码：「浏览文件」那枚 input 不写 accept', (() => {
  const seg = src.slice(src.indexOf('function fromFiles'), src.indexOf('function onClick'));
  return /inp\.type = 'file'/.test(seg) && !/inp\.accept/.test(seg) && !/inp\.setAttribute\('accept'/.test(seg);
})());
chk('源码：不自建弹层动画，用层栈（返回键 / Esc 四处关闭口同一套）', /XZ\.pushLayer/.test(src) && /XZ\.dropLayer/.test(src));
chk('源码：不用 XZ.sheet（那会收掉用户正开着的面板）', !/XZ\.sheet\s*\(/.test(src));
chk('源码：壳清单收了这一支，且排在 media 后面', shell.scripts.indexOf('js/img-source.js') === shell.scripts.indexOf('js/media.js') + 1);
chk('CSS：v276 菜单形制在', /v276 · 选图来源/.test(css) && /\.imgsrc-row b\{/.test(css) && /\.imgsrc-tip\{/.test(css));

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 14000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(200); } return false; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 3, mobile: true });
    /* 触屏设备：pointer:coarse 与 maxTouchPoints 一起变真，等于手机那一档 */
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?imgsrc=' + Date.now() + '#/home' });
    chk('页面就绪（XZ.imgSource 在）', await waitFor(`!!(window.XZ && XZ.imgSource && XZ.topLayer)`));
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1})()`);
    await sleep(200);
    chk('触屏档被认出来', await ev(`XZ.imgSource.isCoarse() === true`), await ev(`navigator.maxTouchPoints`));

    /* 真鼠标点：屏幕中心一个像素 —— elementFromPoint 认可的才点（别用 el.click() 绕 pointer-events） */
    const tap = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();if(!r.width)return null;return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
      if (!p) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(260); return true;
    };

    /* 复刻 media.js 那枚常驻隐藏 input（表情包 / 图片 / 头像全走它） */
    await ev(`(function(){
      var i=document.createElement('input'); i.type='file'; i.accept='image/*'; i.multiple=true;
      i.setAttribute('data-srcmenu','1');   /* 2026-12-24：只有字卡库批量添图点名要这张菜单 */
      i.style.display='none'; document.body.appendChild(i);
      i.__got=null; i.addEventListener('change',function(){ i.__got=Array.prototype.map.call(i.files||[],function(f){return f.name;}); });
      window.__pick=i; window.__prevented=null;
      i.addEventListener('click',function(e){ window.__prevented=e.defaultPrevented; });
      return 1})()`);
    await ev(`window.__pick.click(); 1`);
    await sleep(280);
    chk('点图片文件框：原生选择器被拦下', await ev(`window.__prevented === true`), await ev(`window.__prevented`));
    chk('菜单弹出', await ev(`!!document.querySelector('.ov-imgsrc')`));
    chk('菜单形制：抬头 + 两行 + 说明', await ev(`(function(){
      var o=document.querySelector('.ov-imgsrc'); if(!o) return false;
      var t=o.querySelector('.sheet-hd b').textContent.replace(/\\s+/g,'');
      var rows=[].map.call(o.querySelectorAll('.imgsrc-row b'),function(x){return x.textContent;});
      return t==='选择图片来源' && rows[0]==='系统相册' && rows[1]==='浏览文件' && !!o.querySelector('.imgsrc-tip');
    })()`), await ev(`(function(){var o=document.querySelector('.ov-imgsrc');return o?o.textContent.replace(/\\s+/g,''):null})()`));
    chk('两行都带一句副标题', await ev(`document.querySelectorAll('.ov-imgsrc .imgsrc-row small').length === 2`));
    await ev(`XZ.imgSource.close(); 1`);

    /* 反向对照：普通图片框（聊天「添加图片」/头像）不再拦——直接交给系统相册 */
    chk('触屏档普通图片框不拦、不弹菜单', await ev(`(function(){
      var i=document.createElement('input'); i.type='file'; i.accept='image/*';
      i.style.display='none'; document.body.appendChild(i);
      var pre=null; i.addEventListener('click',function(e){pre=e.defaultPrevented;});
      i.click();
      var opened=!!document.querySelector('.ov-imgsrc');
      i.remove();
      return pre===false && opened===false && XZ.imgSource.wantsMenu(i)===false;
    })()`), await ev(`!!document.querySelector('.ov-imgsrc')`));
    chk('媒体选择器：srcMenu 才挂标记、下一发自动摘掉', await ev(`(function(){
      var proto=HTMLInputElement.prototype, orig=proto.click, log=[];
      proto.click=function(){ if(this.type==='file' && this.accept==='image/*'){ log.push(this.hasAttribute('data-srcmenu')); return; } return orig.call(this); };
      try {
        XZ.media.pickImages(function(){}, function(){}, { anim: true, srcMenu: true });
        XZ.media.pickImages(function(){}, function(){}, { anim: true });
      } finally { proto.click=orig; }
      return JSON.stringify(log)==='[true,false]';
    })()`));
    /* 并把菜单重新开起来，接着量后面的「浏览文件」与层栈 */
    await ev(`window.__pick.click(); 1`);
    await sleep(280);
    chk('菜单再次弹出', await ev(`!!document.querySelector('.ov-imgsrc')`));
    chk('进了层栈（返回键 / Esc 撤得动）', await ev(`(function(){var t=XZ.topLayer();return !!t && typeof t.close==='function'})()`));

    /* 「浏览文件」：记下它新建的那枚 input，量它到底有没有 accept */
    await ev(`(function(){window.__made=[];var o=document.createElement.bind(document);
      document.createElement=function(t,a){var el=o(t,a);if(t&&String(t).toLowerCase()==='input')window.__made.push(el);return el;};
      return 1})()`);
    chk('真点「浏览文件」', await tap('.ov-imgsrc [data-src="files"]'));
    chk('菜单收起（交回系统选择器之前先让路）', await ev(`!document.querySelector('.ov-imgsrc')`));
    chk('新建的 input 不写 accept、跟原 input 一样多选', await ev(`(function(){
      var i=window.__made[0]; if(!i) return false;
      return i.type==='file' && !i.hasAttribute('accept') && i.multiple===true;
    })()`), await ev(`(function(){var i=window.__made[0];return i?{accept:i.getAttribute('accept'),multiple:i.multiple}:null})()`));

    /* 模拟用户挑完：塞一张 PNG + 一个 txt，只有图片该交回去 */
    await ev(`(function(){
      var i=window.__made[0], dt=new DataTransfer();
      dt.items.add(new File([new Uint8Array([137,80,78,71])],'a.png',{type:'image/png'}));
      dt.items.add(new File([new Uint8Array([104,105])],'note.txt',{type:'text/plain'}));
      i.files=dt.files; i.dispatchEvent(new Event('change',{bubbles:true}));
      return 1})()`);
    await sleep(260);
    chk('图片交回原入口，非图片被筛掉', await ev(`JSON.stringify(window.__pick.__got)==='["a.png"]'`), await ev(`JSON.stringify(window.__pick.__got)`));
    chk('交回后那枚临时 input 摘掉了', await ev(`window.__made[0].isConnected === false`));

    /* 单选的那一枚：一次交三张只收第一张 */
    await ev(`(function(){window.__one=null;var i=document.createElement('input');i.type='file';i.accept='image/*';
      i.style.display='none';document.body.appendChild(i);
      i.addEventListener('change',function(){window.__one=Array.prototype.map.call(i.files||[],function(f){return f.name;});});
      window.__pickOne=i;return 1})()`);
    chk('单选 input 交三张只留一张', await ev(`(function(){
      var dt=new DataTransfer();
      ['1.png','2.png','3.png'].forEach(function(n,i){dt.items.add(new File([new Uint8Array([1,2,3])],n,{type:'image/png'}));});
      var box=document.createElement('input'); box.type='file';
      XZ.imgSource.deliver(window.__pickOne, Array.prototype.slice.call(dt.files));
      return JSON.stringify(window.__one)==='["1.png"]';
    })()`), await ev(`JSON.stringify(window.__one)`));

    /* 全是非图片：一个字都不该交回去，且要说一句话 */
    chk('全非图片：不交回、不静默', await ev(`(function(){
      window.__toast=null; var old=XZ.toast; XZ.toast=function(m){window.__toast=m;};
      var before=window.__one;
      XZ.imgSource.deliver(window.__pickOne,[new File([new Uint8Array([1])],'x.txt',{type:'text/plain'})]);
      XZ.toast=old;
      return window.__one===before && !!window.__toast;
    })()`), await ev(`window.__toast`));

    /* Esc 关：层栈那条路 */
    await ev(`XZ.imgSource.open(window.__pickOne); 1`);
    chk('再开一次菜单', await ev(`!!document.querySelector('.ov-imgsrc')`));
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(220);
    chk('Esc 收起菜单，body 里不留节点', await ev(`!document.querySelector('.ov-imgsrc') && !document.querySelector('.ov-imgsrc')`));

    /* 全站最常见的写法是 <label class="pbtn">选 图<input type=file></label>：
       手指点的是 label，浏览器把这一下转发给 input——捕获层得在转发的那一发上拦住。 */
    await ev(`(function(){var l=document.createElement('label');
      l.style.cssText='position:fixed;left:8px;top:8px;z-index:99;padding:6px 10px;background:#fff';
      l.innerHTML='选 图<input type="file" accept="image/*" data-srcmenu="1" style="display:none">';
      l.id='__lab'; document.body.appendChild(l); return 1})()`);
    chk('真点 label 包着的选图钮', await tap('#__lab'));
    chk('label 那一发也被拦下并弹菜单', await ev(`!!document.querySelector('.ov-imgsrc')`));
    await ev(`XZ.imgSource.close(); 1`);

    /* 菜单要叠在用户正开着的面板之上，且**不许**把那个面板收掉
       （组详情／装扮里就有选图钮，面板一摘 input 离了文档，选择器再也唤不出来）。 */
    await ev(`XZ.sheet('测试面板','<p id="__inSheet">x</p>'); 1`);
    await sleep(260);
    chk('先开一张普通面板', await ev(`!!document.querySelector('#__inSheet')`));
    await ev(`XZ.imgSource.open(window.__pickOne); 1`);
    await sleep(240);
    chk('选图菜单叠在面板之上', await ev(`(function(){
      var o=document.querySelector('.ov-imgsrc'); if(!o) return false;
      var r=o.querySelector('.sheet').getBoundingClientRect();
      var hit=document.elementFromPoint(Math.round(r.left+r.width/2), Math.round(r.top+8));
      return !!hit && !!hit.closest('.ov-imgsrc');
    })()`));
    chk('下面那张面板没被收掉', await ev(`!!document.querySelector('#__inSheet')`));
    await ev(`XZ.imgSource.close(); XZ.closeSheet(); 1`);

    /* 反向对照 ①：非图片的文件框（导入 JSON / CSS）一律不拦 */
    chk('反向对照：非图片文件框不拦', await ev(`(function(){
      var i=document.createElement('input'); i.type='file'; i.accept='.json,application/json';
      i.style.display='none'; document.body.appendChild(i);
      var pre=null; i.addEventListener('click',function(e){pre=e.defaultPrevented;});
      window.__prevented2=null; i.click();
      window.__prevented2=pre;
      var opened=!!document.querySelector('.ov-imgsrc');
      i.remove();
      return pre===false && opened===false;
    })()`), await ev(`window.__prevented2`));

    /* 反向对照 ②：桌面档（无触屏）照旧直接开文件框。
       ⚠ 别靠 Emulation.setTouchEmulationEnabled(false) 回退：关掉之后
         navigator.maxTouchPoints 仍是 5（量具自己踩过），要直接压这一档能力。 */
    chk('反向对照：桌面档 isCoarse 为假', await ev(`(function(){
      var mm=window.matchMedia.bind(window);
      window.matchMedia=function(q){ return /pointer:\\s*coarse/.test(String(q)) ? {matches:false,media:q,addListener:function(){},removeListener:function(){},addEventListener:function(){},removeEventListener:function(){}} : mm(q); };
      try{Object.defineProperty(navigator,'maxTouchPoints',{get:function(){return 0},configurable:true});}catch(e){}
      return XZ.imgSource.isCoarse() === false;
    })()`), await ev(`navigator.maxTouchPoints`));
    chk('反向对照：桌面档点图片文件框不拦、不弹菜单', await ev(`(function(){
      var i=document.createElement('input'); i.type='file'; i.accept='image/*';
      i.style.display='none'; document.body.appendChild(i);
      var pre=null; i.addEventListener('click',function(e){pre=e.defaultPrevented;});
      i.click();
      var opened=!!document.querySelector('.ov-imgsrc');
      i.remove();
      return pre===false && opened===false;
    })()`));
    chk('零异常', exceptions.length === 0, exceptions);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.close();
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();

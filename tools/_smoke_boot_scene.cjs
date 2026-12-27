/* ===========================================================
   _smoke_boot_scene.cjs — 开屏窗景：一扇小窗＋蓝天白云（2026-12-20，照用户初版）
   跑法：node tools/_smoke_boot_scene.cjs（自起 8879 + 无头 Chrome；不出网）
         XZ_SERVE=dist node tools/_smoke_boot_scene.cjs（验产物）
   ⚠ A 段静态判据一律读**源码**（js/ css/ index.html），不跟 XZ_SERVE 走：dist 是压缩过的
     （函数名改了、段注删了、CSS 并成一行），拿源码的正则去套 dist 必红——那是量具的口径错，
     不是产物缺东西（2026-12-26 修：此前 dist 上 111/10，十条全是静态）。运行期才按 XZ_SERVE 服务哪棵树。

   用户初版（原话）：「一扇打开一点的小窗户，窗外是蓝天、白云和一点阳光；配色奶白、浅蓝、淡黄；
   风格软萌、清新、精致的扁平插画；避免文字、复杂装饰、过多天气元素」「我想让它看起来像一扇
   每天都能看到不同风景的小窗户」；此前还说过「唯美一点，要有动画呀」。
   加上 2026-11-21 定下的「窗外没有城市，这只是一个窗户」。

   守这些：
     A 静态：窗外只有天——没有山、湖、城市、芦苇、花枝那些「景」；云是一笔闭合弧线的 sprite、两段平涂；
       引擎与调试钩子在位；图片档垫底；CSS v487 玻璃胶囊；文案不写街景／远山。
     B 运行期：窗外是一条天渐变（底比顶亮，没有地面）；十档 × 钉时段各画各的且都在动；
       零件对档（太阳露不露、月亮星子、雨丝雪花花瓣、薄纱、虹、暖光斑）；日月在上面时云不盖它；
       天气真的换了天色。
     B2 2026-12-27 重画（用户「很丑、根本不知道在画什么，你没有上网学习和参考素材吗」——照 Fluent
       扁平天气图标那套画法重画）：太阳往上亮度一路不升（没有荷包蛋那圈暗环）；云的上边过渡 ≤ 3 个
       抗锯齿像素（干脆，不发虚）；云只两段平涂（亮面近白＋云腹一条偏天色的影）；构图按槽位。
     C 空窗档：图片模式没照片＝晴窗景垫底（时段跟真实钟点）＋玻璃引导胶囊（一行标题、在窗内、
       点了真开面板），也在动。
     D 320 窄屏与站点夜间主题。
     E 一帧的 JS 耗时 < 16ms；不写 settings.weather；零异常。
   反向对照：晴天玻璃 canvas 是空的 → 帧差必须为 0（证明帧差量得出「没在动」）；
     同一档天气重掷一次，天色必须几乎不变（证明「换了天色」是天气带来的，不是随机带来的）。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8879, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bootscene-' + Date.now());
const WX = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'sunset', 'night', 'fog', 'afterrain', 'spring'];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');   /* 静态判据只读源码，见头注 */

/* 页面里的小工具（都返回可序列化的值） */
const DIFF = sel => `(function(){var c=document.querySelector(${JSON.stringify(sel)});if(!c)return Promise.resolve(null);var x=c.getContext('2d');
  var a=x.getImageData(0,0,c.width,c.height).data;
  return new Promise(function(res){setTimeout(function(){var b=x.getImageData(0,0,c.width,c.height).data,n=0,d=0;
    for(var i=0;i<a.length;i+=16){n++;if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>6)d++;}
    res(+(d/n).toFixed(4));},360);});})()`;
const COLORS = `(function(){var c=document.querySelector('.boot-out');if(!c)return {n:0,colors:0};
  var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0,cs={};
  for(var i=0;i<d.length;i+=64){if(d[i+3]>8){n++;cs[d[i]+','+d[i+1]+','+d[i+2]]=1;}}return {n:n,colors:Object.keys(cs).length};})()`;
/* 某一逻辑行（按 CSS 像素给 y）的平均色 */
const ROW = y => `(function(){var c=document.querySelector('.boot-out'),r=c.getBoundingClientRect(),k=c.height/r.height;
  var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,yy=Math.max(0,Math.min(c.height-1,Math.round((${y})*k))),s=[0,0,0],n=0;
  for(var x=0;x<c.width;x+=6){var i=(yy*c.width+x)*4;s[0]+=d[i];s[1]+=d[i+1];s[2]+=d[i+2];n++;}
  return [Math.round(s[0]/n),Math.round(s[1]/n),Math.round(s[2]/n)];})()`;
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const lum = a => .299 * a[0] + .587 * a[1] + .114 * a[2];
/* 2026-12-27 重画的三件量具（都读 .boot-out 的像素，设备像素）：
   · SUNRAY：从太阳圆心竖直往上取一列亮度——轮身之外必须一路变暗（没有「先暗一圈再亮」的荷包蛋环）；
   · CLOUDPX：每朵云沿竖直方向找「天→云」的那条上边，量过渡宽（干脆的边只有 1～3 个抗锯齿像素），
     再在最高的那个鼓包上取亮面色与贴底的影色（两段平涂：亮面近白，影更暗一点、偏天色）。 */
const SUNRAY = b => `(function(){var c=document.querySelector('.boot-out'),r=c.getBoundingClientRect(),k=c.height/r.height;
  var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,out=[],cx=Math.round(${b.x}*k),rr=${b.r}*k,y0=Math.max(2,Math.round(${b.y}*k-rr*3.4)),y1=Math.round(${b.y}*k);
  for(var y=y1;y>=y0;y--){var i=(y*c.width+cx)*4;out.push([+((y1-y)/rr).toFixed(2),.299*d[i]+.587*d[i+1]+.114*d[i+2]]);}
  return {ray:out,reached:+((y1-y0)/rr).toFixed(2)};})()`;
const CLOUDPX = boxes => `(function(){var c=document.querySelector('.boot-out'),r=c.getBoundingClientRect(),k=c.height/r.height;
  var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,W=c.width,H=c.height,px=function(x,y){x=Math.max(0,Math.min(W-1,x|0));y=Math.max(0,Math.min(H-1,y|0));var i=(y*W+x)*4;return [.299*d[i]+.587*d[i+1]+.114*d[i+2],d[i],d[i+1],d[i+2]];};
  var res=[];
  ${JSON.stringify(boxes)}.forEach(function(bx){var x0=Math.round(bx[0]*k),y0=Math.round(bx[1]*k),w=Math.round(bx[2]*k),h=Math.round(bx[3]*k),edges=[],best=null;
    for(var x=Math.max(2,x0+6);x<Math.min(W-3,x0+w-6);x+=3){
      var ya=Math.max(0,y0-14),yb=Math.min(H-5,y0+h-2),col=[],y;
      for(y=ya;y<=yb;y++)col.push(px(x,y)[0]);
      var bi=-1,bd=0;for(y=4;y<col.length-5;y++){var st=col[y+4]-col[y-4];if(st>bd){bd=st;bi=y;}}
      if(bi<0||bd<16)continue;                                 /* 这根竖线上没有够分量的「天→云」 */
      var lo=col[bi-4],hi=col[bi+4],t=.12*(hi-lo),a=bi,b=bi;   /* 边两侧的色；中间色只许占 1～3 个像素 */
      while(a>1&&col[a-1]>lo+t&&col[a-1]<hi-t)a--;
      while(b<col.length-2&&col[b+1]>lo+t&&col[b+1]<hi-t)b++;
      edges.push(b-a+1);
      if(!best||ya+bi<best.top)best={top:ya+bi,x:x,bottom:y0+h};
    }
    /* 亮面：在盒子中上部取一片网格（列 .3~.7、行 .20~.40），取最亮的那个——一定落在云身没影的地方，
       星子／光线／别的云压在边上都带不偏；影：盒子近底那一行取列 .35/.5/.65 三个点，取中位（平底那一段一定是云）
       ⚠ 盒底是 view() 里不带起伏的数，云当帧上下浮 ±2.4 CSS 像素，取样点要离盒底够远（.94 高） */
    var sLit=null,i,j,cx2,cy2,cc,list=[],mid;
    for(j=.20;j<=.40;j+=.05)for(i=.30;i<=.70;i+=.05){cc=px(Math.round(x0+w*i),Math.round(y0+h*j));if(!sLit||cc[0]>sLit[0])sLit=cc;}
    for(i=.35;i<=.66;i+=.15){list.push(px(Math.round(x0+w*i),Math.round(y0+h*.94)));}
    list.sort(function(a,b){return a[0]-b[0]});mid=list[1];
    if(best&&sLit&&mid)res.push({edges:edges,lit:sLit.slice(1),shade:mid.slice(1)});
    else res.push({edges:edges,lit:null,shade:null});
  });
  return res;})()`;
const SWEEP = `try{document.querySelectorAll('.hello,.hello-ov,.hello-note,.gate,.confirm').forEach(function(n){n.parentNode&&n.parentNode.removeChild(n)});}catch(e){}; true`;

(async () => {
  /* ---------- A 静态 ---------- */
  console.log('[A] 静态');
  const boot = read('js/boot.js'), css = read('css/muse-views.css'), idx = read('index.html'), app = read('js/app.js');
  chk('窗外只有天：湖面／近岸／芦苇／花枝／萤火那些「景」的函数与字段都没了',
    !/function paintWater\(/.test(boot) && !/function paintReeds\(/.test(boot) && !/function buildBranch\(/.test(boot) &&
    !/function paintSceneBackdrop\(/.test(boot) && !/function paintFlies\(/.test(boot) &&
    !/s\.ridges|s\.reeds|s\.shim|s\.waterL|ridgeL|foreL|s\.flies|s\.driz/.test(boot));
  chk('旧色块街景也回不来（没有楼房循环）', !/fillRect\(x, hy - h, w, h \+ 8\)/.test(boot) && !/远处楼房/.test(boot));
  chk('新引擎在位：buildScene / paintScene / cloudSprite / paintRainbow / sceneView',
    ['function buildScene(', 'function paintScene(', 'function cloudSprite(', 'function paintRainbow(', 'function sceneView('].every(k => boot.indexOf(k) >= 0));
  chk('云 sprite：轮廓是一笔闭合弧线（平底写进路径里，不靠裁切）＋影只在云身里铺（source-atop）＋按 2 倍存不缩回',
    /function shape\(c\) \{/.test(boot) && /c\.moveTo\(x0, base\);/.test(boot) && /c\.closePath\(\);\s+\/\* 沿平底回到起点 \*\//.test(boot) &&
    /bx\.globalCompositeOperation = 'source-atop';/.test(boot) &&
    /pw: \(x1 - x0\) \* SS, ph: \(base - y0 \+ 3\) \* SS/.test(boot) && !/imageSmoothingQuality/.test(boot));
  /* 2026-12-27 三轮：第一轮（用户「很丑、根本不知道在画什么」后照参考重画，硬边两段平涂）→ 第二轮（用户「还不如旧版好看」
     后改软：渐变＋月牙影）→ 第三轮（用户「还不是不如最左的旧版好看」后把旧版那种多鼓包、软边、淡影的蓬松云请回来，
     只修旧版两处毛病：影色不再脏灰、外缘不糊成一团）。旧画法都回不来——几枚分离的圆串、宽扁底座 ellipse、
     裁出来的平底、整条直边的云腹色带、月牙影那套 destination-in 蒙版。现在是：5～7 个大小不一、高低错落的鼓包，
     整朵竖向渐变（顶白→底影），云腹一团椭圆软影，最后整张柔化 1 个像素。 */
  const spriteSrc = boot.slice(boot.indexOf('function cloudSprite('), boot.indexOf('function buildScene('));
  chk('云是旧版那种多鼓包蓬松软云：5～7 个鼓包高低错落＋竖向渐变＋云腹椭圆软影＋整张柔化 1px；旧画法回不来',
    spriteSrc.length > 200 && (spriteSrc.match(/\.filter = 'blur\(/g) || []).length === 1 && /out\.x\.filter = 'blur\(' \+ \(far \? \.7 : 1\.0\)/.test(spriteSrc) &&
    /5 \+ Math\.floor\(q\(\) \* 3\)/.test(spriteSrc) && /Math\.max\(\.38, 1 - d \* \(\.25 \+ q\(\) \* \.04\)/.test(spriteSrc) &&
    /bx\.createLinearGradient\(0, top, 0, base\)/.test(spriteSrc) && /bx\.createRadialGradient\(0, 0, 0, 0, 0, rw\)/.test(spriteSrc) &&
    /rg\.addColorStop\(0, css\(shade, \.40\)\)/.test(spriteSrc) && !/destination-in|destination-out/.test(spriteSrc) &&
    !/shape\(bx, R \* \.36\)/.test(spriteSrc) && !/bx\.rect\(0, 0, BW, base\); bx\.clip\(\);/.test(boot) && !/cx2\.ellipse\(ecx, ecy, erx, 20, 0, 0, 6\.2832\)/.test(boot) &&
    /\(L\[i\]\.r \+ L\[i \+ 1\]\.r\) \* \(\.62 \+ q\(\) \* \.10\)/.test(boot) && /cmix\(shade, sky\[1\], \.12\)/.test(boot) &&
    /\['#ffffff', '#c4dbef'\]/.test(boot) && /afternoon: \['#8ac4ec', '#b7def5', '#eaf6fc'\]/.test(boot));
  chk('太阳亮心居中、没有那圈发暗的环、外面几道很淡的细长光线；月牙一笔填成（不裁不挖）；云按槽位排',
    /var dg = x\.createRadialGradient\(b\.x, b\.y, 0, b\.x, b\.y, b\.r\);/.test(boot) && !/b\.r \* 1\.42, 0, 6\.2832/.test(boot) &&
    /var RL = Math\.max\(W, H\) \* 1\.3/.test(boot) && /Math\.cos\(an - rw\) \* RL/.test(boot) &&
    !/mx\.clip\(\)/.test(boot) && !/globalCompositeOperation = 'destination-out'/.test(boot.slice(boot.indexOf('function buildScene('), boot.indexOf('function ensureFallback('))) &&
    /var nearS = lowBody \? \[\['b', \.36, \.56, \.30\], \['m', \.34, \.42, \.80\]/.test(boot) && /var farS = lowBody \? \[\['m', \.38, \.18, \.16\]/.test(boot) &&
    /s\.moonG = mg;/.test(boot) && /x\.globalAlpha = \.72 \+ \.28 \* breath;\s+x\.drawImage\(s\.moonG\.c/.test(boot));
  /* 2026-12-22 用户「窗户中间的线还是没删掉」：对开两扇并成一整扇玻璃，中缝整条拿掉。
     反向对照：旧版两扇（boot-sash-l/r + flex + rotateY + border-right）过不了这条。 */
  const mv = read('css/muse.css');
  chk('开屏是一整扇玻璃，中间没有竖线（单 sash、无 flex 分栏／无 rotateY／无中缝边框）',
    (idx.match(/class="boot-sash"/g) || []).length === 1 &&
    !/boot-sash-l|boot-sash-r/.test(idx) && !/boot-sash-l|boot-sash-r/.test(mv) &&
    !/\.boot-sashes\{[^}]*display:flex/.test(mv) &&
    !/\.boot-sash-r\{[^}]*rotateY/.test(mv) &&
    !/placeBody/.test(boot) && !/cw \* \.36/.test(boot));
  chk('用户初版口径写在引擎段注里（小窗＋蓝天白云／软萌扁平插画／避免复杂装饰与过多天气元素）',
    /一扇小窗＋蓝天白云/.test(boot) && /软萌、清新、精致的扁平插画/.test(boot) && /避免文字、复杂装饰、过多天气元素/.test(boot));
  chk('「窗外就是天，别再加景」的提醒留在段注里', /窗外就是天/.test(boot));
  chk('调试钩子：again(type, period) 可钉时段；view() 读窗外那一幅（带每朵云的位置）',
    /again: function \(type, period\)/.test(boot) && /view: sceneView/.test(boot) && /forcedPeriod = \(PERIODS\.indexOf\(period\) >= 0\) \? period : ''/.test(boot) &&
    /cloudBoxes: boxes/.test(boot));
  chk('图片档垫底：ensureFallback 在，paintBackdrop 的图片档无照片分支走它',
    /function ensureFallback\(\)/.test(boot) && /if \(bootMode !== 'scene'\) ensureFallback\(\);/.test(boot));
  chk('省帧件：凝雾当玻璃 canvas 的 CSS 背景、细雪并成一笔、开销超 30ms 自动 lite',
    /glass\.style\.backgroundImage = 'url\(' \+ fogLayer\.toDataURL\(\) \+ '\)'/.test(boot) &&
    /gctx\.moveTo\(f\.x \+ f\.r, f\.y\);/.test(boot) && /s\.frame > 5 && s\.cost > 30\) s\.lite = true/.test(boot));
  chk('主循环逐帧重画窗外（sceneOn 时 updateScene + paintScene）',
    /if \(sceneOn\) \{ updateScene\(dt \* slow, \(ts - r0\) \/ 1000\); paintScene\(\(ts - r0\) \/ 1000\); \}/.test(boot));
  chk('玻璃层只留贴着玻璃的那一层（云 sprite 不往玻璃 canvas 上画）',
    !/gctx\.drawImage\([a-zA-Z.]*spr/.test(boot) && !/gctx\.drawImage\(c\.spr/.test(boot));
  chk('CSS v487：胶囊吃玻璃令牌、按内容定宽、夜档与实底档各有覆盖',
    /v487 · 开屏：空窗引导改成玻璃胶囊/.test(css) && /\.boot\[data-boot-mode="image"\] \.boot-guide\{[\s\S]*?width:max-content;/.test(css) &&
    /--glass-blur-1/.test(css.slice(css.indexOf('v487 · 开屏'))) &&
    /html\[data-theme="night"\] \.boot\[data-boot-mode="image"\] \.boot-guide\{color:#e9edf2\}/.test(css) &&
    /html\[data-chrome="solid"\] \.boot\[data-boot-mode="image"\] \.boot-guide\{background:var\(--sheet-glass\)\}/.test(css));
  chk('引导文案是「把窗外换成你的照片」', /<span class="boot-guide-tt">把窗外换成你的照片<\/span>/.test(idx));
  chk('文案不再写「街景／远山／湖山／一片湖」（boot.js / app.js / index.html；boot.js 只留「别再往窗外加景」那句提醒）',
    !/街景|远山|湖山|一片湖/.test(boot.replace(/⚠ 别再往窗外加「景」[^\n]*\n/, '')) && !/街景|远山|湖山|一片湖/.test(app) && !/街景|远山|湖山|一片湖/.test(idx));

  /* ---------- 运行期 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const consoleErrors = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没找到自己的那枚页签');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(r.error.message);
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text || 'eval error');
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'try{localStorage.setItem("xz-gate-ok","1");localStorage.removeItem("xuzika-v1");}catch(e){}' });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(1300);
    for (let i = 0; i < 60; i++) {
      if (await ev('!!(window.XZ && XZ.splash && XZ.splash.view && XZ.bootMode && document.getElementById("boot"))')) break;
      await sleep(200);
    }
    await ev(SWEEP);
    const VIEW = 'JSON.stringify(XZ.splash.view())';
    const view = async () => JSON.parse(await ev(VIEW));
    const mode0 = await ev('XZ.bootMode()');
    const wx0 = await ev('JSON.stringify(XZ.data.settings.weather)');

    console.log('[B] 运行期');
    /* 冷启动：混合档、没照片 → 落窗景 */
    const c0 = await view();
    chk('冷启动（混合、无照片）窗外就是窗景', c0.on === true && c0.fallback === false && WX.indexOf(c0.kind) >= 0, c0);
    chk('有云（近的＋远的），窗外尺寸读得到', c0.clouds >= 2 && c0.nearClouds >= 1 && c0.farClouds >= 1 && c0.w > 200 && c0.h > 300, c0);

    async function replay(type, period) {
      await ev('XZ.bootModeSet("scene"); XZ.splash.again(' + JSON.stringify(type) + ',' + JSON.stringify(period) + '); true');
      await sleep(420);
      const v = await view();
      const col = await ev(COLORS);
      const diff = await ev(DIFF('.boot-out'));
      const top = await ev(ROW(1.5)), bot = await ev(ROW(v.h - 2));
      return { v: v, colors: col.colors, diff: diff, top: top, bot: bot };
    }
    const PLAN = [['clear', 'afternoon'], ['cloudy', 'afternoon'], ['rain', 'afternoon'], ['storm', 'afternoon'], ['snow', 'afternoon'],
      ['sunset', 'dusk'], ['night', 'night'], ['fog', 'afternoon'], ['afterrain', 'afternoon'], ['spring', 'afternoon'],
      ['clear', 'morning'], ['clear', 'dusk'], ['clear', 'night'], ['rain', 'night'], ['snow', 'dusk'], ['fog', 'morning'], ['spring', 'dusk'], ['storm', 'night']];
    const R = {};
    const cloudPlan = { clear: [2, 2], cloudy: [4, 2], rain: [3, 2], storm: [4, 2], snow: [3, 1], sunset: [2, 2], night: [2, 2], fog: [1, 1], afterrain: [2, 2], spring: [3, 1] };
    const sunny = { clear: 1, spring: 1, afterrain: 1, sunset: 1 };
    let allBoxesOk = true, boxesGot = [];
    for (const [t, p] of PLAN) {
      const r = await replay(t, p);
      const k = t + '/' + p;
      R[k] = r;
      const v = r.v, bodyShown = v.night ? v.moon : !!sunny[t];
      chk('钉住 ' + k + '：档与时点都对上，云的数量对表', v.kind === t && v.period === p && v.on === true && v.nearClouds === cloudPlan[t][0] && v.farClouds === cloudPlan[t][1], { near: v.nearClouds, far: v.farClouds });
      chk('  画面不止一种颜色（> 8 色）', r.colors > 8, r.colors);
      chk('  窗外真的在动（帧差 > .003）', r.diff > .003, r.diff);
      chk('  窗外是一条天：底行比顶行亮（没有地面、没有山）', lum(r.bot) - lum(r.top) > 8, { top: r.top, bot: r.bot, d: Math.round(lum(r.bot) - lum(r.top)) });
      /* 日月在场时，起手没有一朵云盖住它（给它留 1.9 倍半径的一块，去掉云的起伏与 400ms 的飘动） */
      if (bodyShown) {
        const b = v.body, m = b.r * 1.9 - 14, x0 = b.x - m, x1 = b.x + m, y0 = b.y - m, y1 = b.y + m;
        const hit = v.cloudBoxes.filter(bx => !(bx[0] + bx[2] < x0 || bx[0] > x1) && !(bx[1] + bx[3] < y0 || bx[1] > y1));
        if (hit.length) { allBoxesOk = false; boxesGot.push(k + ':' + JSON.stringify(hit)); }
      }
    }
    chk('日月露脸的那几档：没有一朵云起手盖在日月上', allBoxesOk, boxesGot);
    const g = k => R[k].v;
    chk('晴天（午后）露太阳、不下雨不下雪、四团暖光斑', g('clear/afternoon').sun === true && g('clear/afternoon').rain === 0 && g('clear/afternoon').flakes === 0 && g('clear/afternoon').spots === 4, g('clear/afternoon'));
    chk('多云不露太阳、只留三团淡淡的光斑', g('cloudy/afternoon').sun === false && g('cloudy/afternoon').spots === 3, g('cloudy/afternoon'));
    chk('雨／雷雨／雪／雾不露太阳，也没有暖光斑',
      ['rain/afternoon', 'storm/afternoon', 'snow/afternoon', 'fog/afternoon'].every(k => R[k].v.sun === false && R[k].v.spots === 0));
    chk('春日／雨后／日落露太阳、带暖光斑', ['spring/afternoon', 'afterrain/afternoon', 'sunset/dusk', 'spring/dusk'].every(k => R[k].v.sun === true && R[k].v.spots >= 3));
    chk('太阳的位置：午后挂在上头（13%~23% 高），清晨／傍晚又大又低（55%~64% 高）',
      g('clear/afternoon').body.y / g('clear/afternoon').h > .13 && g('clear/afternoon').body.y / g('clear/afternoon').h < .23 &&
      g('clear/dusk').body.y / g('clear/dusk').h > .55 && g('clear/dusk').body.y / g('clear/dusk').h < .64 &&
      g('clear/morning').body.y / g('clear/morning').h > .55 && g('clear/morning').body.y / g('clear/morning').h < .64 &&
      g('clear/dusk').body.r > g('clear/afternoon').body.r * 1.25,
      { afternoon: g('clear/afternoon').body, dusk: g('clear/dusk').body });
    chk('夜里月牙挂在中天偏上（12%~24% 高），有星、有七颗四角大星',
      g('night/night').moon === true && g('night/night').sun === false && g('night/night').stars > 75 && g('night/night').sparkles === 7 &&
      g('night/night').body.y / g('night/night').h > .12 && g('night/night').body.y / g('night/night').h < .24, g('night/night'));
    chk('晴夜也有月牙有星；雨夜／雷夜没有月牙，星也稀', g('clear/night').moon === true && g('clear/night').stars > 75 &&
      g('rain/night').moon === false && g('rain/night').stars < 12 && g('rain/night').sparkles === 0 && g('storm/night').moon === false,
      { clearNight: g('clear/night').stars, rainNight: g('rain/night').stars });
    chk('下雨是蓝灰的天：窗外雨丝 30 条；雷雨 42 条；都不下雪', g('rain/afternoon').rain === 30 && g('storm/afternoon').rain === 42 && g('rain/afternoon').flakes === 0 && g('storm/afternoon').flakes === 0,
      { rain: g('rain/afternoon').rain, storm: g('storm/afternoon').rain });
    chk('下雪才有雪花（38 片），别的档没有', g('snow/afternoon').flakes === 38 && ['clear/afternoon', 'rain/afternoon', 'fog/afternoon', 'night/night', 'spring/afternoon'].every(k => R[k].v.flakes === 0));
    chk('春日才有花瓣（18 片）', g('spring/afternoon').petals === 18 && ['clear/afternoon', 'snow/afternoon', 'sunset/dusk'].every(k => R[k].v.petals === 0));
    chk('雾天四道薄纱；别的档没有', g('fog/afternoon').veils === 4 && ['clear/afternoon', 'rain/afternoon', 'night/night', 'snow/afternoon'].every(k => R[k].v.veils === 0));
    chk('只有雨后有一道虹', g('afterrain/afternoon').rainbow === true && ['clear/afternoon', 'rain/afternoon', 'storm/afternoon', 'spring/afternoon', 'sunset/dusk'].every(k => R[k].v.rainbow === false));
    chk('鸟群只在白天不糟的天气出（0 或 3~5 只），雨／雷／雪／雾／夜里从不出来',
      ['rain/afternoon', 'storm/afternoon', 'snow/afternoon', 'fog/afternoon', 'night/night', 'rain/night', 'storm/night'].every(k => R[k].v.birds === 0) &&
      Object.keys(R).every(k => R[k].v.birds === 0 || (R[k].v.birds >= 3 && R[k].v.birds <= 5)));
    /* 天色真的跟着天气走：取天顶那一行（云从 5% 高起、日月在 12% 高以下才有身子，顶行只有天） */
    const skyGap = (a, b) => dist(R[a].top, R[b].top);
    chk('天气换了天色：雨／雪／雾的天顶与晴天差得开，雷雨差得最远',
      skyGap('rain/afternoon', 'clear/afternoon') > 24 && skyGap('snow/afternoon', 'clear/afternoon') > 24 &&
      skyGap('fog/afternoon', 'clear/afternoon') > 40 && skyGap('storm/afternoon', 'clear/afternoon') > 60 &&
      skyGap('storm/afternoon', 'clear/afternoon') > skyGap('rain/afternoon', 'clear/afternoon'),
      { rain: skyGap('rain/afternoon', 'clear/afternoon'), snow: skyGap('snow/afternoon', 'clear/afternoon'), fog: skyGap('fog/afternoon', 'clear/afternoon'), storm: skyGap('storm/afternoon', 'clear/afternoon') });
    const again = await replay('clear', 'afternoon');
    chk('  反向：同一档（晴天午后）重掷一次，天色几乎不变——换天色的是天气，不是随机',
      dist(again.top, R['clear/afternoon'].top) < 16, { first: R['clear/afternoon'].top, second: again.top });
    /* 帧差的反向对照：晴天玻璃上什么都没有 → 玻璃 canvas 帧差必须是 0 */
    const still = await ev(DIFF('.boot-glass'));
    chk('  反向：晴天的玻璃 canvas 是空的，帧差为 0（帧差量得出「没在动」）', still === 0, still);
    /* 一帧的 JS 耗时 */
    const perfV = await view();
    chk('一帧画完的 JS 耗时 < 16ms（本机不节流），没触发 lite', typeof perfV.cost === 'number' && perfV.cost < 16 && perfV.lite === false && perfV.frame >= 8, { cost: perfV.cost, lite: perfV.lite, frame: perfV.frame });

    /* ---------- 2026-12-27 重画（用户「很丑、根本不知道在画什么」）：三件像素级量具 ---------- */
    console.log('[B2] 重画：太阳没有暗环 · 云边干脆、两段平涂 · 构图按槽位');
    const V9 = ['clear/afternoon', 'cloudy/afternoon', 'clear/dusk', 'clear/morning', 'night/night'], v9 = {};
    /* 像素探针必须紧跟在各自那一次重放后面读——读的是画布当下的像素，晚一步画布已经是下一档的了 */
    for (const k of V9) {
      const [t, p] = k.split('/');
      await ev('XZ.bootModeSet("scene"); XZ.splash.again(' + JSON.stringify(t) + ',' + JSON.stringify(p) + '); true');
      await sleep(420);
      v9[k] = await view();
      v9[k].px = await ev(CLOUDPX(v9[k].cloudBoxes));
      if (v9[k].sun) v9[k].ray = await ev(SUNRAY(v9[k].body));
    }
    for (const k of ['clear/afternoon', 'clear/dusk', 'clear/morning']) {
      const v = v9[k], high = v.body.y / v.h < .4, lim = high ? 3.2 : 1.5, ray = v.ray, canReach = Math.min(lim, (v.body.y - 2) / v.body.r);
      const outside = ray.ray.filter(p => p[0] >= 1.05 && p[0] <= lim);
      let worst = 0, wi = 0;
      for (let i = 1; i < outside.length; i++) if (outside[i][1] - outside[i - 1][1] > worst) { worst = outside[i][1] - outside[i - 1][1]; wi = i; }
      chk('  ' + k + '：太阳往上没有发暗的环（轮身之外亮度一路不升，最大回升 ≤ 3）', ray.reached >= canReach - .15 && outside.length > 16 && worst <= 3,
        { reached: ray.reached, worst: +worst.toFixed(1), body: v.body, boxes: v.cloudBoxes, birds: v.birds, around: worst > 3 ? outside.slice(Math.max(0, wi - 3), wi + 3) : undefined });
    }
    for (const k of ['clear/afternoon', 'cloudy/afternoon', 'night/night']) {
      const v = v9[k], nearPx = v.px.slice(0, v.nearClouds).filter(p => p.edges.length), farPx = v.px.slice(v.nearClouds).filter(p => p.edges.length), seen = nearPx.concat(farPx);
      const all = seen.reduce((n, p) => n + p.edges.length, 0), crisp = seen.reduce((n, p) => n + p.edges.filter(e => e <= 3).length, 0);
      /* 斜着掠过鼓包肩膀的那几根竖线过渡天然偏宽，所以看占比：八成以上的竖线过渡 ≤ 3 个像素（发虚的旧版几乎每根都 ≥ 6） */
      chk('  ' + k + '：云的上边是脆的（八成以上的竖线过渡 ≤ 3 个抗锯齿像素）', seen.length >= 2 && all >= 8 && crisp / all >= .8, { clouds: seen.length, crisp: crisp, all: all, edges: seen.map(p => Math.max.apply(null, p.edges)) });
      const two = nearPx.every(p => Math.min.apply(null, p.lit) >= 215 && lum(p.lit) - lum(p.shade) >= 15 && dist(p.lit, p.shade) >= 14 && p.shade[2] >= p.shade[0]);
      chk('  ' + k + '：近云只两段平涂——亮面近白，云腹一条偏天色的影', nearPx.length >= 2 && two, nearPx.map(p => ({ lit: p.lit, shade: p.shade })));
    }
    let compOk = true, compGot = [];
    for (const k of V9) {
      const v = v9[k], near = v.cloudBoxes.slice(0, v.nearClouds), H = v.h, W = v.w, bodyShown = v.night ? v.moon : v.sun;
      let big = near[0];
      for (const b of near) if (b[2] * b[3] > big[2] * big[3]) big = b;
      const lowBody = v.body.y / H > .4, bcx = big[0] + big[2] / 2;
      const sideOk = !bodyShown || (bcx < W / 2) !== (v.body.x < W / 2);
      const bandOk = lowBody ? (big[1] + big[3]) <= H * .5 : big[1] >= H * .5;
      let overlapMax = 0;
      for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
        const a = near[i], b = near[j], ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
        if (ox > 0 && oy > 0) overlapMax = Math.max(overlapMax, ox * oy / Math.min(a[2] * a[3], b[2] * b[3]));
      }
      const ok = sideOk && bandOk && overlapMax <= .35;
      if (!ok) { compOk = false; compGot.push({ k, sideOk, bandOk, overlapMax: +overlapMax.toFixed(2), big, body: v.body, W, H }); }
    }
    chk('构图按槽位：最大的近云在日月另一边，日月挂上头时它在下半、又大又低时它在上半；近云彼此不叠成一团（重叠 ≤ 35%）', compOk, compGot);

    console.log('[C] 空窗档（图片模式、没照片）');
    await ev('XZ.bootModeSet("image"); XZ.splash.again(); true');
    await sleep(450);
    await ev(SWEEP);
    const f0 = await view();
    const hourExp = await ev('(function(){var h=new Date().getHours();return h>=5&&h<10?"morning":h<16?"afternoon":h<19?"dusk":"night"})()');
    chk('图片模式没照片：晴窗景垫底（fallback、晴天、时段跟真实钟点）', f0.on === true && f0.fallback === true && f0.kind === 'clear' && f0.period === hourExp, { got: f0.period, exp: hourExp });
    chk('图片模式不叠玻璃层天气零件', (await ev('XZ.splash.parts()')) === 0 && (await ev('XZ.splash.flakes()')) === 0);
    await ev('XZ.splash.again(null,"dusk"); true');
    await sleep(450);
    await ev(SWEEP);
    const f1 = await view();
    chk('again(null, period) 能钉住垫底窗景的时段', f1.period === 'dusk' && f1.fallback === true, f1.period);
    const fdiff = await ev(DIFF('.boot-out'));
    chk('垫底窗景也在动（帧差 > .003）', fdiff > .003, fdiff);
    /* 底色解析：color-mix 算出来可能是 rgb()/rgba()，也可能是 color(srgb r g b / a)、oklab(...)——斜杠后头那个才是 alpha */
    const CHIP = `(function(){var g=document.getElementById('bootGuide'),w=document.querySelector('.boot-win'),tt=g.querySelector('.boot-guide-tt'),
      cs=getComputedStyle(g),r=g.getBoundingClientRect(),wr=w.getBoundingClientRect(),tr=tt.getBoundingClientRect(),bc=cs.backgroundColor;
      var al=1,mm=bc.match(/\\/\\s*([\\d.]+)\\s*\\)$/);
      if(mm)al=parseFloat(mm[1]);
      else if(/rgba?\\(([^)]+)\\)/.test(bc)){var pp=RegExp.$1.split(',');al=pp.length>3?parseFloat(pp[3]):1;}
      return {hidden:g.hidden,bg:bc,alpha:al,blur:/blur/.test(cs.backdropFilter||cs.webkitBackdropFilter||''),solid:document.documentElement.getAttribute('data-chrome')==='solid',
        color:cs.color,inside:r.left>=wr.left&&r.right<=wr.right&&r.top>=wr.top&&r.bottom<=wr.bottom,lines:Math.round(tr.height),w:Math.round(r.width),cw:Math.round(wr.width),
        text:tt.textContent};})()`;
    const chip = await ev(CHIP);
    chk('引导胶囊露出来、整枚落在窗内', chip.hidden === false && chip.inside === true, chip);
    chk('胶囊是玻璃的（底色半透＋模糊；实底档只要求底色实）', chip.alpha < 1 && (chip.blur || chip.solid), chip);
    chk('标题只占一行', chip.lines > 0 && chip.lines <= 30, chip.lines);
    chk('点了真开「开屏图片」面板', await ev(`(function(){var hit=0,o=XZ.openBootPic;XZ.openBootPic=function(){hit=1};
      try{document.getElementById('bootGuide').click();}finally{XZ.openBootPic=o;}return hit===1;})()`) === true);

    console.log('[D] 320 窄屏 ＋ 站点夜间主题');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
    await ev('XZ.splash.again(null,"night"); true');
    await sleep(450);
    await ev(SWEEP);
    const s0 = await view(), chipS = await ev(CHIP);
    chk('320×568：窗景照画（晴天四朵云：两近两远、窗外够大）', s0.on === true && s0.clouds === 4 && s0.w > 240 && s0.h > 300, { w: s0.w, h: s0.h, clouds: s0.clouds });
    chk('320×568：胶囊不溢出窗、标题仍是一行', chipS.inside === true && chipS.lines <= 30 && chipS.w <= chipS.cw, chipS);
    const dayColor = chipS.color;
    await ev('document.documentElement.setAttribute("data-theme","night"); true');
    const nightColor = await ev(`getComputedStyle(document.getElementById('bootGuide')).color`);
    await ev('document.documentElement.removeAttribute("data-theme"); true');
    chk('站点夜间主题下胶囊字色换成浅字（昼档是墨字）', dayColor === 'rgb(47, 53, 60)' && nightColor === 'rgb(233, 237, 242)', { day: dayColor, night: nightColor });

    console.log('[E] 收尾');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    chk('整场不写主页面天气设置', (await ev('JSON.stringify(XZ.data.settings.weather)')) === wx0);
    await ev('XZ.bootModeSet(' + JSON.stringify(mode0 === 'scene' || mode0 === 'image' ? mode0 : 'mix') + '); true');
    chk('全程无 console 异常', consoleErrors.length === 0, consoleErrors.slice(0, 4));
    console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' passed, ' + fail + ' failed');
  } catch (e) {
    fail++;
    console.log('  ✗ 量具自身出错：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();

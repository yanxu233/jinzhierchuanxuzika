/* _smoke_lib_docx_import.cjs — DOCX 不再当 TXT 二进制读，正文按段与内容归类。
   跑法：node tools/_smoke_lib_docx_import.cjs（自起 8814）。 */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8814, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-docx-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome');
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errors = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('没有页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.text || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const n = ++id; waits.set(n, res); ws.send(JSON.stringify({ id: n, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(String(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();XZ.go('cards');return true;})()`);
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('#libBody')`).catch(() => false)) break; await sleep(100); }
    await sleep(200);
    await ev(`document.querySelector('[data-act="more"]').click()`);
    for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('[data-a="import"]')`).catch(() => false)) break; await sleep(80); }
    await ev(`document.querySelector('[data-a="import"]').click()`);
    for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('#imFile')`).catch(() => false)) break; await sleep(80); }

    const fflate = require(path.join(ROOT, 'js/vendor/fflate.js'));
    const enc = new TextEncoder();
    const p = text => '<w:p><w:r><w:t xml:space="preserve">' + text + '</w:t></w:r></w:p>';
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      p('【Word 拍一拍】') +
      '<w:p><w:r><w:t>( ˘ ω ˘ )</w:t></w:r><w:r><w:t>✧</w:t></w:r></w:p>' +
      p('🌙') + p('今天天气很好') +
      '<w:p><w:r><w:t>甲</w:t><w:tab/><w:t>乙</w:t><w:br/><w:t>丙</w:t></w:r></w:p>' +
      '<w:p><w:del><w:r><w:delText>这段被删了</w:delText></w:r></w:del><w:r><w:t>留下的</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>自闭合</w:t></w:r><w:del><w:r><w:delText>嵌套删除</w:delText></w:r></w:del><w:r><w:t>还在</w:t></w:r><w:tab/><w:r><w:t>尾部</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>Tom &amp; Jerry &lt;3</w:t></w:r></w:p>' +
      '<w:p/><w:r><w:instrText> HYPERLINK 隐藏域 </w:instrText></w:r>' +
      '</w:body></w:document>';
    const bytes = fflate.zipSync({
      '[Content_Types].xml': enc.encode('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
      'word/document.xml': enc.encode(xml),
      'word/media/huge.bin': new Uint8Array(1024 * 1024)
    });
    const b64 = Buffer.from(bytes).toString('base64');
    const badZip = Buffer.from('PK\x03\x04not-a-real-zip').toString('base64');
    ok('文件选择器接受 .docx', /\.docx/.test(await ev(`document.querySelector('#imFile').accept`)));
    await ev(`(function(){
      var raw=atob(${JSON.stringify(b64)}), a=new Uint8Array(raw.length);
      for(var i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i);
      var dt=new DataTransfer();dt.items.add(new File([a],'Word拍一拍.DOCX',{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
      var f=document.querySelector('#imFile');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));return true;
    })()`);
    for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('#imAct [data-sc]')`).catch(() => false)) break; await sleep(100); }
    const sum = await ev(`document.querySelector('#imSum').textContent`);
    ok('文件入口认出 Word 正文', /Word 字卡/.test(sum), sum);
    ok('读数报出三类而不是全进主字卡', /颜文字 1/.test(sum) && /emoji 1/.test(sum) && /主字卡 6/.test(sum), sum);
    const parsed = await ev(`(async function(){
      var raw=atob(${JSON.stringify(b64)}),a=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i);
      var r=await XZ.io.readDocx(a.buffer,'x.docx');
      return r.groups.public.map(function(g){return {name:g.name,cat:g.category,cards:g.cards};});
    })()`);
    const flat = [].concat.apply([], parsed.map(g => g.cards));
    ok('自然段拆成卡且组名保留', parsed.some(g => g.name === 'Word 拍一拍') && flat.length === 8, JSON.stringify(parsed));
    ok('跨 run 的颜文字拼回一张', flat.includes('( ˘ ω ˘ )✧'));
    ok('制表符与段内换行按行拆开', flat.includes('甲 乙') && flat.includes('丙'));
    ok('删除文字与域代码没有混入', flat.includes('留下的') && flat.includes('自闭合还在 尾部') && flat.some(x => x.includes('Tom & Jerry <3')) && !flat.some(x => /被删|嵌套删除|HYPERLINK/.test(x)), JSON.stringify(flat));
    ok('同一组按内容拆成三类', parsed.filter(g => g.name === 'Word 拍一拍').length === 3, JSON.stringify(parsed));
    await ev(`document.querySelector('#imAct [data-sc="all"]').click()`);
    for (let i = 0; i < 80; i++) { if (await ev(`!document.querySelector('.ov .sheet')`).catch(() => false)) break; await sleep(100); }
    const landed = await ev(`XZ.groups().filter(function(g){return g.name==='Word 拍一拍';}).map(function(g){return {cat:g.category,cards:g.cards};})`);
    ok('完整文件 UI 导入后落库三类齐', landed.length === 3 && landed.some(g => g.cat === '颜文字' && g.cards.length === 1) && landed.some(g => g.cat === 'emoji') && landed.some(g => g.cat === '主字卡'), JSON.stringify(landed));
    ok('颜文字没有落进主字卡', !landed.some(g => g.cat === '主字卡' && g.cards.some(x => x.includes('ω'))));

    const openImport = async () => {
      await ev(`XZ.go('cards')`); await sleep(100);
      await ev(`document.querySelector('[data-act="more"]').click()`);
      for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('[data-a="import"]')`).catch(() => false)) break; await sleep(80); }
      await ev(`document.querySelector('[data-a="import"]').click()`);
      for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('#imFile')`).catch(() => false)) break; await sleep(80); }
    };
    const chooseBad = async b64 => {
      await ev(`(function(){var raw=atob(${JSON.stringify(b64)}),a=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)a[i]=raw.charCodeAt(i);var dt=new DataTransfer();dt.items.add(new File([a],'坏.docx'));var f=document.querySelector('#imFile');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
      await sleep(500);
      return ev(`document.querySelector('#imSum').textContent`);
    };
    await openImport();
    const bad = await chooseBad(badZip);
    ok('坏 ZIP 说明打不开，不静默导入', /没能解开|没有找到正文/.test(bad) && !await ev(`!!document.querySelector('#imAct [data-sc]')`), bad);
    await ev(`XZ.closeSheet()`);
    const detect = await ev(`XZ.io.read('PK\\u0003\\u0004乱码').kind`);
    ok('粘贴二进制不会当 TXT 吞掉', detect === 'docx', detect);
    const oldTxt = await ev(`(function(){var r=XZ.io.read('【旧TXT】\\n^^^..^^');return r.groups.public[0].category;})()`);
    ok('旧 TXT 颜文字分类不受影响', oldTxt === '颜文字', oldTxt);
    const cardio = fs.readFileSync(path.join(ROOT, 'js/cardio.js'), 'utf8');
    const view = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
    ok('文件入口按二进制读取 DOCX', /readAsArrayBuffer/.test(view));
    ok('解压只取 document.xml', /f\.name !== 'word\/document\.xml'/.test(cardio) && /return false/.test(cardio));
    ok('vendor 进入离线壳与构建产物清单', JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/shell-manifest.json'), 'utf8')).scripts.includes('js/vendor/fflate.js') && /copyTree\(path\.join\(ROOT, 'js', 'vendor'\)/.test(fs.readFileSync(path.join(ROOT, 'tools/build-dist.cjs'), 'utf8')));
    ok('零异常', errors.length === 0, errors.join(' | '));
  } catch (e) { fail++; console.log('  FAIL  量具自身异常：' + (e.message || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();

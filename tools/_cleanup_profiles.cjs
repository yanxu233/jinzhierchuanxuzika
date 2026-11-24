/* 序字卡 · 测试 profile 兜底清理
   量具退出时各自会清自己的目录（tools/_smoke_*.cjs 里的退出钩子），
   但量具被强杀、机器重启、旧版量具漏清时仍会攒下垃圾。这个脚本随时可跑：

     node tools/_cleanup_profiles.cjs          # 清掉超过 1 小时的 xz-* 目录
     node tools/_cleanup_profiles.cjs 6        # 门槛改成 6 小时
     node tools/_cleanup_profiles.cjs 1 dry    # 只看会删什么，不真删

   只认 %TEMP% 下 xz- 开头的目录，别的东西一律不碰。 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const hours = Number(process.argv[2] || 1);
const dry = process.argv.indexOf('dry') >= 0;
if (!isFinite(hours) || hours < 0) { console.error('小时数不合法'); process.exit(1); }

const cutoff = Date.now() - hours * 3600 * 1000;
const tmp = os.tmpdir();
let removed = 0, kept = 0, failed = 0;
const names = fs.readdirSync(tmp);

for (const name of names) {
  if (!/^xz-/.test(name)) continue;
  const p = path.join(tmp, name);
  let st;
  try { st = fs.statSync(p); } catch (e) { continue; }
  if (!st.isDirectory()) continue;
  if (st.mtimeMs > cutoff) { kept++; continue; }
  if (dry) { console.log('WOULD REMOVE  ' + p); removed++; continue; }
  try { fs.rmSync(p, { recursive: true, force: true }); removed++; }
  catch (e) { failed++; console.error('FAILED  ' + p + '  ' + e.message); }
}

console.log('removed=' + removed + ' kept=' + kept + ' failed=' + failed + (dry ? ' (dry-run)' : ''));

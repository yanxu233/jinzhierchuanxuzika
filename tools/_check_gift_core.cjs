/* 商场/礼物库静态体检：id 唯一 / 分类件数 / 默认类 / 搜索命中 / 宠物母婴禁令。
   零依赖，直接文本解析 core.js。
   ⚠ 末尾带反向对照：把新柜台商品抹掉、宠物塞回类表，同一套断言必须齐红——
     全绿但反向对照不红＝量具空转（项目铁律）。 */
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');
const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'gift-panel.js'), 'utf8');
const SCENE = ['g_scene_umbrella2', 'g_scene_pocketsugar', 'g_scene_sundried', 'g_scene_snooze',
  'g_scene_ticketinbook', 'g_scene_lastwalk', 'g_scene_whofirstsleep', 'g_scene_halfcookie',
  'g_scene_watermelonheart', 'g_scene_doodle'];
const OLD = ['睡眠', '照顾', '书房', '花草', '运动'];
const NEW = ['穿戴', '香气', '洗护', '数码', '手作'];
const BAN = ['宠物', '母婴', '婴儿', '宝宝', '尿布', '奶瓶', '奶嘴', '孕妇', '辅食', '童车'];

function audit(text) {
  const rows = [...text.matchAll(/\{\s*id:\s*'(g_[a-zA-Z0-9_]+)'\s*,\s*name:\s*'([^']*)'[^}]*?cat:\s*'([^']*)'/g)]
    .map(m => ({ id: m[1], name: m[2], cat: m[3] }));
  const ids = rows.map(r => r.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  const names = rows.map(r => r.name);
  const dupNames = names.filter((x, i) => names.indexOf(x) !== i);
  const by = {}; rows.forEach(r => { by[r.cat] = (by[r.cat] || 0) + 1; });
  const recent = (text.match(/giftRecentCats:\s*\[([^\]]*)\]/) || [])[1] || '';
  const recentList = [...recent.matchAll(/'([^']+)'/g)].map(m => m[1]);
  const cats = (text.match(/XZ\.GIFT_CATS = \[([^\]]*)\]/) || [])[1] || '';
  const catList = [...cats.matchAll(/'([^']+)'/g)].map(m => m[1]);
  const icons = (text.match(/XZ\.GIFT_CAT_ICON = \{([\s\S]*?)\};/) || [])[1] || '';
  const checks = [];
  const ok = (n, c, extra) => checks.push({ n, c: !!c, extra });
  ok('商品总数 ≥ 576', rows.length >= 576, '共 ' + rows.length + ' 件');
  ok('12-04 微场景 10 件齐', SCENE.every(id => ids.includes(id)),
    SCENE.filter(id => !ids.includes(id)).join(',') || '10/10');
  ok('id 无重复', dup.length === 0, dup.length ? dup.join(',') : 'unique=' + new Set(ids).size);
  ok('名字无重复（2026-11-24 七组同名去重）', dupNames.length === 0,
    dupNames.length ? '重名：' + [...new Set(dupNames)].join('、') : 'unique=' + new Set(names).size);
  ok('默认第一类＝日常', catList[0] === '日常', '首类=' + catList[0]);
  ok('原七类相对顺序不变', /日常.*出门.*陪伴.*吃饭.*喝的.*茶点.*水果/.test(cats), cats.trim());
  ok('17 类齐（生活五类 + 柜台五类 + 原七类）', catList.length === 17 &&
    OLD.concat(NEW).every(c => catList.includes(c)), catList.join('/'));
  ok('每类都有图标（别让 chip 空着）', catList.every(c => icons.indexOf(c + ':') >= 0));
  ok('日常类 ≥ 58 件（生活日常是主角）', by['日常'] >= 58, '日常=' + by['日常']);
  ok('每一类都有货', catList.every(c => by[c] > 0), JSON.stringify(by));
  ok('早期五类各 ≥ 16 件', OLD.every(c => by[c] >= 16), OLD.map(c => c + '=' + by[c]).join(' '));
  ok('新五柜台各 ≥ 18 件', NEW.every(c => by[c] >= 18), NEW.map(c => c + '=' + by[c]).join(' '));
  ok('17 类每类 ≥ 22 件（2026-11-24 齐补一轮）', catList.every(c => by[c] >= 22),
    catList.map(c => c + '=' + by[c]).join(' '));
  ok('出厂常用位九枚含五个新柜台（默认可见）', recentList.length === 9 &&
    NEW.every(c => recentList.includes(c)) && recentList[0] === '日常', recentList.join('/'));
  ok('GIFT_RECENT_MAX＝9（点新类不会把常用位截回四枚）',
    /XZ\.GIFT_RECENT_MAX\s*=\s*9\s*;/.test(text));
  ok('不收宠物与母婴（用户明令）',
    !catList.some(c => BAN.some(b => c.indexOf(b) >= 0)) &&
    !rows.some(r => BAN.some(b => r.name.indexOf(b) >= 0)),
    catList.filter(c => BAN.some(b => c.indexOf(b) >= 0)).join('/') || 'clean');
  function hit(q) { return rows.filter(r => (r.name + r.cat).toLowerCase().indexOf(q) >= 0); }
  ok('搜「枕」有结果', hit('枕').length > 0);
  ok('搜「杯」有结果', hit('杯').length > 0);
  ok('搜「围巾」有结果', hit('围巾').length > 0);
  const TPL = ['wash', 'song', 'late'];
  ok('我的商品三枚梗模板齐（只预填名字/emoji/价格）',
    panelSrc.indexOf('class="gm-tpls"') >= 0 &&
    TPL.every(t => panelSrc.indexOf('data-gm-tpl="' + t + '"') >= 0),
    TPL.filter(t => panelSrc.indexOf('data-gm-tpl="' + t + '"') < 0).join(',') || '3/3');
  return checks;
}

function report(title, checks) {
  console.log('\n' + title);
  checks.forEach(c => console.log((c.c ? 'PASS ' : 'FAIL ') + c.n + (c.extra ? ' — ' + c.extra : '')));
  return checks.filter(c => !c.c).map(c => c.n);
}

console.log('商场商品库静态体检');
const realBad = report('[真档] 应全绿', audit(src));
/* 反向对照：抹掉五个新柜台的商品、把宠物塞回类表、塞回一件重名、常用位退回四枚；
   同一套断言必须红——全绿但反向对照不红＝量具空转（项目铁律）。 */
let fake = src.replace(/^\s*\{ id: 'g_(wear|scent|care|digi|craft)_[^\n]*\n/gm, '');
fake = fake.replace("'手作', '陪伴'", "'手作', '宠物', '陪伴'");
fake = fake.replace("name: '手套'", "name: '一把伞'");   /* 造一组重名（库里有另一件「一把伞」） */
fake = fake.replace("XZ.GIFT_RECENT_MAX = 9;", "XZ.GIFT_RECENT_MAX = 4;");
fake = fake.replace("'日常', '穿戴', '香气', '洗护', '数码', '手作', '睡眠', '照顾', '书房'",
  "'日常', '睡眠', '照顾', '书房'");
const fakeBad = report('[反向对照] 抹柜台＋塞宠物＋造重名＋常用位退回四枚，应红', audit(fake));
const MUST_RED = ['每一类都有货', '新五柜台各 ≥ 18 件', '17 类每类 ≥ 22 件（2026-11-24 齐补一轮）',
  '不收宠物与母婴（用户明令）', '名字无重复（2026-11-24 七组同名去重）',
  '出厂常用位九枚含五个新柜台（默认可见）', 'GIFT_RECENT_MAX＝9（点新类不会把常用位截回四枚）'];
const missing = MUST_RED.filter(n => fakeBad.indexOf(n) < 0);
console.log('\n=== 结果 ===');
console.log('真档 FAIL ' + realBad.length + ' / 反向对照应红未红 ' + missing.length);
if (missing.length) console.log('空转的断言：' + missing.join('、'));
process.exit(realBad.length || missing.length ? 1 : 0);

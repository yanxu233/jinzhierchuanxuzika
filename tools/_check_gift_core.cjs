/* 礼物库静态体检：id 唯一 / 分类件数 / 默认类 / 搜索命中。零依赖，直接文本解析 core.js。 */
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'js', 'core.js'), 'utf8');
const rows = [...src.matchAll(/\{\s*id:\s*'(g_[a-zA-Z0-9]+)'\s*,\s*name:\s*'([^']*)'[^}]*?cat:\s*'([^']*)'/g)]
  .map(m => ({ id: m[1], name: m[2], cat: m[3] }));
const ids = rows.map(r => r.id);
const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
const by = {}; rows.forEach(r => { by[r.cat] = (by[r.cat] || 0) + 1; });
const cats = (src.match(/XZ\.GIFT_CATS = \[([^\]]*)\]/) || [])[1] || '';
const catList = [...cats.matchAll(/'([^']+)'/g)].map(m => m[1]);
const icons = (src.match(/XZ\.GIFT_CAT_ICON = \{([\s\S]*?)\};/) || [])[1] || '';
const NEW = ['睡眠', '照顾', '书房', '花草', '运动'];
let pass = 0, fail = 0;
function ok(n, c, extra) { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (extra ? ' — ' + extra : '')); }
ok('礼物总数 ≥ 313', rows.length >= 313, '共 ' + rows.length + ' 件');
ok('id 无重复', dup.length === 0, dup.length ? dup.join(',') : 'unique=' + new Set(ids).size);
ok('默认第一类＝日常', catList[0] === '日常', '首类=' + catList[0]);
ok('原七类相对顺序不变', /日常.*出门.*陪伴.*吃饭.*喝的.*茶点.*水果/.test(cats), cats.trim());
ok('12 类齐（生活五类 + 原七类）', catList.length === 12 && NEW.every(c => catList.includes(c)), catList.join('/'));
ok('每类都有图标（别让 chip 空着）', catList.every(c => icons.indexOf(c + ':') >= 0));
ok('日常类 ≥ 58 件（生活日常是主角）', by['日常'] >= 58, '日常=' + by['日常']);
ok('每一类都有货', catList.every(c => by[c] > 0), JSON.stringify(by));
ok('新五类各 ≥ 16 件', NEW.every(c => by[c] >= 16), NEW.map(c => c + '=' + by[c]).join(' '));
// 搜索：生活词命中
function hit(q) { return rows.filter(r => (r.name + r.cat).toLowerCase().indexOf(q) >= 0); }
ok('搜「枕」有结果', hit('枕').length > 0, hit('枕').map(r => r.name).join('/'));
ok('搜「杯」有结果', hit('杯').length > 0, hit('杯').map(r => r.name).join('/'));
ok('搜「围巾」有结果', hit('围巾').length > 0);
console.log('\nPASS ' + pass + ' / FAIL ' + fail);
process.exit(fail ? 1 : 0);

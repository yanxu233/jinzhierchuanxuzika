# -*- coding: utf-8 -*-
"""序字卡 · 冬季氛围层素材处理

把公版原图（assets/winter/_src/）洗成能落在玻璃卡后面的淡纹理，
输出到 assets/winter/。

四个位置各配一张：
  peaks-*.webp    远山天际线  → .atmo-window（顶 42%）
  field-*.webp    雪地反光    → .atmo-snowfield（底 52%）
  frost-*.webp    霜花/冰凌   → .atmo-frost（右下角饰）
  glass-*.webp    窗外雪气    → .atmo-cold（顶 30%）

洗法（沿用 tools/prepare_art_new.py 的口径）：
  1. 去饱和（纸本设色的画，颜色会跟「雪白纸 + 冷墨」打架）
  2. 提亮 + 压对比（当纹理工，不当插画）
  3. 裁成需要的构图（远山取上段雪岭，雪地取下段雪原）
  4. 转 WebP，控制体积

⚠ 冬天那一层的铁律：这些图只当「窗外有山」「地上有雪」的暗示，
  压到 5~20% 不透明度。做浓了就成「贴了张风景照」。
"""
import os
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'winter', '_src')
DST = os.path.join(ROOT, 'assets', 'winter')

# (输出名, 原图, 裁切比例(上,左,下,右), 宽, 饱和, 亮度, 对比)
#   裁切比例是相对原图保留的框：0~1
# 只产出主站真正在用的四件（css/winter.css 里引用）。
# 想换素材就在这里换，跑完记得把 css/winter.css 的引用一并改掉。
# (输出名, 原图, 裁切比例(上,左,下,右), 宽, 饱和, 亮度, 对比)
JOBS = [
    # 远山天际线：萨金特《Snow》（Met，PD）——整幅灰墨淡彩山脊，纸上零暖色杂质
    ('peaks-sargent.webp', 'met-snow-sargent-watercolor-1911.jpg', (0.02, 0.00, 0.62, 1.00), 1200, 0.18, 1.10, 0.90),
    # 雪地反光：塔尔博特《冬树与水中倒影》（Met，PD）——下半幅本就是水面倒影
    ('field-talbot.webp', 'met-winter-trees-pond-talbot-1841.jpg', (0.46, 0.00, 1.00, 1.00), 1400, 0.20, 1.06, 0.88),
    # 霜花：夏加山《霜竹》（CMA，CC0）——真冰晶点簇，裁出结霜那块当角饰
    ('frost-chinzan.webp', 'cma-frosted-branches-dwarf-bamboo-chinzan-1847.jpg', (0.05, 0.05, 0.75, 0.95), 900, 0.14, 1.14, 0.92),
    # 窗外雪气：广重《浅草田之雪夜》（CMA，CC0）——落雪＋覆雪坡＋暗天，气氛最柔
    ('glass-hiroshige.webp', 'cma-evening-snow-asuka-hill-hiroshige-1837.jpg', (0.00, 0.00, 0.72, 1.00), 1200, 0.22, 1.06, 0.82),
]

# 备选（想换时把上面那行注释掉、把这个打开）：
# ('peaks-bisson.webp', 'met-snow-ascent-mont-blanc-bisson-1861.jpg', (0.00, 0.00, 0.62, 1.00), 1200, 0.18, 1.10, 0.90),
# ('field-hiroshige.webp', 'hiroshige-kanbara.jpg', (0.42, 0.00, 1.00, 1.00), 1400, 0.20, 1.08, 0.86),
# ('glass-sargent.webp', 'met-snow-sargent-watercolor-1911.jpg', (0.00, 0.00, 0.70, 1.00), 1200, 0.24, 1.05, 0.80),


def crop_ratio(im, box):
    """按比例裁切：box = (上, 左, 下, 右)"""
    w, h = im.size
    return im.crop((int(box[1] * w), int(box[0] * h),
                    int(box[3] * w), int(box[2] * h)))


def main():
    os.makedirs(DST, exist_ok=True)
    for name, src, box, maxw, sat, bri, con in JOBS:
        p = os.path.join(SRC, src)
        if not os.path.exists(p):
            print('  ! 缺原图，跳过：', src)
            continue
        im = Image.open(p).convert('RGB')
        im = crop_ratio(im, box)
        im = ImageEnhance.Color(im).enhance(sat)
        im = ImageEnhance.Brightness(im).enhance(bri)
        im = ImageEnhance.Contrast(im).enhance(con)
        if im.width > maxw:
            im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
        out = os.path.join(DST, name)
        im.save(out, 'WEBP', quality=82, method=6)
        print('  %-24s <- %-46s %s  %.1f KB' % (
            name, src, str(im.size), os.path.getsize(out) / 1024))


if __name__ == '__main__':
    main()

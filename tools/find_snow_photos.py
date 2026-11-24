# -*- coding: utf-8 -*-
"""找公版（PD/CC0）的冬季**照片**素材。

古画当纹理的死穴：题字、落款、边框一放大就是垃圾墨迹。
照片没有这个问题——所以只用照片。
来源：Met Open Access（PD）＋ Cleveland Open Access（CC0）。
"""
import json
import urllib.request
import urllib.parse
import ssl
import socket
import time

socket.setdefaulttimeout(40)
CTX = ssl.create_default_context()
OUT = []


def get(u, tries=3, binary=False):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'xuzika-design-research/1.0'})
            raw = urllib.request.urlopen(req, timeout=40, context=CTX).read()
            return raw if binary else json.loads(raw.decode('utf-8'))
        except Exception as e:
            last = e
            time.sleep(1.2 * (i + 1))
    raise last


def met_obj(i):
    return get('https://collectionapi.metmuseum.org/public/collection/v1/objects/%d' % i)


def met_search(q):
    u = ('https://collectionapi.metmuseum.org/public/collection/v1.1/search'
         '?hasImages=true&q=' + urllib.parse.quote(q))
    return get(u)


def cma(q):
    u = ('https://openaccess-api.clevelandart.org/api/artworks/'
         '?q=' + urllib.parse.quote(q) + '&limit=50&has_image=1&cc0=1')
    return get(u)


def ok_met(o):
    if not o.get('isPublicDomain'):
        return False
    name = str(o.get('objectName') or '').lower()
    if any(k in name for k in ['print', 'painting', 'album', 'folio', 'illustrat',
                               'drawing', 'engrav', 'etching', 'lithograph', 'book']):
        return False
    if 'photograph' not in name:
        return False
    return bool(o.get('primaryImageSmall'))


QUERIES = [
    'snow street winter', 'snow scene', 'winter landscape', 'snow covered',
    'blizzard', 'snow village', 'winter morning', 'snow trees',
    'ice winter', 'frost', 'snowy road', 'winter city',
]

print('===== Met Open Access（PD 照片）=====')
seen = set()
for q in QUERIES:
    try:
        d = met_search(q)
    except Exception as e:
        print('  搜索失败:', q, str(e)[:60])
        continue
    for i in (d.get('objectIDs') or [])[:14]:
        if i in seen:
            continue
        seen.add(i)
        try:
            o = met_obj(i)
        except Exception:
            continue
        if ok_met(o):
            OUT.append(('MET', o['objectID'], str(o.get('title'))[:60],
                        str(o.get('artistDisplayName'))[:30], o.get('objectDate'),
                        o.get('primaryImageSmall'),
                        'https://www.metmuseum.org/art/collection/search/%d' % o['objectID']))
            print('MET %s | %s | %s | %s' % (o['objectID'], str(o.get('title'))[:52],
                                             str(o.get('artistDisplayName'))[:24], o.get('objectDate')))

print()
print('===== Cleveland Open Access（CC0 照片）=====')
cq = ['snow', 'winter', 'snow scene', 'ice', 'frost', 'blizzard']
for q in cq:
    try:
        d = cma(q)
    except Exception as e:
        print('  搜索失败:', q, str(e)[:60])
        continue
    for a in (d.get('data') or []):
        if not a.get('share_license_status') == 'CC0':
            continue
        img = (a.get('images') or {}).get('web', {}).get('url')
        if not img:
            continue
        t = str(a.get('title') or '')
        typ = str(a.get('type') or '')
        if typ and 'photograph' not in typ.lower():
            continue
        aid = a.get('id')
        if aid in seen:
            continue
        seen.add(aid)
        # creators 可能是字符串，也可能是 {description:...} 列表
        cr = a.get('creators')
        if isinstance(cr, list):
            cr = next((c.get('description', '') for c in cr if isinstance(c, dict)), '')
        elif not isinstance(cr, str):
            cr = ''
        OUT.append(('CMA', aid, t[:60], cr[:30],
                    str(a.get('creation_date') or ''),
                    img, 'https://www.clevelandart.org/art/%s' % aid))
        print('CMA %s | %s | %s' % (aid, t[:52], str(a.get('creation_date') or '')))

print()
print('合计候选：%d 件' % len(OUT))
with open('_shots/_snow_candidates.json', 'w', encoding='utf-8') as f:
    json.dump(OUT, f, ensure_ascii=False, indent=1)
print('清单已写 _shots/_snow_candidates.json')

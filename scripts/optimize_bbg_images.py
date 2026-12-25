# -*- coding: utf-8 -*-
"""优化配图：去掉装饰横幅、缩放、压缩、去重，并同步改写 JSON 引用。"""
import os, json, hashlib, shutil
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_ROOT = os.path.join(ROOT, 'public')
DATA = os.path.join(ROOT, 'data', 'bbg')

with open(os.path.join(DATA, 'lessons.json'), encoding='utf-8') as f:
    lessons = json.load(f)
with open(os.path.join(DATA, 'questions.json'), encoding='utf-8') as f:
    questions = json.load(f)

def all_paths():
    s = set()
    for l in lessons:
        for sec in l.get('sections', []):
            for b in sec.get('blocks', []):
                if b.get('t') == 'img' and b.get('src'):
                    s.add(b['src'])
    for q in questions:
        for u in q.get('images') or []:
            s.add(u)
        for m in q.get('material') or []:
            if m.get('type') == 'img' and m.get('src'):
                s.add(m['src'])
    return s

paths = sorted(all_paths())
print('refs', len(paths))

banner = set()
hash_map = {}
canon = {}  # path -> canonical path

for rel in paths:
    p = os.path.join(IMG_ROOT, rel.lstrip('/'))
    if not os.path.exists(p):
        print('MISSING', rel)
        continue
    try:
        im = Image.open(p)
        w, h = im.size
        if w >= 2500 and w / max(1, h) > 2.4:
            banner.add(rel)
            continue
        # 缩放
        if w > 1280:
            im = im.resize((1280, max(1, int(1280 * h / w))), Image.LANCZOS)
        elif h > 1800:
            im = im.resize((max(1, int(1800 * w / h)), 1800), Image.LANCZOS)
        if im.mode not in ('P', 'L'):
            im = im.convert('P', palette=Image.ADAPTIVE, colors=256)
        tmp = p + '.opt.png'
        im.save(tmp, 'PNG', optimize=True)
        os.replace(tmp, p)
        md5 = hashlib.md5(open(p, 'rb').read()).hexdigest()
        if md5 in hash_map:
            canon[rel] = hash_map[md5]
        else:
            hash_map[md5] = rel
            canon[rel] = rel
    except Exception as e:
        print('ERR', rel, e)

print('banner dropped', len(banner))

def fix(rel):
    if rel in banner:
        return None
    return canon.get(rel, rel)

for l in lessons:
    for sec in l.get('sections', []):
        blocks = []
        for b in sec.get('blocks', []):
            if b.get('t') == 'img':
                nr = fix(b.get('src'))
                if not nr:
                    continue
                b['src'] = nr
            blocks.append(b)
        sec['blocks'] = blocks

for q in questions:
    if q.get('images'):
        q['images'] = [x for x in (fix(u) for u in q['images']) if x]
    mat = []
    for m in q.get('material') or []:
        if m.get('type') == 'img':
            nr = fix(m.get('src'))
            if not nr:
                continue
            m['src'] = nr
        mat.append(m)
    q['material'] = mat

# 删除未被引用的文件（含重复文件）
used = set()
for l in lessons:
    for sec in l.get('sections', []):
        for b in sec.get('blocks', []):
            if b.get('t') == 'img':
                used.add(b['src'])
for q in questions:
    for u in q.get('images') or []:
        used.add(u)
    for m in q.get('material') or []:
        if m.get('type') == 'img':
            used.add(m['src'])

removed = 0
for dp, dn, fs in os.walk(os.path.join(IMG_ROOT, 'img', 'bbg')):
    for f in fs:
        full = os.path.join(dp, f)
        rel = '/' + os.path.relpath(full, IMG_ROOT).replace('\\', '/')
        if rel not in used:
            os.remove(full)
            removed += 1
print('used', len(used), 'removed', removed)

with open(os.path.join(DATA, 'lessons.json'), 'w', encoding='utf-8') as f:
    json.dump(lessons, f, ensure_ascii=False, indent=1)
with open(os.path.join(DATA, 'questions.json'), 'w', encoding='utf-8') as f:
    json.dump(questions, f, ensure_ascii=False, indent=1)

total = 0
for dp, dn, fs in os.walk(os.path.join(IMG_ROOT, 'img', 'bbg')):
    for f in fs:
        total += os.path.getsize(os.path.join(dp, f))
print('final MB', round(total / 1048576, 1))

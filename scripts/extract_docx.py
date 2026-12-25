#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
extract_docx.py — 把浙江选考地理真题 .docx 抽成「块序列 + 图片」，供后续结构化解析。

只依赖标准库（zipfile + ElementTree），不依赖 python-docx。
输出：
  data/raw/<key>.json          块序列（段落行 / 表格行 / 图片占位）
  public/img/exams/<key>/...   试卷配图
"""
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
V = '{urn:schemas-microsoft-com:vml}'

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = r'D:\高中地理\浙江省高考试卷'
RAW = os.path.join(ROOT, 'data', 'raw')
IMGDIR = os.path.join(ROOT, 'public', 'img', 'exams')

# key -> (试卷文件名, 说明)
PAPERS = [
    ('zj2022-06', '2022年浙江省6月普通高校招生选考科目考试 地理.docx', '2022年6月浙江选考'),
    ('zj2023-01', '2023年1月浙江省普通高校招生选考科目考试地理试题（解析版）.docx', '2023年1月浙江选考'),
    ('zj2023-06', '2023年6月浙江高考地理真题（解析版）.docx', '2023年6月浙江选考'),
    ('zj2024-01', '2024年1月浙江省高考地理真题（解析版）.docx', '2024年1月浙江选考'),
    ('zj2024-06', '2024年6月浙江选考地理试卷.docx', '2024年6月浙江选考'),
    ('zj2025-01', '2025年1月浙江地理选考试卷.docx', '2025年1月浙江选考'),
    ('zj2025-06', '精品解析：2025年浙江6月高考地理真题（原卷版）.docx', '2025年6月浙江选考'),
    ('zj2026-01', '2026年1月浙江地理选考试卷精校版.docx', '2026年1月浙江选考'),
    ('zj2026-06', '2026年浙江6月选考科目考试.docx', '2026年6月浙江选考'),
]


def para_content(p, rels):
    """返回 (文本行列表, 图片rid列表)"""
    lines = ['']
    rids = []
    for node in p.iter():
        tag = node.tag
        if tag == W + 't':
            lines[-1] += node.text or ''
        elif tag == W + 'tab':
            lines[-1] += '\t'
        elif tag == W + 'br':
            lines.append('')
        elif tag == A + 'blip':
            rid = node.get(R + 'embed')
            if rid:
                rids.append(rid)
        elif tag == V + 'imagedata':
            rid = node.get(R + 'id')
            if rid:
                rids.append(rid)
    return lines, rids


def extract(key, filename, title, start_kw=None, end_kw=None):
    path = os.path.join(SRC, filename)
    z = zipfile.ZipFile(path)
    rels = {}
    try:
        rx = ET.fromstring(z.read('word/_rels/document.xml.rels').decode('utf-8'))
        for r in rx:
            rels[r.get('Id')] = r.get('Target')
    except KeyError:
        pass
    root = ET.fromstring(z.read('word/document.xml').decode('utf-8'))
    body = root.find(W + 'body')

    # 可选：只取合集文档中的某一套卷（按段落序号切片）
    lo, hi = 0, 10 ** 9
    if start_kw:
        pidx, found = 0, None
        for el in body:
            if el.tag == W + 'p':
                txt = ''.join(t.text or '' for t in el.iter(W + 't')).strip()
                if found is None and start_kw in txt:
                    found = pidx
                elif found is not None and end_kw and end_kw in txt and pidx > found:
                    hi = pidx
                    break
                pidx += 1
        if found is not None:
            lo = found

    outdir = os.path.join(IMGDIR, key)
    os.makedirs(outdir, exist_ok=True)
    blocks = []
    images = {}
    img_seq = 0
    pidx = 0

    def save_image(rid):
        nonlocal img_seq
        if rid in images:
            return images[rid]
        target = rels.get(rid)
        if not target:
            return None
        name = 'word/' + target.lstrip('/')
        if name not in z.namelist():
            return None
        ext = os.path.splitext(target)[1].lower() or '.png'
        img_seq += 1
        fn = '%02d%s' % (img_seq, ext)
        with open(os.path.join(outdir, fn), 'wb') as f:
            f.write(z.read(name))
        rel = '/img/exams/%s/%s' % (key, fn)
        images[rid] = rel
        return rel

    for el in body:
        if el.tag == W + 'p':
            pidx += 1
            if pidx <= lo or pidx > hi:
                continue
            lines, rids = para_content(el, rels)
            txt = '\n'.join(lines)
            if txt.strip():
                for ln in txt.split('\n'):
                    if ln.strip():
                        blocks.append({'t': 'p', 'x': ln.strip()})
            for rid in rids:
                src = save_image(rid)
                if src:
                    blocks.append({'t': 'img', 'src': src})
        elif el.tag == W + 'tbl':
            if pidx <= lo or pidx > hi:
                continue
            rows = []
            for tr in el.findall(W + 'tr'):
                cells = []
                for tc in tr.findall(W + 'tc'):
                    cells.append(''.join(t.text or '' for t in tc.iter(W + 't')).strip())
                rows.append(cells)
            if rows:
                blocks.append({'t': 'tbl', 'rows': rows})

    data = {'key': key, 'title': title, 'file': filename, 'blocks': blocks}
    os.makedirs(RAW, exist_ok=True)
    with open(os.path.join(RAW, key + '.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    n_img = sum(1 for b in blocks if b['t'] == 'img')
    print('  %s  块 %d（图 %d，表 %d）' % (key, len(blocks), n_img, sum(1 for b in blocks if b['t'] == 'tbl')))


# 合集文档里的切片来源（文本比单卷 OCR 版干净）
SLICES = [
    ('zj2022-06', '2020年1月-2025年1月浙江地理真题.docx', '2022年6月浙江选考', '2022年6月浙江省普通高校招生选考科目考试', '2023年1月浙江省普通高校招生选考科目考试'),
]

if __name__ == '__main__':
    print('抽取真题 .docx：')
    for key, fn, title in PAPERS:
        if not os.path.exists(os.path.join(SRC, fn)):
            print('  ! 缺少文件：' + fn)
            continue
        extract(key, fn, title)
    print('切片抽取（合集文档）：')
    for key, fn, title, kw1, kw2 in SLICES:
        extract(key, fn, title, kw1, kw2)
    print('完成 → data/raw/*.json，图片 → public/img/exams/')
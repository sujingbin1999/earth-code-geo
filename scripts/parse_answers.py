#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
parse_answers.py — 从「答案/解析」文档抽取答案，写入 data/answers/<key>.json

统一结构：
{
  "key": "zj2024-06",
  "choice": {"1": "C", ...},
  "subs": {"26": {"1": {"answer": "...", "rubric": null, "pitfall": null}}}
}
"""
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = r'D:\高中地理\浙江省高考试卷'
OUT = os.path.join(ROOT, 'data', 'answers')


def read_blocks(path):
    z = zipfile.ZipFile(path)
    root = ET.fromstring(z.read('word/document.xml').decode('utf-8'))
    body = root.find(W + 'body')
    out = []
    for el in body:
        if el.tag == W + 'p':
            t = ''.join(x.text or '' for x in el.iter(W + 't')).strip()
            if t:
                out.append({'t': 'p', 'x': t})
        elif el.tag == W + 'tbl':
            rows = []
            for tr in el.findall(W + 'tr'):
                rows.append([''.join(x.text or '' for x in tc.iter(W + 't')).strip() for tc in tr.findall(W + 'tc')])
            out.append({'t': 'tbl', 'rows': rows})
    return out


def norm(s):
    s = re.sub(r'\s+', ' ', s or '').strip()
    return s


def table_choice(rows, choice):
    """把「题号/答案」两行表拆成 {题号: 字母}"""
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        if not any(re.match(r'^\d{1,2}$', c) for c in a):
            continue
        if not any(re.match(r'^[A-D]$', c) for c in b):
            continue
        for x, y in zip(a, b):
            if re.match(r'^\d{1,2}$', x) and re.match(r'^[A-D]$', y):
                choice[int(x)] = y


def parse_section(blocks):
    choice, subs = {}, {}
    cur_q, cur_s = None, None
    for b in blocks:
        if b['t'] == 'tbl':
            table_choice(b['rows'], choice)
            continue
        t = b['x']
        # 选择题答案行：1．C  2．B ...
        if not re.match(r'^\s*(2[6-9]|30)\s*[．.、]', t):
            pairs = re.findall(r'(?<![\d.])(\d{1,2})\s*[．.、]\s*([A-D])(?![A-Za-z])', t)
            if pairs and len(pairs) >= 1 and not re.search(r'[，。；]', t[:40]):
                for n, a in pairs:
                    choice[int(n)] = a
                continue
        if re.match(r'^\s*[二三]、\s*非选择题', t):
            t = re.sub(r'^.*?非选择题[^）)]*[）)]\s*', '', t)
        m = re.match(r'^\s*(2[6-9]|30)\s*[．.、]\s*(.*)$', t)
        if m:
            cur_q = int(m.group(1))
            subs.setdefault(cur_q, {})
            cur_s = None
            t = m.group(2)
        if cur_q is None:
            continue
        t = re.sub(r'^【答案】', '', t)
        parts = re.split(r'[（(]\s*(\d)\s*[）)]', t)
        if len(parts) > 1:
            for i in range(1, len(parts), 2):
                n = int(parts[i])
                v = norm(parts[i + 1])
                subs[cur_q][n] = {'answer': v, 'rubric': None, 'pitfall': None}
                cur_s = n
        elif cur_s is not None and t:
            old = subs[cur_q][cur_s]['answer']
            subs[cur_q][cur_s]['answer'] = norm(old + ' ' + t)
    return choice, subs


# ── 1. 答案合集：2020.1—2025.1 ──
COMPILED = os.path.join(SRC, '2020年1月-2025年1月浙江地理真题答案.docx')
HEAD_MAP = [
    (r'2022[.．]6', 'zj2022-06'),
    (r'2024\s*年\s*6\s*月', 'zj2024-06'),
    (r'2025\s*年\s*1\s*月', 'zj2025-01'),
]


def from_compiled():
    blocks = read_blocks(COMPILED)
    buckets = {}
    cur = None
    for b in blocks:
        if b['t'] == 'p':
            t = b['x']
            if re.search(r'年.{0,4}月', t) and len(t) < 60 and re.search(r'参考答案|考试$|试题答案', t):
                cur = None
                for pat, key in HEAD_MAP:
                    if re.search(pat, t):
                        cur = key
                        break
                if cur:
                    buckets.setdefault(cur, [])
                continue
        if cur:
            buckets[cur].append(b)
    for key, blks in buckets.items():
        choice, subs = parse_section(blks)
        save(key, choice, subs)


# ── 2. 2022.6 参考答案（OCR 版，仅取答案）──
def from_2022():
    blocks = read_blocks(os.path.join(SRC, '2022年浙江省6月普通高校招生选考科目考试 地理-参考答案.docx'))
    choice, subs = {}, {}
    cur_q, cur_s, mode = None, None, None

    def take_subs(text):
        nonlocal cur_s
        parts = re.split(r'[（(]\s*(\d)\s*[）)]', text)
        if len(parts) > 1:
            for i in range(1, len(parts), 2):
                n = int(parts[i])
                subs[cur_q][n] = {'answer': norm(parts[i + 1]), 'rubric': None, 'pitfall': None}
                cur_s = n
            return True
        return False

    for b in blocks:
        if b['t'] != 'p':
            continue
        t = b['x']
        for n, a in re.findall(r'(?<![\d.])(\d{1,2})\s*[．.]\s*([A-D])(?![A-Za-z])', t):
            if int(n) <= 25:
                choice[int(n)] = a
        if '点睛' in t[:4]:
            mode = None
            continue
        m = re.match(r'^\s*(2[6-9])\s*[．.、]\s*(.*)$', t)
        if m:
            cur_q = int(m.group(1))
            subs.setdefault(cur_q, {})
            cur_s = None
            mode = 'analysis'
            continue
        if re.search(r'答案\s*[:：]', t):
            if cur_q is None:
                continue
            mode = 'answer'
            body = t.split('答案', 1)[1].lstrip('：: ')
            m2 = re.match(r'^\s*(2[6-9])\s*[．.、]?\s*', body)
            if m2:
                body = body[m2.end():]
            if not take_subs(body) and cur_q:
                subs[cur_q].setdefault(1, {'answer': '', 'rubric': None, 'pitfall': None})
                subs[cur_q][1]['answer'] = norm(subs[cur_q][1]['answer'] + ' ' + body)
                cur_s = 1
            continue
        if mode == 'answer' and cur_q:
            if not take_subs(t) and cur_s:
                old = subs[cur_q][cur_s]['answer']
                subs[cur_q][cur_s]['answer'] = norm(old + ' ' + t)
    save('zj2022-06', choice, subs)


# ── 3. 2026.1 精校版末尾答案 ──
def from_2026_01():
    blocks = read_blocks(os.path.join(SRC, '2026年1月浙江地理选考试卷精校版.docx'))
    start = None
    for i, b in enumerate(blocks):
        if b['t'] == 'p' and re.match(r'^\s*一、选择题（共25小题', b['x']):
            start = i
            break
    if start is None:
        return
    choice, subs = parse_section(blocks[start:])
    save('zj2026-01', choice, subs)


# ── 4. 2026.6 答案（含选择题解析、评分细则与典型错误）──
def from_2026_06():
    blocks = read_blocks(os.path.join(SRC, '浙江2026年6月高考答案(1).docx'))
    choice, subs, ana = {}, {}, {}
    cur_q, cur_s, mode = None, None, None
    ana_q = None
    for b in blocks:
        if b['t'] == 'tbl':
            table_choice(b['rows'], choice)
            continue
        t = b['x']
        m0 = re.search(r'(\d{1,2})\s*[.．]\s*答案\s*[:：]\s*([A-D])', t)
        if m0:
            ana_q = int(m0.group(1))
            choice[ana_q] = m0.group(2)
            ana[ana_q] = t.split('【解析】', 1)[1].strip() if '【解析】' in t else ''
            continue
        if ana_q is not None and re.match(r'^【解析】', t):
            ana[ana_q] = norm(ana.get(ana_q, '') + ' ' + t.replace('【解析】', ''))
            continue
        if ana_q is not None and not re.match(r'^\d{1,2}\s*[.．]', t) and not re.match(r'^\s*2[6-9]\s*[（(]', t) and not re.search(r'选择题|非选择题', t):
            ana[ana_q] = norm(ana.get(ana_q, '') + ' ' + t)
            continue
        ms = re.findall(r'(2[6-9])\s*[（(]\s*(\d)\s*[）)]', t[:30])
        pick = None
        for a, b2 in ms:
            if int(b2) not in subs.get(int(a), {}):
                pick = (a, b2)
                break
        if pick is None and ms:
            pick = ms[-1]
        if pick:
            ana_q = None
            cur_q, cur_s = int(pick[0]), int(pick[1])
            subs.setdefault(cur_q, {})[cur_s] = {'answer': '', 'rubric': '', 'pitfall': ''}
            mode = None
            continue
        if cur_q is None:
            continue
        if '【参考答案】' in t:
            mode = 'answer'
            continue
        if '【评分细则】' in t:
            mode = 'rubric'
            continue
        if '【典型错误】' in t:
            mode = 'pitfall'
            continue
        if '【解析】' in t or '【答案】' in t:
            mode = None
            continue
        if mode and cur_s:
            cur = subs[cur_q][cur_s]
            cur[mode] = norm((cur[mode] + ' ' + t).strip())
    save('zj2026-06', choice, subs, ana)


def save(key, choice, subs, ana=None):
    os.makedirs(OUT, exist_ok=True)
    data = {
        'key': key,
        'choice': {str(k): v for k, v in sorted(choice.items())},
        'subs': {str(k): {str(n): v for n, v in sorted(vv.items())} for k, vv in sorted(subs.items())},
        'analysis': {str(k): v for k, v in sorted((ana or {}).items())},
    }
    json.dump(data, open(os.path.join(OUT, key + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    n_sub = sum(len(v) for v in data['subs'].values())
    print('  %s  选择答案 %d  综合小问答案 %d' % (key, len(choice), n_sub))


if __name__ == '__main__':
    print('抽取答案：')
    from_compiled()
    from_2022()
    from_2026_01()
    from_2026_06()

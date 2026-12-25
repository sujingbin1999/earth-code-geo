#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
parse_papers.py — 把 data/raw/<key>.json 的块序列解析成题目 JSON。

输出 data/papers/<key>.json：
  choice[]     : {no, stem, options[4], answer, analysis, images, group, material}
  subjective[] : {no, head, material, images, tables, subs:[{no, stem, answer, analysis}]}
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'raw')
OUT = os.path.join(ROOT, 'data', 'papers')

META = {
    'zj2022-06': ('2022年6月浙江选考', '2022-06'),
    'zj2023-01': ('2023年1月浙江选考', '2023-01'),
    'zj2023-06': ('2023年6月浙江选考', '2023-06'),
    'zj2024-01': ('2024年1月浙江选考', '2024-01'),
    'zj2024-06': ('2024年6月浙江选考', '2024-06'),
    'zj2025-01': ('2025年1月浙江选考', '2025-01'),
    'zj2025-06': ('2025年6月浙江选考', '2025-06'),
    'zj2026-01': ('2026年1月浙江选考', '2026-01'),
    'zj2026-06': ('2026年6月浙江选考', '2026-06'),
}

FOOTER = re.compile(r'(地理（选考）试题|地理试题|地理试卷).{0,6}第\s*\d+\s*页|第\s*\d+\s*页（共|（共\s*\d+\s*页）|绝密★启用前|^考生注意')
QNUM = re.compile(r'^(\d{1,2})\s*[．.、]\s*(.*)$')
SUBNUM = re.compile(r'^[（(]\s*(\d)\s*[）)]\s*(.*)$')
CAPTION = re.compile(r'第\s*\d+\s*[、，,\-~至]\s*\d+\s*题图')
OPT = re.compile(r'(?<![A-Za-z0-9])([A-D])(?:\s*[．.、]\s*|\s+(?=[A-Za-z\u4e00-\u9fa5]))')
EMPTY_OPT = re.compile(r'^\s*(?:[A-D]\s*[．.、]\s*)+$')
HEAD = re.compile(r'^[一二三]、?\s*(选择题|非选择题)')


def norm(s):
    s = s.replace('\u3000', ' ').replace('\xa0', ' ').replace('\t', ' ')
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'(?<=[\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])', '', s)
    s = re.sub(r'(?<=[\u4e00-\u9fa5])\s+(?=\d)', '', s)
    s = re.sub(r'(?<=\d)\s+(?=[\u4e00-\u9fa5])', '', s)
    for a, b in ((' ，', '，'), (' 。', '。'), (' ：', '：'), (' ；', '；'), ('（ ', '（'), (' ）', '）')):
        s = s.replace(a, b)
    return s


def clean_opt(s):
    return re.sub(r'\s+', '', norm(s))


def strip_caption(s):
    return CAPTION.sub('', s)


def count_opts(lines):
    return len(set(m.group(1) for m in OPT.finditer('\n'.join(lines))))


def split_options(lines):
    text = '\n'.join(lines)
    m = OPT.search(text)
    if not m:
        return lines, []
    stem_text = strip_caption(text[:m.start()])
    rest = text[m.start():]
    parts = re.split(OPT, rest)
    opts = {}
    i = 1
    while i < len(parts):
        key = parts[i]
        val = parts[i + 1] if i + 1 < len(parts) else ''
        if key in ('A', 'B', 'C', 'D'):
            opts[key] = clean_opt(strip_caption(val))
        i += 2
    options = [opts.get(k, '') for k in 'ABCD']
    stem_lines = [x for x in stem_text.split('\n') if x.strip()]
    return stem_lines, options


def is_skip(t):
    return bool(FOOTER.search(t)) or t in ('选择题部分', '非选择题部分') or bool(HEAD.match(t))


def split_sub_answers(text, base_no, n):
    """把一段答案文本按小问拆开"""
    text = text.strip()
    if not text:
        return [None] * n
    # ① （1）（2）… ② (1)(2)… ③ 26. 27. 28. … ④ ①②③
    for pat in (r'[（(]\s*(\d)\s*[）)]', r'(?:^|\s)(\d{2})\s*[．.、]', r'(?:^|\s)(\d)\s*[．.、]', r'([①②③④⑤⑥])'):
        parts = re.split(pat, text)
        if len(parts) >= 3 and len(parts) % 2 == 1:
            keys, vals = parts[1::2], parts[2::2]
            # ①②③ 这类没有分隔符的，需要再切
            if pat == r'([①②③④⑤⑥])':
                continue
            mapping = {}
            nums = []
            for k in keys:
                if k in '①②③④⑤⑥':
                    nums.append('①②③④⑤⑥'.index(k) + 1)
                else:
                    nums.append(int(k))
            # 形如 26/27/28 对应第 1/2/3 小问
            if pat == r'(?:^|\s)(\d{2})\s*[．.、]' and nums and nums[0] == base_no:
                nums = [x - base_no + 1 for x in nums]
            for k, v in zip(nums, vals):
                mapping[k] = norm(v)
            if len(mapping) >= 1 and (n <= 1 or len(mapping) >= min(n, 2)):
                return [mapping.get(i + 1) for i in range(n)]
    return [norm(text)] + [None] * (n - 1)


def parse_choice(blocks, i_choice, i_subj):
    choice = []
    pending = []
    groups = {}
    gid = 0
    cur = None
    ans_pool, ana_pool = {}, {}
    ana_mode = False

    def flush():
        nonlocal cur
        if cur is None:
            return
        stem_lines, opts = split_options(cur['lines'])
        opt_imgs = cur.get('optimgs') or []
        if not (opt_imgs and not any(opts)):
            opt_imgs = []
        q = {
            'no': cur['no'],
            'stem': norm(' '.join(stem_lines)).strip(),
            'options': opts,
            'optionImages': opt_imgs,
            'answer': cur.get('answer'),
            'analysis': cur.get('analysis'),
            'images': cur['images'],
            'tables': cur['tables'],
            'group': cur['gid'],
            'material': cur['mat'],
        }
        if q['no'] in ans_pool:
            q['answer'] = ans_pool[q['no']]
        if q['no'] in ana_pool:
            q['analysis'] = ' '.join(ana_pool[q['no']])
        choice.append(q)
        cur = None

    for idx in range(i_choice, i_subj):
        b = blocks[idx]
        if b['t'] == 'img':
            if cur is not None and cur.get('optimg') and len(cur.get('optimgs', [])) < 4:
                cur.setdefault('optimgs', []).append(b['src'])
                continue
            if cur is not None and count_opts(cur['lines']) < 4:
                cur['images'].append(b['src'])
                continue
            if cur is not None:
                flush()
            pending.append({'type': 'img', 'src': b['src']})
            continue
        if b['t'] == 'tbl':
            if cur is None:
                pending.append({'type': 'table', 'rows': b['rows']})
            else:
                cur['tables'].append({'type': 'table', 'rows': b['rows']})
            continue
        t = b['x']
        if is_skip(t):
            continue
        if t.startswith('【答案】'):
            flush()
            ana_mode = False
            pairs = list(re.finditer(r'(\d{1,2})\s*[．.、]\s*([A-D])', t))
            for m in pairs:
                ans_pool[int(m.group(1))] = m.group(2)
            if not pairs:
                lone = re.search(r'【答案】\s*([A-D])\b', t)
                if lone and choice:
                    ans_pool[choice[-1]['no']] = lone.group(1)
            continue
        if t.startswith('【解析】') or t.startswith('【分析】') or t.startswith('【点睛】'):
            flush()
            ana_mode = True
            continue
        m_ana = re.match(r'^【\s*(\d{1,2})\s*题详解】\s*(.*)$', t)
        if m_ana:
            flush()
            ana_mode = True
            ana_pool.setdefault(int(m_ana.group(1)), []).append(m_ana.group(2))
            continue
        if ana_mode and re.search(r'完成.{0,8}题', t):
            ana_mode = False
        if ana_mode and not QNUM.match(t):
            # 解析正文：归到最近一题的解析里，绝不当作材料
            if ana_pool:
                k = max(ana_pool)
                ana_pool[k].append(t)
            continue
        m = QNUM.match(t)
        if m and 1 <= int(m.group(1)) <= 30:
            ana_mode = False
            num = int(m.group(1))
            if cur is not None and num == cur['no']:
                cur['lines'].append(m.group(2))
                continue
            flush()
            if pending:
                gid += 1
                groups[gid] = list(pending)
                pending = []
            cur = {'no': num, 'lines': [m.group(2)], 'images': [], 'tables': [],
                   'gid': gid, 'mat': groups.get(gid, [])}
            continue
        if cur is not None:
            if t.startswith('【'):
                continue
            if EMPTY_OPT.match(norm(t)):
                cur['optimg'] = True
                continue
            # 选项已收齐后又来正文 → 这是下一题组的材料
            if OPT.search('\n'.join(cur['lines'])) and not re.match(r'^[A-D]\s*[．.、]', t) and not OPT.search(t):
                flush()
                pending.append({'type': 'text', 'text': norm(t)})
                continue
            cur['lines'].append(t)
        else:
            pending.append({'type': 'text', 'text': norm(t)})
    flush()
    for q in choice:
        if q['answer'] is None and q['no'] in ans_pool:
            q['answer'] = ans_pool[q['no']]
        if q['analysis'] is None and q['no'] in ana_pool:
            q['analysis'] = ' '.join(ana_pool[q['no']])
    return choice


def parse_subjective(blocks, i_subj, i_end):
    raws = []
    cur = None
    pending = []
    for idx in range(i_subj, i_end):
        b = blocks[idx]
        if b['t'] == 'img':
            if cur is None:
                pending.append({'type': 'img', 'src': b['src']})
            else:
                cur['blocks'].append(b)
            continue
        if b['t'] == 'tbl':
            tb = {'type': 'table', 'rows': b['rows']}
            if cur is None:
                pending.append(tb)
            else:
                cur['blocks'].append({'t': 'tbl', 'rows': b['rows']})
            continue
        t = b['x']
        if is_skip(t):
            continue
        m = QNUM.match(t)
        if m and 26 <= int(m.group(1)) <= 30 and re.search(r'阅读材料|完成下列|完成下面|试题', t):
            if cur:
                raws.append(cur)
            cur = {'no': int(m.group(1)), 'head': norm(m.group(2)), 'pre': list(pending), 'blocks': []}
            pending = []
            continue
        if cur is None:
            pending.append({'type': 'text', 'text': norm(t)})
        else:
            cur['blocks'].append({'t': 'p', 'x': t})
    if cur:
        raws.append(cur)

    out = []
    for r in raws:
        material = list(r['pre'])
        images, tables = [], []
        subs = []
        ans_lines, ana = [], {}
        mode = 'body'
        for b in r['blocks']:
            if b['t'] == 'img':
                images.append(b['src'])
                continue
            if b['t'] == 'tbl':
                tables.append({'type': 'table', 'rows': b['rows']})
                continue
            t = b['x']
            if t.startswith('【答案】'):
                mode = 'ans'
                ans_lines.append(t[len('【答案】'):])
                continue
            if t.startswith('【解析】') or t.startswith('【分析】'):
                mode = 'ana'
                continue
            m_ana = re.match(r'^【\s*小问\s*(\d)\s*详解】\s*(.*)$', t)
            if m_ana:
                mode = 'ana'
                ana.setdefault(int(m_ana.group(1)), []).append(m_ana.group(2))
                continue
            if t.startswith('【点睛】'):
                mode = 'ana'
                continue
            if mode == 'ans':
                ans_lines.append(t)
                continue
            if mode == 'ana':
                if t.startswith('【'):
                    continue
                # 未标注小问号的解析，归到最近的小问
                k = max(ana) if ana else 1
                ana.setdefault(k, []).append(t)
                continue
            ms = SUBNUM.match(t)
            if ms:
                subs.append({'no': int(ms.group(1)), 'stem': norm(ms.group(2)), 'answer': None, 'analysis': None})
                continue
            if subs:
                subs[-1]['stem'] += norm(t)
            else:
                material.append({'type': 'text', 'text': norm(t)})

        ans_text = '\n'.join(ans_lines).strip()
        if subs and ans_text:
            parts = split_sub_answers(ans_text, r['no'], len(subs))
            for i, s in enumerate(subs):
                s['answer'] = parts[i]
        for s in subs:
            if s['no'] in ana:
                s['analysis'] = norm(' '.join(ana[s['no']]))
        out.append({
            'no': r['no'], 'head': r['head'], 'material': material,
            'images': images, 'tables': tables, 'subs': subs,
            'answerRaw': norm(ans_text) if ans_text else None,
        })
    return out


def parse(key):
    data = json.load(open(os.path.join(RAW, key + '.json'), encoding='utf-8'))
    blocks = data['blocks']

    def ch(b):
        return re.sub(r'\s+', '', b['x']) if b['t'] == 'p' else ''

    i_choice = next((i for i, b in enumerate(blocks)
                     if b['t'] == 'p' and (ch(b).startswith('一、选择题') or ch(b) == '选择题部分')), 0)
    i_subj = next((i for i, b in enumerate(blocks) if i > i_choice and b['t'] == 'p'
                   and (ch(b) == '非选择题部分' or re.match(r'^[二三]、非选择题', ch(b)))), len(blocks))
    i_end = next((i for i, b in enumerate(blocks) if i > i_subj and b['t'] == 'p'
                  and re.match(r'^[一二三]、?选择题', ch(b))), len(blocks))

    choice = parse_choice(blocks, i_choice, i_subj)
    subjective = parse_subjective(blocks, i_subj, i_end)

    out = {
        'key': key,
        'title': META.get(key, (key, ''))[0],
        'date': META.get(key, (key, ''))[1],
        'choice': choice,
        'subjective': subjective,
    }
    os.makedirs(OUT, exist_ok=True)
    json.dump(out, open(os.path.join(OUT, key + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return out


if __name__ == '__main__':
    for key in META:
        if not os.path.exists(os.path.join(RAW, key + '.json')):
            continue
        o = parse(key)
        n_sub = sum(len(s['subs']) for s in o['subjective'])
        n_ans = sum(1 for s in o['subjective'] for x in s['subs'] if x['answer'])
        print('  %s  选择 %d（有答案 %d） 综合 %d 题 / %d 小问（有答案 %d）' % (
            key, len(o['choice']), sum(1 for q in o['choice'] if q.get('answer')),
            len(o['subjective']), n_sub, n_ans))

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_bank.py — 合并试卷 + 答案，生成统一题库 data/bank.json，并打专题标签。
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAPERS = os.path.join(ROOT, 'data', 'papers')
ANS = os.path.join(ROOT, 'data', 'answers')
OUT = os.path.join(ROOT, 'data', 'bank.json')

TOPICS = [
    ('T1', '地球运动与宇宙环境', ['太阳辐射', '太阳活动', '地球自转', '自转', '公转', '昼夜', '时区', '正午太阳高度', '北极星', '月相', '晨昏线', '黄赤交角', '宇宙', '行星', '恒星', '月影', '杆影', '日影', '地方时', '天文', '卫星发射', '月球']),
    ('T2', '大气环境与气候', ['大气受热', '逆辐射', '热力环流', '气压带', '风带', '季风', '锋面', '气旋', '反气旋', '准静止锋', '梅雨', '副高', '副热带高压', '降水', '气温', '气候', '天气', '大雾', '逆温', '对流层', '平流层', '大气环流', '蒸散', '蒸发', '湿度', '寒潮', '气温年较差', '焚风']),
    ('T3', '水环境与海水运动', ['水循环', '径流', '河流', '洋流', '盐度', '海冰', '潮汐', '波浪', '地下水', '水库', '水文', '流域', '内涝', '洪涝', '淡水', '水体', '含沙量', '流速', '水汽', '补给', '湖泊', '湿地', '海水', '悬沙', '输沙', '咸潮', '潟湖']),
    ('T4', '岩石圈与地表形态', ['地貌', '侵蚀', '沉积', '岩层', '褶皱', '断层', '向斜', '背斜', '板块', '海沟', '岩浆', '花岗岩', '石灰岩', '喀斯特', '丹霞', '沙丘', '雅丹', '三角洲', '冲积', '冰川', '河谷', '沙坝', '海岸', '溶洞', '化石', '阶地', '地质', '岩溶', '石漠化', '坡地', '塬']),
    ('T5', '自然环境的整体性与差异性', ['自然带', '地域分异', '垂直带谱', '植被', '土壤', '生物多样性', '自然地理环境', '整体性', '地方性', '雪线', '林线', '有机质', '荒漠', '草原', '森林', '地带性', '垂直地域分异', '物种', '生态脆弱', '草场']),
    ('T6', '自然灾害与地理信息技术', ['遥感', 'GIS', 'GPS', '北斗', '地理信息', '灾害', '台风', '干旱', '滑坡', '泥石流', '沙尘', '风暴潮', '地震', '监测', '无人机', '3S', '遥感影像', '夜间灯光']),
    ('T7', '人口与城乡聚落', ['人口', '城镇化', '城市化', '城市', '城镇', '居住', '通勤', '聚落', '乡村', '户籍', '老龄化', '劳动力迁移', '空间形态', '功能区', '核心城市', '城市群', '都市']),
    ('T8', '农业与工业区位', ['农业', '种植', '粮食', '作物', '水稻', '玉米', '水果', '畜牧', '渔业', '林业', '单产', '耕地', '工业', '产业', '制造', '矿产', '产业链', '企业', '工厂', '园区', '新能源', '光伏', '锂', '钢铁', '石化', '纺织', '育种', '灌溉']),
    ('T9', '交通、服务业与区域联系', ['交通', '运输', '铁路', '高铁', '港口', '航运', '物流', '海运', '空运', '公路', '隧道', '桥梁', '旅游', '服务业', '商业', '电商', '金融', '贸易', '商圈', '快递', '高铁站', '城际', '运河', '航道']),
    ('T10', '区域发展与国际合作', ['区域', '一带一路', '产业转移', '区域协调', '资源调配', '西电东送', '南水北调', '区域合作', '边境', '跨境', '长三角', '珠三角', '京津冀', '振兴', '辐射带动', '区域发展', '国际合作']),
    ('T11', '资源、环境与国家安全', ['资源安全', '能源安全', '粮食安全', '生态安全', '环境', '污染', '碳排放', '碳中和', '绿色', '可持续', '保护', '修复', '退化', '排放', '战略', '碳汇', '生态修复', '清洁能源', '人地']),
]

TOPIC_MAP = {t[0]: t[1] for t in TOPICS}
OVERRIDES_PATH = os.path.join(ROOT, 'data', 'topic_overrides.json')


def load_overrides():
    if not os.path.exists(OVERRIDES_PATH):
        return {}
    return json.load(open(OVERRIDES_PATH, encoding='utf-8'))


def classify(text):
    best, best_score, best_hits = None, 0, []
    for code, name, kws in TOPICS:
        hits = [k for k in kws if k in text]
        sc = sum(len(k) for k in hits) + len(hits) * 2
        if sc > best_score:
            best, best_score, best_hits = code, sc, hits
    return (best or 'T5'), best_hits[:5]


def txt_of_material(mat):
    out = []
    for b in mat or []:
        if b.get('type') == 'text':
            out.append(b.get('text', ''))
        elif b.get('type') == 'table':
            out.append(' '.join(' '.join(r) for r in b.get('rows', [])[:3]))
    return ' '.join(out)


def clean_zh(t):
    """清理 OCR 造成的字间空格与标点前的空格（仅用于答案/解析类文本）。"""
    if not t:
        return t
    t = t.replace('投 人', '投入').replace('投人', '投入')
    t = re.sub(r'(?<=[\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])', '', t)
    t = re.sub(r'\s+([。，；：、）)])', r'\1', t)
    t = re.sub(r'([（(])\s+', r'\1', t)
    t = re.sub(r'[ \t]{2,}', ' ', t)
    return t.strip()


def parse_score(head, default=0):
    m = re.search(r'[（(]\s*(\d+)\s*分\s*[）)]', head or '')
    return int(m.group(1)) if m else default


def norm_img(src):
    """元文件已由 GDI+ 转成同名 PNG，前端统一引用 PNG。"""
    if not src:
        return src
    import os as _os
    base, ext = _os.path.splitext(src)
    if ext.lower() in ('.wmf', '.emf'):
        return base + '.png'
    return src


def norm_material(mats):
    out = []
    for m in mats or []:
        m = dict(m)
        if m.get('type') == 'img' and m.get('src'):
            m['src'] = norm_img(m['src'])
        out.append(m)
    return out


def build():
    papers_meta, questions, subjectives = [], [], []
    OV = load_overrides()
    n_ov = 0
    for fn in sorted(os.listdir(PAPERS)):
        key = fn[:-5]
        p = json.load(open(os.path.join(PAPERS, fn), encoding='utf-8'))
        ans = {}
        ap = os.path.join(ANS, key + '.json')
        if os.path.exists(ap):
            ans = json.load(open(ap, encoding='utf-8'))
        ch_ans = ans.get('choice', {})
        sub_ans = ans.get('subs', {})
        ch_ana = ans.get('analysis', {})

        # 分值：2022.6 前 20 题 2 分、21—25 题 3 分；其余年份均为 2 分
        def score_of(no):
            if key == 'zj2022-06':
                return 3 if no >= 21 else 2
            return 2

        n_ans = 0
        for q in p['choice']:
            no = q['no']
            answer = q.get('answer') or ch_ans.get(str(no))
            analysis = clean_zh(q.get('analysis') or ch_ana.get(str(no)))
            if answer:
                n_ans += 1
            blob = ' '.join([q.get('stem', ''), ' '.join(q.get('options', [])), analysis or '',
                             txt_of_material(q.get('material'))])
            topic, hits = classify(blob)
            qid = '%s-c%02d' % (key, no)
            ov = OV.get(qid)
            if ov in TOPIC_MAP:
                topic, n_ov = ov, n_ov + 1
            questions.append({
                'id': qid,
                'paper': key,
                'paperTitle': p['title'],
                'no': no,
                'type': 'choice',
                'score': score_of(no),
                'stem': q.get('stem', ''),
                'options': q.get('options', []),
                'optionImages': [norm_img(x) for x in (q.get('optionImages') or [])],
                'answer': answer,
                'analysis': analysis,
                'images': [norm_img(x) for x in q.get('images', [])],
                'material': norm_material(q.get('material', [])),
                'tables': q.get('tables', []),
                'group': q.get('group'),
                'topic': topic,
                'topicName': TOPIC_MAP[topic],
                'tags': hits,
            })

        for s in p['subjective']:
            no = s['no']
            total = parse_score(s.get('head'), 15)
            subs = []
            sa = sub_ans.get(str(no), {})
            for sub in s['subs']:
                n = sub['no']
                a = clean_zh(sub.get('answer') or (sa.get(str(n)) or {}).get('answer'))
                rub = clean_zh((sa.get(str(n)) or {}).get('rubric'))
                pit = clean_zh((sa.get(str(n)) or {}).get('pitfall'))
                sc = parse_score(sub.get('stem'), 0) or max(2, round(total / max(1, len(s['subs']))))
                blob = ' '.join([sub.get('stem', ''), a or '', txt_of_material(s.get('material'))])
                topic, hits = classify(blob)
                ov = OV.get('%s-s%02d#%d' % (key, no, n))
                if ov in TOPIC_MAP:
                    topic, n_ov = ov, n_ov + 1
                subs.append({
                    'no': n, 'stem': sub.get('stem', ''), 'answer': a, 'analysis': clean_zh(sub.get('analysis')),
                    'rubric': rub or None, 'pitfall': pit or None, 'score': sc,
                    'topic': topic, 'tags': hits,
                })
                if a:
                    n_ans += 1
            blob = ' '.join([s.get('head', ''), txt_of_material(s.get('material')),
                             ' '.join(x['answer'] or '' for x in subs)])
            topic, hits = classify(blob)
            # 大题主题取各小问主题中出现最多者（并列取分值权重最高者）
            if subs:
                from collections import Counter
                w = Counter()
                for x in subs:
                    w[x['topic']] += x['score']
                topic = w.most_common(1)[0][0]
                hits = sorted({t for x in subs for t in x['tags']})[:5]
            subjectives.append({
                'id': '%s-s%02d' % (key, no),
                'paper': key,
                'paperTitle': p['title'],
                'no': no,
                'type': 'subjective',
                'score': total,
                'head': s.get('head', ''),
                'material': norm_material(s.get('material', [])),
                'images': [norm_img(x) for x in s.get('images', [])],
                'tables': s.get('tables', []),
                'subs': subs,
                'topic': topic,
                'topicName': TOPIC_MAP[topic],
                'tags': hits,
            })
        papers_meta.append({
            'key': key, 'title': p['title'], 'date': p['date'],
            'choiceCount': len(p['choice']), 'subCount': len(p['subjective']),
            'hasAnswer': n_ans > 0,
        })
        print('  %s  选择 %d  综合 %d  答案 %d' % (key, len(p['choice']), len(p['subjective']), n_ans))

    bank = {
        'builtAt': '2026-12-19',
        'topics': [{'code': c, 'name': n} for c, n, _ in TOPICS],
        'papers': papers_meta,
        'questions': questions,
        'subjectives': subjectives,
    }
    json.dump(bank, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('人工专题覆盖命中：%d / %d' % (n_ov, len(questions) + sum(len(s['subs']) for s in subjectives)))
    print('题库：选择 %d 题 / 综合 %d 题（小问 %d）' % (
        len(questions), len(subjectives), sum(len(s['subs']) for s in subjectives)))

    # 专题分布
    from collections import Counter
    c = Counter(q['topic'] for q in questions)
    print('专题分布（选择题）：', ' '.join('%s=%d' % (k, c[k]) for k in sorted(c)))
    c2 = Counter(x['topic'] for s in subjectives for x in s['subs'])
    print('专题分布（综合小问）：', ' '.join('%s=%d' % (k, c2[k]) for k in sorted(c2)))


if __name__ == '__main__':
    build()

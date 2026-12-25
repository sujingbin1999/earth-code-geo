# -*- coding: utf-8 -*-
"""
解析「2027版 大一轮 地理 湘教版 浙江」教师用书 Word 文档，
输出结构化数据：
  data/bbg/lessons.json   课时精讲（知识块/表格/图片/回归教材问答）
  data/bbg/papers.json    试卷（真题专练 / 模块检测）
  data/bbg/questions.json 所有可练题（课时精练 / 真题专练 / 模块检测）
  public/img/bbg/<key>/   配图
仅使用标准库。
"""
import os, re, json, zipfile, shutil, sys
from xml.etree import ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = r'D:\高中地理\教辅\zjsmlxjb\2027版 大一轮 地理 湘教版 浙江上目录\教师用书Word版文档'
OUT_DATA = os.path.join(ROOT, 'data', 'bbg')
OUT_IMG = os.path.join(ROOT, 'public', 'img', 'bbg')
os.makedirs(OUT_DATA, exist_ok=True)
os.makedirs(OUT_IMG, exist_ok=True)

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
V = '{urn:schemas-microsoft-com:vml}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'

PART_NAME = {'一': '自然地理', '二': '人文地理', '三': '区域发展', '四': '资源、环境与国家安全'}
CN = '一二三四五六七八九十'

TOPIC_NAME = {
    'T1': '地球运动与宇宙环境', 'T2': '大气环境与气候', 'T3': '水环境与海水运动',
    'T4': '岩石圈与地表形态', 'T5': '自然环境的整体性与差异性', 'T6': '自然灾害与地理信息技术',
    'T7': '人口与城乡聚落', 'T8': '农业与工业区位', 'T9': '交通、服务业与区域联系',
    'T10': '区域发展与国际合作', 'T11': '资源、环境与国家安全',
}

LESSON_TOPIC = {
    5: 'T1', 6: 'T1',
    45: 'T7', 46: 'T7',
    47: 'T7', 48: 'T7', 49: 'T7', 50: 'T7',
    51: 'T8', 52: 'T8', 53: 'T8', 54: 'T8', 55: 'T9',
    56: 'T9', 57: 'T9', 58: 'T10',
    59: 'T10', 60: 'T10', 61: 'T10',
    62: 'T10', 63: 'T10', 64: 'T10', 65: 'T10',
    66: 'T10', 67: 'T10', 68: 'T10', 69: 'T10',
    70: 'T11', 71: 'T11', 72: 'T11', 73: 'T11', 74: 'T11', 75: 'T11',
    76: 'T11', 77: 'T11', 78: 'T11',
}
ZT_TOPIC = {13: 'T7', 14: 'T7', 15: 'T8', 16: 'T8', 17: 'T8', 18: 'T9', 19: 'T10', 20: 'T10', 21: 'T10', 22: 'T11', 23: 'T11'}
MODULE_TOPIC = {'二': 'T8', '三': 'T10', '四': 'T11'}

TOPIC_KW = [
    ('T1', ['太阳辐射', '太阳活动', '黑子', '耀斑', '自转', '公转', '昼夜', '时差', '正午太阳高度', '黄赤交角', '地球圈层', '地震波', '莫霍', '古登堡', '天体', '行星', '宇宙', '航天', '太阳系', '地月系']),
    ('T2', ['大气', '气温', '降水', '气候', '气压带', '风带', '季风', '热力环流', '锋面', '冷锋', '暖锋', '气旋', '反气旋', '逆温', '天气', '光照', '热量']),
    ('T3', ['水循环', '河流', '湖泊', '地下水', '海水', '洋流', '盐度', '潮汐', '海气', '径流', '水文', '水系', '蒸发', '下渗', '流域', '水量', '水汽']),
    ('T4', ['岩石', '地貌', '地质', '褶皱', '断层', '侵蚀', '沉积', '岩浆', '变质', '板块', '火山', '地震', '喀斯特', '沙丘', '冰川', '海岸', '等高线', '地形', '坡向', '海拔', '土壤厚度']),
    ('T5', ['植被', '土壤', '自然带', '地域分异', '垂直分异', '水平分异', '整体性', '地方性', '生物多样性', '森林', '草原', '荒漠', '有机质']),
    ('T6', ['自然灾害', '洪涝', '干旱', '台风', '寒潮', '滑坡', '泥石流', '遥感', 'GPS', 'GIS', '地理信息', '监测', '预警', '防灾']),
    ('T7', ['人口', '迁移', '城市', '城镇', '乡村', '聚落', '城镇化', '城乡', '空间结构', '功能区', '地租', '地域文化', '景观', '居住', '城乡规划']),
    ('T8', ['农业', '工业', '区位', '种植', '养殖', '制造业', '工厂', '园区', '产业链', '生产', '产业布局', '耕地', '粮食']),
    ('T9', ['交通', '铁路', '公路', '港口', '航空', '服务业', '商业', '物流', '旅游', '通信', '贸易', '运输', '航运', '高铁']),
    ('T10', ['区域', '转型', '资源枯竭', '生态脆弱', '产业转移', '资源配置', '跨区域', '一带一路', '大都市', '辐射', '协作', '协调发展', '长江', '流域协作']),
    ('T11', ['资源安全', '能源安全', '水资源', '矿产', '石油', '海洋空间', '碳排放', '减排', '自然保护区', '生态安全', '污染', '环境安全', '国家安全', '清洁能源', '氢能']),
]


def classify_topic(text, default='T10'):
    best, score = default, 0
    for code, kws in TOPIC_KW:
        s = sum(1 for k in kws if k in text)
        if s > score:
            best, score = code, s
    return best


def norm_text(s):
    s = s.replace('\u00a0', ' ')
    s = re.sub(r'[ \t]+', ' ', s)
    return s.strip()


def read_flow(path, key):
    """读取文档流，返回 [{t:'p',text,imgs:[url]}, {t:'tbl',rows,imgs:[]}]"""
    z = zipfile.ZipFile(path)
    rels = {}
    try:
        rel_root = ET.fromstring(z.read('word/_rels/document.xml.rels'))
        for r in rel_root:
            rels[r.get('Id')] = (r.get('Target'), r.get('TargetMode'))
    except KeyError:
        pass
    img_dir = os.path.join(OUT_IMG, key)
    os.makedirs(img_dir, exist_ok=True)
    img_cache = {}
    counter = [0]

    def img_url(rid):
        if not rid:
            return None
        if rid in img_cache:
            return img_cache[rid]
        target, mode = rels.get(rid, (None, None))
        if not target or mode == 'External':
            img_cache[rid] = None
            return None
        member = 'word/' + target.lstrip('/')
        if member not in z.namelist():
            img_cache[rid] = None
            return None
        ext = os.path.splitext(target)[1].lower()
        if ext in ('.wmf', '.emf'):
            img_cache[rid] = None
            return None
        counter[0] += 1
        fn = '%02d%s' % (counter[0], ext if ext in ('.png', '.jpg', '.jpeg', '.gif') else '.png')
        with open(os.path.join(img_dir, fn), 'wb') as f:
            f.write(z.read(member))
        url = '/img/bbg/%s/%s' % (key, fn)
        img_cache[rid] = url
        return url

    def para_info(p):
        text = norm_text(''.join(t.text or '' for t in p.iter(W + 't')))
        rids = []
        for im in p.iter(V + 'imagedata'):
            rid = im.get(R + 'id')
            if rid:
                rids.append(rid)
        for blip in p.iter(A + 'blip'):
            rid = blip.get(R + 'embed')
            if rid:
                rids.append(rid)
        urls = [u for u in (img_url(x) for x in rids) if u]
        return text, urls

    root = ET.fromstring(z.read('word/document.xml'))
    body = root.find(W + 'body')
    flow = []
    for ch in body:
        if ch.tag == W + 'p':
            text, urls = para_info(ch)
            if text or urls:
                flow.append({'t': 'p', 'text': text, 'imgs': urls})
        elif ch.tag == W + 'tbl':
            rows = []
            timgs = []
            for tr in ch.findall(W + 'tr'):
                cells = []
                for tc in tr.findall(W + 'tc'):
                    txt = norm_text(''.join(t.text or '' for t in tc.iter(W + 't')))
                    cells.append(txt)
                    for p in tc.iter(W + 'p'):
                        _, us = para_info(p)
                        timgs.extend(us)
                rows.append(cells)
            flow.append({'t': 'tbl', 'rows': rows, 'imgs': timgs})
    return flow


# ---------------- 题目解析 ----------------
OPT_RE = re.compile(r'^([A-D])\s*[．.、]\s*(.*)$')
MULTI_OPT_RE = re.compile(r'(?<![A-Za-z0-9])([A-D])\s*[．.、]\s*')
QSTART_RE = re.compile(r'^(\d{1,2})\s*[．.、]\s*(.*)$')
SUBQ_RE = re.compile(r'^[（(](\d{1,2})[)）]\s*(.*)$', re.S)
ANS_RE = re.compile(r'^【?答案】?[\s　:：]*')
ANA_RE = re.compile(r'^【?解析】?[\s　:：]*')


def split_options(text):
    """解析一行中的选项，返回 [(letter, text)]"""
    parts = MULTI_OPT_RE.split(text)
    # parts: ['', 'A', 'xxx', 'B', 'yyy', ...]
    out = []
    if len(parts) >= 3 and parts[0].strip() == '':
        i = 1
        while i + 1 < len(parts):
            out.append((parts[i], parts[i + 1].strip()))
            i += 2
    return out


def parse_answers(text):
    """解析 '1.C　2.A' 或 'B' 形式，返回 {no: ans} 或 {'_single': 'B'}"""
    s = ANS_RE.sub('', text).strip()
    pairs = re.findall(r'(\d{1,2})\s*[．.、]?\s*([A-D]{1,4})', s)
    if pairs and re.fullmatch(r'[\s\d．.、A-D　]+', s):
        return {int(n): a for n, a in pairs}
    if re.fullmatch(r'[A-D]{1,4}', s):
        return {'_single': s}
    return None


def parse_exercise(items, key, paper_title, topic_default, source, start_no=1, score_ranges=None, id_prefix=None):
    """解析连续题目区（课时精练 / 真题专练 / 模块检测）"""
    qs = []
    pending = []
    cur = None
    material = []
    group_material = None
    expected = start_no
    mode = None  # None / 'ans' / 'ana'
    ans_buf = []
    ana_buf = []

    def score_of(no, text=''):
        if score_ranges:
            for a, b, sc in score_ranges:
                if a <= no <= b:
                    return sc
        m = re.search(r'[（(](\d+)\s*分[）)]', text or '')
        if m:
            return int(m.group(1))
        return 2

    def apply_answers(target_qs, ans_text, ana_text):
        if not target_qs:
            return
        # 答案
        if ans_text:
            # 选择题：1.C　2.A 或单字母
            pa = parse_answers(ans_text)
            if pa and all(q['type'] == 'choice' for q in target_qs):
                for q in target_qs:
                    if '_single' in pa:
                        if len(target_qs) == 1:
                            q['answer'] = pa['_single']
                    else:
                        if q['no'] in pa:
                            q['answer'] = pa[q['no']]
            else:
                body = ANS_RE.sub('', ans_text).strip()
                for q in target_qs:
                    if q['type'] != 'subjective':
                        continue
                    q['answer'] = body
                    subs = q.get('subs') or []
                    if subs:
                        parts = re.split(r'(?=[（(]\d{1,2}[)）])', body)
                        amap = {}
                        for p in parts:
                            m = SUBQ_RE.match(p.strip())
                            if m:
                                amap[int(m.group(1))] = SUBQ_RE.sub(r'\2', p.strip()).strip()
                        for sub in subs:
                            if sub['no'] in amap:
                                sub['answer'] = amap[sub['no']]
        # 解析
        if ana_text:
            body = ANA_RE.sub('', ana_text).strip()
            parts = re.split(r'(?=第\s*\d{1,2}\s*题)', body)
            amap = {}
            for p in parts:
                m = re.match(r'第\s*(\d{1,2})\s*题', p.strip())
                if m:
                    amap[int(m.group(1))] = re.sub(r'^第\s*\d{1,2}\s*题[，,、:：\s]*', '', p.strip())
            for q in target_qs:
                if q['type'] == 'choice':
                    if q['no'] in amap:
                        q['analysis'] = amap[q['no']]
                    elif len(target_qs) == 1:
                        q['analysis'] = body
                else:
                    q['analysis'] = body

    def flush():
        nonlocal ans_buf, ana_buf, mode, pending
        if cur is not None and cur not in pending:
            pending.append(cur)
        if pending and (ans_buf or ana_buf):
            apply_answers(pending, '\n'.join(ans_buf).strip() if ans_buf else '', '\n'.join(ana_buf).strip() if ana_buf else '')
            pending = []
        ans_buf, ana_buf, mode = [], [], None

    for it in items:
        if it['t'] == 'tbl':
            if cur is None or mode in ('ans', 'ana'):
                if mode in ('ans', 'ana'):
                    flush()
                    cur = None
                material.append({'type': 'table', 'rows': it['rows']})
            else:
                cur.setdefault('material', []).append({'type': 'table', 'rows': it['rows']})
                for u in it.get('imgs') or []:
                    cur['material'].append({'type': 'img', 'src': u})
            continue

        text = it['text']
        imgs = it.get('imgs') or []

        if not text and imgs:
            if cur is None or mode in ('ans', 'ana'):
                if mode in ('ans', 'ana'):
                    flush()
                    cur = None
                material.extend({'type': 'img', 'src': u} for u in imgs)
            else:
                cur.setdefault('images', []).extend(imgs)
            continue

        # 答案
        if (text.startswith('答案') or text.startswith('【答案】')) and len(text) <= 600:
            if mode == 'ana':
                flush()
                cur = None
            mode = 'ans'
            ans_buf = [text]
            continue
        # 解析
        if text.startswith('解析') or text.startswith('【解析】'):
            if cur is not None:
                if mode == 'ans':
                    mode = 'ana'
                    ana_buf = [text]
                elif mode == 'ana':
                    ana_buf.append(text)
                else:
                    mode = 'ana'
                    ana_buf = [text]
            continue

        # 章节说明行
        if re.match(r'^[（(]?选择题', text) or re.match(r'^[（(]?非选择题', text) or text.startswith('[分值') or text.startswith('一、选择题') or text.startswith('二、非选择题'):
            if mode in ('ans', 'ana'):
                flush()
                cur = None
            continue

        # 题号起始
        m = QSTART_RE.match(text)
        if m and int(m.group(1)) == expected:
            if cur is not None:
                if mode in ('ans', 'ana') or ans_buf or ana_buf:
                    flush()
                if cur not in qs:
                    qs.append(cur)
                cur = None
            no = int(m.group(1))
            stem = m.group(2).strip()
            if material:
                group_material = list(material)
                material = []
            q = {
                'id': '%s-c%02d' % (id_prefix or key, no),
                'paper': key, 'paperTitle': paper_title, 'no': no,
                'type': 'choice', 'score': score_of(no, stem),
                'stem': stem, 'options': [], 'optionImages': [], 'answer': None, 'analysis': None,
                'images': [], '_tables': [], 'material': [], 'group': None,
                'topic': None, 'tags': [], 'source': source,
            }
            if re.search(r'[（(]\d+\s*分[）)]', stem) and re.search(r'(阅读.{0,4}材料|回答下列问题|完成下列|完成下面|简述|分析下列)', stem):
                q['type'] = 'subjective'
                q['subs'] = []
                q['head'] = stem
            if group_material:
                gm_text = ' '.join(x.get('text', '') for x in group_material if x.get('type') == 'text')
                rng = re.search(r'(?:完成|回答|解答)\s*(\d{1,2})\s*[～~至—\-、,，]\s*(\d{1,2})\s*题', gm_text)
                if not rng or (int(rng.group(1)) <= no <= int(rng.group(2))):
                    q['material'] = [dict(x) for x in group_material]
                else:
                    group_material = None
            cur = q
            pending.append(q)
            expected += 1
            mode = None
            continue

        # 选项行
        if cur is not None and cur['type'] == 'choice' and mode is None and len(cur['options']) < 4 and re.match(r'^[A-D]\s*[．.、]', text):
            pairs = split_options(text)
            if pairs:
                for letter, body in pairs:
                    cur['options'].append(body)
                    cur['optionImages'].append(None)
                continue

        # 小问
        if cur is not None and cur['type'] == 'subjective' and mode is None:
            sm = SUBQ_RE.match(text)
            if sm:
                sc = score_of(no, text)
                cur['subs'].append({'no': int(sm.group(1)), 'stem': sm.group(2).strip(), 'score': sc, 'answer': '', 'analysis': ''})
                if imgs:
                    cur.setdefault('images', []).extend(imgs)
                continue

        # 答案解析续行
        if mode == 'ans':
            ans_buf.append(text)
            continue
        if mode == 'ana':
            ana_buf.append(text)
            continue

        # 普通文本
        if cur is not None and cur['type'] == 'choice':
            if len(cur['options']) < 4:
                if cur['options'] and re.match(r'^[①-⑩]', text):
                    cur['stem'] += ' ' + text
                elif cur['options']:
                    cur['options'][-1] = (cur['options'][-1] + ' ' + text).strip()
                else:
                    cur['stem'] += ' ' + text
            else:
                cur['stem'] += ' ' + text
            if imgs:
                cur.setdefault('images', []).extend(imgs)
            continue
        if cur is not None and cur['type'] == 'subjective':
            if cur.get('subs'):
                cur['subs'][-1]['stem'] += ' ' + text
            else:
                cur['material'].append({'type': 'text', 'text': text})
            if imgs:
                cur.setdefault('images', []).extend(imgs)
            continue

        # 无当前题：材料
        material.append({'type': 'text', 'text': text})
        if imgs:
            material.extend({'type': 'img', 'src': u} for u in imgs)

    if cur is not None:
        if mode in ('ans', 'ana') or ans_buf or ana_buf:
            flush()
        if cur not in qs:
            qs.append(cur)

    # 收尾整理
    out = []
    for q in qs:
        q.pop('_tables', None)
        if q['type'] == 'choice':
            while len(q['options']) < 4:
                q['options'].append('')
            q['optionImages'] = [x for x in (q.get('optionImages') or []) if x]
            q['material'] = q.get('material') or []
            q['topic'] = q.get('topic') or topic_default
            q['topicName'] = TOPIC_NAME.get(q['topic'], '')
            if not q.get('answer'):
                q['answer'] = ''
            out.append(q)
        else:
            q['material'] = q.get('material') or []
            q['topic'] = q.get('topic') or topic_default
            q['topicName'] = TOPIC_NAME.get(q['topic'], '')
            q['score'] = sum(s.get('score', 0) for s in q.get('subs', [])) or q.get('score', 0)
            out.append(q)
    return out


def parse_lesson(flow, meta):
    """解析课时文档：返回 lesson dict"""
    items = flow
    # 找 课时精练
    jp = None
    for i, it in enumerate(items):
        if it['t'] == 'p' and it['text'].strip() == '课时精练':
            jp = i
            break
    pre = items[:jp] if jp is not None else items
    post = items[jp + 1:] if jp is not None else []

    # 标题
    title = meta['title']
    standard = ''
    goals = []
    for it in pre:
        if it['t'] != 'p':
            continue
        t = it['text']
        if t.startswith('课程标准'):
            standard = re.sub(r'^课程标准[\s　:：]*', '', t).strip()
        elif t.startswith('学习目标'):
            g = re.sub(r'^学习目标[\s　:：]*', '', t).strip()
            goals = [x.strip() for x in re.split(r'\d+[.．、]', g) if x.strip()]

    # 按知识点切分
    sections = []
    cur = None
    i = 0
    while i < len(pre):
        it = pre[i]
        if it['t'] == 'p':
            t = it['text']
            m = re.match(r'^知识点([一二三四五六七八九十]+)[\s　]*(.*)$', t)
            if m:
                cur = {'title': '知识点' + m.group(1) + '　' + m.group(2).strip(), 'blocks': []}
                sections.append(cur)
                i += 1
                continue
            if cur is None:
                # 还没进入知识点（课程标准/学习目标/基本概念表格）
                if t.startswith('课程标准') or t.startswith('学习目标') or re.match(r'^课时\d+', t):
                    i += 1
                    continue
                cur = {'title': '导入', 'blocks': []}
                sections.append(cur)
            # 回归教材 / 思考 + 答案 → qa 块
            if re.match(r'^(回归教材|思考|探究|活动)', t) and i + 1 < len(pre):
                # 向后找答案
                j = i + 1
                ans = None
                while j < len(pre) and j <= i + 3:
                    if pre[j]['t'] == 'p' and pre[j]['text'].startswith('答案'):
                        ans = re.sub(r'^答案[\s　:：]*', '', pre[j]['text']).strip()
                        break
                    if pre[j]['t'] == 'p' and (pre[j]['text'].startswith('知识点') or pre[j]['text'].startswith('回归教材')):
                        break
                    j += 1
                if ans is not None:
                    cur['blocks'].append({'t': 'qa', 'q': t, 'a': ans})
                    i = j + 1
                    continue
            cur['blocks'].append({'t': 'p', 'text': t})
            if it.get('imgs'):
                cur['blocks'].extend({'t': 'img', 'src': u} for u in it['imgs'])
            i += 1
        elif it['t'] == 'tbl':
            if cur is None:
                cur = {'title': '导入', 'blocks': []}
                sections.append(cur)
            cur['blocks'].append({'t': 'tbl', 'rows': it['rows']})
            for u in it.get('imgs') or []:
                cur['blocks'].append({'t': 'img', 'src': u})
            i += 1
        else:
            i += 1

    # 课时精练
    topic = meta['topic']
    practice = parse_exercise(post, meta['paper_key'], meta['paper_title'], topic, meta['source'], start_no=1, score_ranges=meta.get('score_ranges'), id_prefix=meta['paper_key'])
    # 修正综合题 id
    for q in practice:
        if q['type'] == 'subjective':
            q['id'] = '%s-s%02d' % (meta['paper_key'], q['no'])

    return {
        'id': meta['key'],
        'no': meta['no'],
        'title': title,
        'part': meta['part'],
        'partName': PART_NAME.get(meta['part'], ''),
        'chapter': meta['chapter'],
        'chapterTitle': meta['chapterTitle'],
        'standard': standard,
        'goals': goals,
        'topic': topic,
        'topicName': TOPIC_NAME.get(topic, ''),
        'source': meta['source'],
        'sections': sections,
        'practiceCount': len(practice),
        'choiceCount': sum(1 for q in practice if q['type'] == 'choice'),
        'subCount': sum(1 for q in practice if q['type'] == 'subjective'),
    }, practice


def parse_paper(flow, meta):
    """解析真题专练 / 模块检测，返回 paper dict + questions"""
    topic = meta['topic']
    qs = parse_exercise(flow, meta['paper_key'], meta['title'], topic, meta['source'], start_no=1, score_ranges=meta.get('score_ranges'), id_prefix=meta['paper_key'])
    for q in qs:
        if q['type'] == 'subjective':
            q['id'] = '%s-s%02d' % (meta['paper_key'], q['no'])
            q['head'] = q.get('head') or ''
        # 模块检测逐题判定专题
        if meta.get('per_q_topic'):
            blob = (q.get('stem', '') + ' ' + ' '.join(x.get('text', '') for x in q.get('material', []) if x.get('type') == 'text') + ' ' + ' '.join(s.get('stem', '') for s in q.get('subs', [])))
            q['topic'] = classify_topic(blob, topic)
            q['topicName'] = TOPIC_NAME.get(q['topic'], '')
    choice = [q for q in qs if q['type'] == 'choice']
    subj = [q for q in qs if q['type'] == 'subjective']
    return {
        'key': meta['paper_key'],
        'title': meta['title'],
        'kind': meta['kind'],
        'part': meta['part'],
        'partName': PART_NAME.get(meta['part'], ''),
        'chapter': meta['chapter'],
        'chapterTitle': meta['chapterTitle'],
        'topic': topic,
        'topicName': TOPIC_NAME.get(topic, ''),
        'choiceCount': len(choice),
        'subCount': len(subj),
        'minutes': meta.get('minutes', 40),
        'source': meta['source'],
    }, qs


def classify(fname):
    base = fname[:-5]
    m = re.match(r'^第([一二三四])部分[\s　]*(.*)$', base)
    if not m:
        return None
    part = m.group(1)
    rest = m.group(2)
    # 课时
    lm = re.match(r'^(?:第([一二三四五六七八九十]+)章)?[\s　]*(?:第(\d+)讲)?[\s　]*课时(\d+)[\s　]+(.+)$', rest)
    if lm:
        chap = lm.group(1) or ''
        chap_no = CN.index(chap) + 1 if chap and chap in CN else 0
        return {
            'kind': 'lesson', 'part': part, 'chapter': ('第%s章' % chap) if chap else '',
            'chapterTitle': '', 'no': int(lm.group(3)), 'title': lm.group(4).strip(),
        }
    zm = re.match(r'^(?:第([一二三四五六七八九十]+)章)?[\s　]*真题专练(\d+)$', rest)
    if zm:
        chap = zm.group(1) or ''
        return {'kind': 'zhuanti', 'part': part, 'chapter': ('第%s章' % chap) if chap else '', 'chapterTitle': '', 'no': int(zm.group(2)), 'title': '真题专练' + zm.group(2)}
    mm = re.match(r'^模块检测([一二三四])[\s　]*(.*)$', rest)
    if mm:
        return {'kind': 'module', 'part': part, 'chapter': '', 'chapterTitle': '', 'no': mm.group(1), 'title': '模块检测' + mm.group(1) + ('　' + mm.group(2).strip() if mm.group(2).strip() else '')}
    return None


def parse_score_ranges(texts):
    """从 '(选择题1～9题，每小题8分，共72分)' 提取 [(a,b,score)]"""
    out = []
    for t in texts:
        if '选择题' not in t and '非选择题' not in t and '每小题' not in t:
            continue
        for m in re.finditer(r'(\d{1,2})\s*[～~\-—]\s*(\d{1,2})\s*题[，,]?\s*每小题\s*(\d+)\s*分', t):
            out.append((int(m.group(1)), int(m.group(2)), int(m.group(3))))
        for m in re.finditer(r'每小题\s*(\d+)\s*分', t):
            pass
    return out


def main():
    files = sorted([f for f in os.listdir(SRC) if f.endswith('.docx')])
    sel = []
    for f in files:
        if re.search(r'课时(5|6|4[5-9]|[5-7][0-9])　', f) or re.search(r'真题专练(1[3-9]|2[0-3])\.docx', f) or re.search(r'模块检测[二三四]', f):
            sel.append(f)
    print('selected', len(sel))
    lessons, papers, all_qs = [], [], []
    errors = []
    for f in sel:
        meta = classify(f)
        if not meta:
            print('skip', f); continue
        try:
            if meta['kind'] == 'lesson':
                key = 'L%d' % meta['no']
                flow = read_flow(os.path.join(SRC, f), key)
                meta.update({
                    'key': key, 'paper_key': 'bbg-' + key,
                    'paper_title': '课时%d %s · 课时精练' % (meta['no'], meta['title']),
                    'topic': LESSON_TOPIC.get(meta['no'], 'T7'),
                    'source': '大一轮·课时%d' % meta['no'],
                })
                # 分数
                sc = []
                for it in flow:
                    if it['t'] == 'p': sc.extend(parse_score_ranges([it['text']]))
                meta['score_ranges'] = sc
                lesson, qs = parse_lesson(flow, meta)
                lessons.append(lesson)
                all_qs.extend(qs)
                papers.append({
                    'key': 'bbg-' + key, 'title': meta['paper_title'], 'kind': 'lesson',
                    'part': meta['part'], 'partName': PART_NAME.get(meta['part'], ''),
                    'chapter': meta['chapter'], 'chapterTitle': '',
                    'topic': meta['topic'], 'topicName': TOPIC_NAME.get(meta['topic'], ''),
                    'choiceCount': lesson['choiceCount'], 'subCount': lesson['subCount'],
                    'minutes': 25, 'source': meta['source'], 'lessonId': key,
                })
                print('lesson', key, meta['title'], 'sections', len(lesson['sections']), 'qs', len(qs), 'choice', lesson['choiceCount'], 'sub', lesson['subCount'])
            elif meta['kind'] == 'zhuanti':
                key = 'ZT%d' % meta['no']
                flow = read_flow(os.path.join(SRC, f), key)
                meta.update({
                    'key': key, 'paper_key': 'bbg-' + key, 'title': meta['title'],
                    'topic': ZT_TOPIC.get(meta['no'], 'T7'),
                    'source': '大一轮·真题专练%d' % meta['no'],
                })
                sc = []
                for it in flow:
                    if it['t'] == 'p': sc.extend(parse_score_ranges([it['text']]))
                meta['score_ranges'] = sc
                paper, qs = parse_paper(flow, meta)
                papers.append(paper)
                all_qs.extend(qs)
                print('zhuanti', key, 'qs', len(qs), 'choice', paper['choiceCount'], 'sub', paper['subCount'])
            else:
                key = 'M%d' % (CN.index(meta['no']) + 1)
                flow = read_flow(os.path.join(SRC, f), key)
                meta.update({
                    'key': key, 'paper_key': 'bbg-' + key, 'title': meta['title'],
                    'topic': MODULE_TOPIC.get(meta['no'], 'T10'),
                    'source': '大一轮·' + meta['title'],
                    'per_q_topic': True,
                })
                sc = []
                for it in flow:
                    if it['t'] == 'p': sc.extend(parse_score_ranges([it['text']]))
                meta['score_ranges'] = sc
                paper, qs = parse_paper(flow, meta)
                papers.append(paper)
                all_qs.extend(qs)
                print('module', key, meta['title'], 'qs', len(qs), 'choice', paper['choiceCount'], 'sub', paper['subCount'])
        except Exception as e:
            import traceback
            errors.append((f, str(e)))
            print('ERROR', f, e)
            traceback.print_exc()

    # 统计
    print('lessons', len(lessons), 'papers', len(papers), 'questions', len(all_qs))
    print('choice', sum(1 for q in all_qs if q['type'] == 'choice'), 'subj', sum(1 for q in all_qs if q['type'] == 'subjective'))
    miss_ans = [q['id'] for q in all_qs if q['type'] == 'choice' and not q.get('answer')]
    print('choice missing answer', len(miss_ans), miss_ans[:20])
    miss_opt = [q['id'] for q in all_qs if q['type'] == 'choice' and len([o for o in q.get('options', []) if o]) < 4]
    print('choice options<4', len(miss_opt), miss_opt[:20])
    subj_no_subs = [q['id'] for q in all_qs if q['type'] == 'subjective' and not q.get('subs')]
    print('subj no subs', len(subj_no_subs), subj_no_subs[:10])
    print('errors', len(errors))

    with open(os.path.join(OUT_DATA, 'lessons.json'), 'w', encoding='utf-8') as f:
        json.dump(lessons, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DATA, 'papers.json'), 'w', encoding='utf-8') as f:
        json.dump(papers, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DATA, 'questions.json'), 'w', encoding='utf-8') as f:
        json.dump(all_qs, f, ensure_ascii=False, indent=1)
    print('saved to', OUT_DATA)


if __name__ == '__main__':
    main()

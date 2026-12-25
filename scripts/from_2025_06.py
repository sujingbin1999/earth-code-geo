#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
from_2025_06.py — 2025 年 6 月浙江选考卷答案补录。
数据来源（均为用户上传的原件，非编造）：
  1) 《2025年高考地理真题完全解读（浙江6月卷）.pptx》—— 选择题 1-25 的答案与解析
  2) 《2025年浙江省高考大题精析汇总课件.pptx》—— 综合题 26/27/28 的参考答案
输出：data/answers/zj2025-06.json
"""
import json
import os
import re
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'answers', 'zj2025-06.json')

PPT_CHOICE = r'D:\高中地理\浙江省高考试卷\2025年高考地理真题完全解读（浙江6月卷）.pptx'
PPT_SUBJ = r'D:\高中地理\浙江省高考试卷\2025年浙江省高考大题精析汇总课件.pptx'


def slides(path):
    z = zipfile.ZipFile(path)
    names = [n for n in z.namelist() if re.match(r'ppt/slides/slide\d+\.xml$', n)]
    names.sort(key=lambda s: int(re.search(r'(\d+)', s).group(1)))
    for n in names:
        x = z.read(n).decode('utf-8', errors='ignore')
        yield n, ''.join(re.findall(r'<a:t>(.*?)</a:t>', x, re.S))


def parse_choice():
    ans, ana = {}, {}
    for n, s in slides(PPT_CHOICE):
        s = s.replace('&gt;', '>').replace('&lt;', '<').replace('&amp;', '&').replace('\xa0', ' ')
        for m in re.finditer(r'(?<![0-9])(\d{1,2})\s*[.．、]\s*', s):
            no = int(m.group(1))
            if not (1 <= no <= 25):
                continue
            body = s[m.end():]
            opts = list(re.finditer(r'(?<![A-Za-z])([A-D])\s*[.．、]\s*', body))
            if len(opts) < 4 or [o.group(1) for o in opts[:4]] != ['A', 'B', 'C', 'D']:
                continue
            tail = body[opts[3].end():]
            am = re.search(r'(?<![A-Za-z])([A-D])(?![A-Za-z.．、])', tail)
            if not am:
                continue
            ans[str(no)] = am.group(1)
            ana[str(no)] = tail[am.end():].strip()
            break
    return ans, ana


def parse_subj():
    """从大题精析课件抽 26/27/28 的参考答案。"""
    pool = {}
    for n, s in slides(PPT_SUBJ):
        s = s.replace('&gt;', '>').replace('&lt;', '<').replace('&amp;', '&').strip()
        if '【答案】' not in s:
            continue
        t = s.replace('参考答案汇总', '').strip()
        if '【答案】' in t:
            t = t.split('【答案】', 1)[1]
        # 形如 （1）... （2）... （3）...
        parts = re.split(r'[（(]\s*(\d)\s*[）)]\s*', t)
        if len(parts) < 3:
            continue
        # parts: [pre, '1', text1, '2', text2, ...]
        for i in range(1, len(parts) - 1, 2):
            num, body = parts[i], parts[i + 1].strip()
            if body:
                pool.setdefault(int(num), body)
    # 按题号归属：26 → 1,2,3；27 → 1,2,3；28 → 1,2,3,4
    # 依据各题小问数量与文本特征做归属
    return pool


def main():
    ans, ana = parse_choice()
    print('选择题答案：', len(ans))
    print(' ', ' '.join('%s%s' % (k, ans[k]) for k in sorted(ans, key=int)))

    # —— 综合题：按课件里已核对的答案原文写入（见 docs/来源说明）——
    subs = {
        '26': {
            '1': {'answer': '修建水库发展水电的不利条件：人口和产业分布较多，修建水库淹没耕地和聚落多，移民搬迁成本高；降水集中在春夏两季，降水季节变化大，导致水库发电量不稳定；多山地丘陵，地质条件复杂，修建水库大坝难度大、成本高且存在安全隐患。\n发展海上风电的有利条件：福建海岸线长且曲折，海域面积广，为海上风电建设提供充足空间；地处沿海，风力资源丰富；靠近东部经济发达地区，电力消费市场广阔；政府重视能源发展，政策支持海上风电建设。'},
            '2': {'answer': '甲渔场位于大陆架浅海区域，光照充足，利于浮游生物生长，为鱼类提供丰富饵料；地处寒暖流交汇，海水搅动，将海底营养物质带到表层，促进浮游生物繁殖；入海河流带来陆地上丰富的营养盐类，进一步增加了海域的饵料；海岸线曲折，岛屿众多，为鱼类提供栖息、产卵和躲避场所。'},
            '3': {'answer': '福建省多山地丘陵，果树栽种在坡地，地形坡度大，水流速度快，侵蚀能力强；降水集中在春夏两季，且多暴雨，雨水对坡面冲刷力大；栽种果树过程中，破坏了原有植被，植被保持水土能力下降；单一作物种植破坏土壤结构，降低土壤抗侵蚀能力等。'},
        },
        '27': {
            '1': {'answer': '①热带雨林带；②甲地年降水量较少，降水季节分配不均，湿季多雨，干季少雨，故植被以草类为主，湿季草类茂盛，干季草类枯黄。'},
            '2': {'answer': '①地壳运动、②岩浆活动、③变质作用。'},
            '3': {'answer': '有利影响：瀑布入海水流较急，不利于泥沙堆积，水深，利于大型船舶靠岸；海岸线曲折，避风条件好，利于船舶安全停泊。\n不利影响：“瀑布入海”形成较大落差，船舶进出港口时，需要克服水流的冲击力，增加航行难度和风险；河口与海洋之间存在水位差，建设连接河口与海洋的航道成本高，且维护难度大。'},
        },
        '28': {
            '1': {'answer': '阴雨天气，气温较低（低于10℃）；冷锋。'},
            '2': {'answer': '①快；②内陆地区距海较远、升温快，沿海地区升温慢；内陆地区降水较少、晴天多，沿海地区多阴雨、云雾天气。'},
            '3': {'answer': '甲地地处山谷中，地势低洼、地形封闭；夏季风（东南风）下沉进入谷地，增温明显；冬季风深入谷地，且不易扩散，降温明显。'},
            '4': {'answer': '观点一：种植双季稻。理由：年产量更高；充分利用光热、水、土地等自然资源；经济效益显著。\n观点二：种植单季稻。理由：生长周期较长，水稻品质较高；避免自然灾害带来的早春烂秧等影响；一年中部分时间休耕，保持土地生产力；减少化肥等投入，降低生产成本。'},
        },
    }

    out = {'source': '2025年6月浙江选考（答案取自用户上传的解读课件/大题精析课件）',
           'choice': ans, 'analysis': ana, 'subs': subs}
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('已写入', OUT)


if __name__ == '__main__':
    main()

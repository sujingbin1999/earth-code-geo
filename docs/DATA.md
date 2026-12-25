# 数据字典与格式

所有数据均为 UTF-8（无 BOM）JSON。公开内容数据随仓库提供；运行时数据（用户、进度、激活码、真实名单）不入库。

## 1. `data/bank.json`

```jsonc
{
  "builtAt": "2026-12-25",
  "topics": [
    { "code": "T1", "name": "地球运动与宇宙环境" }
    // … T2—T11，共 11 个专题
  ],
  "papers": [
    { "key": "zj2022-06", "title": "2022年6月浙江选考", "choiceCount": 25, "subCount": 4, "minutes": 40 }
    // 9 套浙江选考整卷
  ],
  "questions": [
    {
      "id": "zj2022-06-c01",        // 唯一 id：<paper>-c<题号>
      "paper": "zj2022-06",
      "paperTitle": "2022年6月浙江选考",
      "no": 1,                       // 卷内题号（判分与交卷 answers 的键）
      "type": "choice",
      "score": 2,
      "stem": "下列四幅照片，属于此次拍摄的是",
      "options": ["①", "②", "③", "④"],
      "optionImages": [],            // 选项配图（可选）
      "optionFigure": null,          // 选项图为组合图时的元信息（可选）
      "answer": "B",                 // 仅服务端使用，不下发
      "analysis": "……",              // 解析，仅作答/交卷后返回
      "images": ["/img/exams/zj2022-06/01.png"],
      "material": [ { "type": "text", "text": "……" } ],
      "tables": [],
      "group": null,
      "topic": "T4",
      "topicName": "岩石圈与地表形态",
      "tags": ["……"]
    }
    // 共 225 道选择
  ],
  "subjectives": [
    {
      "id": "zj2022-06-s26",
      "paper": "zj2022-06",
      "paperTitle": "2022年6月浙江选考",
      "no": 26,
      "type": "subjective",
      "score": 10,
      "head": "阅读材料，完成下列问题。(10分)",
      "material": [ { "type": "text", "text": "……" } ],
      "images": ["/img/exams/zj2022-06/16.png"],
      "tables": [],
      "subs": [
        {
          "no": 1,
          "stem": "……(3分)",
          "answer": "泰国境内河网密集,平原面积大",   // 参考答案，仅服务端使用
          "analysis": "……",                         // 解析
          "rubric": null,
          "pitfall": null,
          "score": 3,
          "topic": "T8",
          "tags": ["单产", "耕地"]
        }
      ]
    }
    // 共 28 道综合题
  ]
}
```

- `topic` 决定题目归属专题；`data/topic_overrides.json` 可在构建阶段覆盖归属；
- `answer` 必须为 `A/B/C/D`（验收 9b 检查 621 道选择全部合法）；
- 综合题每个小问都必须有非空 `answer`（验收 9b 检查 258 个小问）。

## 2. `data/knowledge.json`

按专题代码索引的知识卡，用于「一轮织网」专题页：

```jsonc
{
  "T1": {
    "name": "地球运动与宇宙环境",
    "core": ["核心结论 1", "核心结论 2", "……"],
    "traps": ["易错点 1", "……"],
    "method": ["方法 1", "……"],
    "links": ["关联专题或课时", "……"]
  }
  // T1—T11
}
```

## 3. `data/bbg/`

| 文件 | 内容 |
|---|---|
| `lessons.json` | 36 个课时：`id`（`L5`…`L78`）、`no`、`title`、`part/partName`、`chapter/chapterTitle`、`standard`、`goals[]`、`topic/topicName`、`source`、`sections[]`（`{title, blocks:[{t:'p'|'tbl'|'img'|…, …}]}`）、`choiceCount`、`subCount` |
| `questions.json` | 448 题：396 道选择（`id: bbg-<lessonId>-c<no>`、`paper: bbg-<lessonId>`）+ 52 道综合（`id: bbg-<lessonId>-s<no>`，含 `subs[]`） |
| `papers.json` | 50 套试卷元信息：`key`、`title`、`kind`（`lesson` / `zhuanti` / `zhengti`）、`lessonId`、`topic`、`choiceCount`、`subCount`、`minutes` |

服务端启动时把 `bbg/questions.json` 中的综合题映射为与真题综合题一致的结构（`head` 取 `s.head || s.stem`），并给 `paper` 形如 `bbg-L5` 的题目补 `lesson` 字段。

## 4. `data/papers/`、`data/raw/`、`data/answers/`

按试卷 key 存放的中间产物，供数据重建脚本使用，不参与运行时：

| 目录 | 内容 |
|---|---|
| `papers/<key>.json` | 结构化后的整卷（题目、材料、配图、专题） |
| `raw/<key>.json` | 从原卷抽取的原始文本与图片位置 |
| `answers/<key>.json` | 答案与解析（部分年份） |

## 5. 运行时数据（不入库）

### 5.1 学生名单（`GEO_ROSTER` / `data/private/roster.json`）

```jsonc
{
  "classes": {
    "高一(1)班": [["20260101", "张三"], ["20260102", "李四"]],
    "高一(2)班": [["20260201", "周九"]]
  }
}
```

兼容写法：顶层直接是班级对象；或学生用 `{"sid":"20260101","name":"张三","cls":"高一(1)班"}`。

### 5.2 `data/users.json`

```jsonc
{
  "users": [
    {
      "id": "20260101",        // = 学号
      "sid": "20260101",
      "name": "张三",
      "cls": "高一(1)班",
      "plan": "free",           // free | pro
      "planUntil": 0,           // 毫秒时间戳；pro 到期后 planOf() 自动回落 free
      "createdAt": 1797692283798
    }
  ]
}
```

### 5.3 `data/progress/<学号>.json`

```jsonc
{
  "q": {
    "zj2022-06-c01": {
      "S": 1.2, "D": 5.2, "last": 1797692291679, "due": 1797726851679,
      "reps": 1, "lapses": 0,
      "lastCorrect": true, "lastChoice": "B", "errTag": "概念不清"
    }
  },
  "subs": {
    "zj2022-06-s26#1": { "last": 1797692291679, "score": 1.5, "full": 3, "hits": 1, "total": 2 }
  },
  "day": { "date": "2026-12-25", "count": 12, "subj": 1 },
  "log": [
    { "t": 1797692291679, "qid": "zj2022-06-c01", "topic": "T4", "lesson": null, "correct": true, "ms": 5000, "confident": true }
  ],
  "exam": {
    "zj2022-06": { "at": 1797692291679, "score": 55, "total": 55, "ms": 123456 }
  },
  "lessons": { "L5": 1797692291679 }
}
```

- `log` 超过 4000 条时裁剪为最近 3000 条；
- `day.date` 与服务器本地日期不一致时自动清零计数。

### 5.4 `data/codes.json`

```jsonc
{
  "JW-XXXX-XXXX": { "days": 180, "createdAt": 1797692208170, "usedBy": null, "usedAt": null }
}
```

`usedBy` 为兑换用户的学号；生成命令：`node scripts/gen_codes.js 180 5`（`GEO_DATA_DIR` 生效）。

## 6. 图片资源约定

- 真题配图：`public/img/exams/<paper>/<nn>.png`，数据中写作 `/img/exams/...`；
- 课时配图：`public/img/bbg/<lessonId>/<nn>.png`，数据中写作 `/img/bbg/...`；
- 所有题目、材料、选项、课时 `sections` 中引用的图片都会被验收脚本 9a 扫描并检查存在性（当前 643 张，0 缺失）；
- 新增题目时，请把图片放入对应目录，并保持路径以 `/img/` 开头。

## 7. 数据构建脚本（`scripts/`）

| 脚本 | 用途 |
|---|---|
| `build_bank.py` | 汇总 `papers/`、`answers/`、`topic_overrides.json` 生成 `bank.json` |
| `parse_papers.py` / `parse_answers.py` | 解析真题原卷与答案 |
| `from_2025_06.py` | 2025-06 起新结构试卷的专用解析 |
| `extract_bbg.py` / `optimize_bbg_images.py` / `trim_bmp.py` | 从教师用书抽取课时、题目与图片并压缩 |
| `extract_docx.py` / `convert_meta.py` | 从 docx 提取文本与元信息 |
| `gen_codes.js` | 生成激活码（运行时工具，Node） |
| `verify_earthcode.js` | 验收脚本（Node） |

Python 脚本是整理数据时的参考工具，依赖原始资料（教师用书 PDF/Word、真题原卷）与本机 Python 环境，不是运行本项目的必要条件。

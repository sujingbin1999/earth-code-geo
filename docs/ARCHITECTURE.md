# 架构说明

## 1. 总览

「地球密码」是一个**单进程、零依赖**的 Node.js 应用：一个 `server.js` 同时承担静态资源服务与 JSON API，前端是无构建步骤的原生 JS 单页（hash 路由）。

```text
浏览器（public/index.html + app.js + styles.css）
        │  fetch /api/*（Cookie: sid）
        ▼
server.js（node:http）
  ├─ 路由分发：/api/* → handleApi()；其余 → serveStatic()
  ├─ 启动时一次性加载 data/ 下全部题库与讲义到内存
  ├─ 会话：Map<sessionId, uid>（进程内存）
  ├─ 用户与进度：data/users.json + data/progress/<学号>.json
  ├─ 激活码：data/codes.json
  └─ 静态资源：public/（含 img/bbg、img/exams）
```

没有数据库、没有 npm 依赖、没有构建产物；所有状态都是 JSON 文件，备份 = 打包 `GEO_DATA_DIR`。

## 2. server.js 结构

| 区块 | 位置（约） | 职责 |
|---|---|---|
| 常量与数据加载 | 1—48 | `PORT/HOST/GEO_DATA_DIR`；读取 `bank.json`、`knowledge.json`、`bbg/*.json`；合并出 `ALLQ`（621 选择）、`ALLS`（80 综合）、`ALLP`（59 套试卷） |
| 名单加载 | 50—110 | `GEO_ROSTER` → `data/private/roster.json` → `data/roster.json` → `roster.json` → `roster.example.json`；兼容数组与对象两种班级写法；`checkRoster()` 精确匹配学号与姓名 |
| 用户与进度 | 112—139 | 首次运行自动创建 `users.json` 与 `progress/`；`loadProg()` 返回默认结构并合并磁盘内容 |
| 订阅与激活码 | 140—166 | `PLANS`（free/pro）；`planOf()` 到期自动回落 free；`codes.json` 读写 |
| 间隔重复 | 168—190 | `srsInit()` / `srsReview()`：简化 FSRS，按 `grade` 更新 `S`、`D`、`due`、`reps`、`lapses` |
| 工具函数 | 192—225 | `json()`、`readBody()`、`sanitizeQ()` / `sanitizeSub()`（**剥离答案**）、`splitPoints()`（按要点切分参考答案） |
| 会话 | 227—245 | 24 字节十六进制 `sid`，`HttpOnly; SameSite=Lax; Max-Age=30d` Cookie |
| 业务计算 | 247—357 | `topicStats()`、`lessonStats()`、`pickPractice()`、`recordAnswer()`、`streakOf()`、`nextLessonOf()`、`recommendPaper()` |
| 路由与 API | 359—745 | 见 README「接口一览」；`/api/auth/*`、`/api/health` 之外统一先校验登录 |
| 静态服务 | 747—776 | `decodeURIComponent` 容错 → `path.resolve` 规范化 → 前缀校验防目录穿越 → 无扩展名路由回退 `index.html` → 缺失资源 404 → `X-Content-Type-Options: nosniff` |
| 启动 | 778—780 | `listen(PORT, HOST)` 并打印题量、课时、试卷、名单人数 |

## 3. 关键流程

### 3.1 登录

1. `POST /api/auth/login {sid, name}` → `checkRoster()` 校验学号存在且姓名一致；
2. 首次登录写入 `data/users.json`（`plan: 'free'`），已存在则同步名单中的姓名/班级；
3. 生成随机 `sid`，`sessions.set(sid, 用户id)`，写 Cookie；
4. 之后每个请求 `uidFromReq()` 取 Cookie → `sessions.get()` → 查用户 → `planOf()` 算套餐与限额。

### 3.2 作答与复习调度

1. `GET /api/practice` 从 `ALLQ` 中按 `topic` 或 `lesson` 过滤，排序 `已到期 → 新题 → 其余`，取前 N 题并用 `sanitizeQ()` 下发（不含 `answer/analysis`）；
2. `POST /api/answer {qid, choice, confident, ms}`：
   - 判分 `correct = q.answer === choice`；
   - 映射 `grade`（1 错 / 2 对但不自信 / 3 对且自信 / 4 对且 8 秒内）；
   - `srsReview()` 更新 `S/D/due/reps/lapses`，写入 `prog.q[qid]`，追加 `prog.log`（最多保留 4000 条，超出裁到 3000）；
   - `prog.day.count += 1`，落盘 `progress/<uid>.json`；
   - 返回 `correct / answer / analysis / state / nextDueDays / left`。

### 3.3 组卷与判分

- `GET /api/exam?paper=key`：先查 `ALLP`，免费版仅允许 `FREE_PAPERS`（`zj2022-06`、`bbg-ZT13`）；下发整卷题目（无答案）；
- `POST /api/exam/submit`：服务端按 `paper` 重新取题，按 `answers[String(no)]` 判分；有作答的题同步写入复习队列；结果写入 `prog.exam[paper]`，返回逐题 `detail`（含答案与解析）。

### 3.4 综合题自评

- `GET /api/subjective` 下发 `sanitizeSub()` 后的小问（只有题号、题干、分值、专题）；
- `POST /api/subjective/check` 用 `splitPoints()` 把参考答案切成要点：
  - 未传 `hits`：只返回要点数量与满分，用于前端渲染自评勾选清单，**不计入每日额度**；
  - 传 `hits`：按 `得分 = 满分 × 勾选要点数 / 要点总数` 计分，返回参考答案、解析、审题与易错点，`prog.day.subj += 1`。

### 3.5 免费限额

`limits = PLANS[planOf(user)]`，在每次请求开始时计算：

| 限额 | 生效位置 |
|---|---|
| `dailyQuestions`（12） | `/api/practice`、`/api/adaptive` 检查 `left = daily - prog.day.count`，`/api/answer` 扣减 |
| `topics`（T1—T3） | `/api/practice`、`/api/subjective` 返回 `402 LOCKED_TOPIC`；`/api/meta`、`/api/lessons` 标 `locked` |
| `subjPerDay`（1） | `/api/subjective/check` 带 `hits` 时校验 |
| `exams` / `FREE_PAPERS` | `/api/exam` 返回 `402 LOCKED_PAPER`；`/api/meta` 标 `locked` |

每日计数按服务器本地日期 `today()` 在 `ensureDay()` 中自动重置。

## 4. 前端（public/）

- `index.html`：顶栏 + `#view` 容器，加载 `/styles.css` 与 `/app.js`，**无任何外链**；
- `app.js`：hash 路由 `#/`（今日）、`#/lessons`（课时精学）、`#/weave`（一轮织网）、`#/sprint`（考前特训）、`#/report`（诊断报告）、`#/plan`（订阅）；统一 `api()` 封装处理 `401` 回登录、`402` 提示限额；
- `styles.css`：莫兰迪浅色主题，响应式（手机 / 平板 / 桌面）。

## 5. 存储布局

| 路径 | 是否入库 | 说明 |
|---|---|---|
| `data/bank.json`、`data/knowledge.json`、`data/topic_overrides.json`、`data/bbg/`、`data/papers/`、`data/raw/`、`data/answers/` | 是 | 公开内容数据（约 2.4 MB） |
| `data/private/roster.example.json` | 是 | 示例名单（8 个虚拟学生） |
| `data/private/roster.json` | 否 | 真实名单（`GEO_ROSTER` 可指向外部路径） |
| `data/users.json` | 否 | 学生账号、套餐、到期时间；首次启动自动创建 |
| `data/progress/<学号>.json` | 否 | 学习进度：`q / subs / day / log / exam / lessons` |
| `data/codes.json` | 否 | 激活码表；`node scripts/gen_codes.js` 生成 |
| `public/img/` | 是 | 643 张被引用图片（共 650 个文件，约 63 MB） |

## 6. 安全设计

| 面 | 措施 |
|---|---|
| 身份 | 学号 + 姓名必须同时匹配名单；无邮箱注册入口；登录错误信息区分「学号不在名单」与「姓名不一致」便于学生自查 |
| 会话 | 随机 128 位 `sid`，`HttpOnly` + `SameSite=Lax`，登出即删；重启后内存会话清空 |
| 答案保护 | `sanitizeQ()` / `sanitizeSub()` 白名单字段；练习、自适应、到期、考试、综合题接口均不下发 `answer` / `analysis`；判分只在服务端 |
| 路径安全 | 静态资源 `path.resolve` 后做 `PUBLIC + path.sep` 前缀校验；非法编码返回 400；缺失资源 404；`nosniff` |
| 数据隔离 | 学生只能读写自己的 `progress/<uid>.json`（`uid` 来自服务端会话，不信任请求参数）；激活码绑定账号 |
| 隐私 | 真实名单、用户表、进度、激活码均不入库；`.gitignore` + 验收脚本双重检查 |
| 输入约束 | 请求体上限 2 MB；`errTag` 截断 20 字；选项只接受 `A/B/C/D`；`limit` 上限 20/16/30/5 |

## 7. 已知边界

- 会话存内存，重启需重新登录；不支持多实例共享会话。
- 进度写入是同步 `writeFileSync`，单进程低并发课堂场景足够；不适合高并发公网服务。
- 没有教师端/管理端页面：激活码用命令行脚本生成；名单直接编辑 JSON；学习数据直接读取 `progress/` 或扩展接口。
- 名单是课堂轻量身份，不防学生之间互相冒用学号姓名。

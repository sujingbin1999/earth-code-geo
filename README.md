# 地球密码

> 高中地理 · 一轮复习与考前特训 · 独立 Web 应用
> **36 课时精讲 · 621 道选择 + 80 道综合（258 小问）· 9 套浙江选考真题 + 50 套课时/模块卷 · FSRS 间隔复习 · 薄弱专题诊断 · 学号名单制登录**

[![Node](https://img.shields.io/badge/node-%E2%89%A520-3c873a)](https://nodejs.org/)
[![deps](https://img.shields.io/badge/dependencies-0-brightgreen)](#)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![tests](https://img.shields.io/badge/tests-88%20passed-success)](#测试)

一个**零第三方依赖**的 Node.js 小应用：学生用学号 + 姓名登录 → 按「课时精学 / 一轮织网 / 考前特训」三条路径学习 → 每题作答后按 FSRS 简化算法安排下次复习 → 诊断报告定位薄弱专题与错因 → 免费版每日限额，激活码开通专业版。

> 本项目原为「地球密码 2.0」线上应用，现整理为可独立部署、可公开托管的 GitHub 仓库。

## 在线体验

> **无需安装，点开即玩**：[打开在线演示](https://wbapp-yj8cm5uwwgfq7hwawuuyvw.app.workbuddy.cc/?sharecode=ODBAJLL33J)
>
> **免登录，点开即用**：在线演示以独立访客身份免登录进入，**不含任何真实学生信息**。所有课时、专题、试卷与诊断功能全部免费开放；访客进度只存在临时会话中，**刷新或关闭页面即清零、不落盘**。需要长期保存进度与跨设备学习时，在「专业版」页凭激活码开通云端存档。
>
> 自己部署时默认仍是「学号 + 姓名」名单制登录；仅在线演示以 `DEMO_MODE=1 node server.js` 启动才开启免登录。

---

## 目录

- [功能](#功能)
- [内容规模](#内容规模)
- [快速开始](#快速开始)
- [环境变量](#环境变量)
- [学生名单与登录](#学生名单与登录)
- [免费版与专业版](#免费版与专业版)
- [间隔复习与掌握度](#间隔复习与掌握度)
- [目录结构](#目录结构)
- [接口一览](#接口一览)
- [测试](#测试)
- [部署](#部署)
- [数据与隐私](#数据与隐私)
- [相关项目](#相关项目)
- [许可](#许可)

---

## 功能

| 模块 | 说明 |
|---|---|
| 今日 | 待复习数、连续学习天数、下一步推荐课时与推荐试卷、弱项专题 |
| 课时精学 | 36 个课时（大一轮教师用书）：知识框架、讲义正文、配图、课时精练（选择 + 综合） |
| 一轮织网 | 11 个专题（T1—T11）知识卡 + 真题/课时题混排练习 + 综合题自评 |
| 考前特训 | 9 套浙江选考整卷 + 50 套课时/模块卷；限时作答、自动判分、逐题解析 |
| 诊断报告 | 专题掌握度、弱项课时、错因标签分布、正确率、平均用时、慢错/快错/蒙对统计 |
| 订阅 | 免费版限额；激活码（`data/codes.json`）兑换专业版；`scripts/gen_codes.js` 批量生成 |
| 自适应练习 | `/api/adaptive` 按「到期复习 → 薄弱专题 → 新题」优先级组题 |
| 答案保护 | 所有题目接口只下发题干与选项，`answer` / `analysis` 仅在作答或交卷后返回 |
| 离线可用 | 前端零外链（无 CDN、无统计脚本），内网/断网环境可完整使用 |
| 零依赖 | 服务端仅用 Node 内置模块（`http` / `fs` / `path` / `crypto`），无需 `npm install` |

## 内容规模

| 数据 | 数量 | 位置 |
|---|---|---|
| 专题 | 11 个（T1 地球运动与宇宙环境 … T11 资源、环境与国家安全） | `data/bank.json` → `topics` |
| 浙江选考真题 | 9 套（2022-06 至 2026-06），225 道选择 + 28 道综合 | `data/bank.json`、`data/papers/`、`data/raw/`、`data/answers/` |
| 大一轮 | 36 课时讲义，396 道选择 + 52 道综合 | `data/bbg/lessons.json`、`questions.json`、`papers.json` |
| 题目合计 | **621 道选择 + 80 道综合（258 小问）** | 服务端启动时合并 |
| 试卷合计 | **59 套**（9 套整卷 + 50 套课时/模块卷） | `ALLP` |
| 配图 | 643 张引用图片，全部随仓库提供 | `public/img/bbg/`、`public/img/exams/` |

## 快速开始

要求：**Node.js ≥ 20**（推荐 22），零依赖，无需 `npm install`。

```bash
git clone <你的仓库地址> earth-code-geo
cd earth-code-geo

# 仓库里只有示例名单，可直接先体验：
#   学号 20260101 / 姓名 张三（高一(1)班）
node server.js
# 打开 http://127.0.0.1:8310
```

正式使用前，把示例名单换成真实名单：

```bash
cp data/private/roster.example.json data/private/roster.json
# 编辑 data/private/roster.json：{"classes":{"高一(1)班":[["学号","姓名"], ...]}}
```

`data/private/roster.json` 已列入 `.gitignore`，不会被提交。若找不到主名单，服务会回退到 `data/private/roster.example.json` 并在启动日志中警告 `当前使用示例名单`；此时 `/api/health` 的 `rosterExample` 为 `true`，便于部署后核对。

## 环境变量

项目**不自动读取 `.env`**，请用 `export` / `set` 或进程管理器注入；`.env.example` 可作清单。

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8310` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址；仅本机可设 `127.0.0.1` |
| `GEO_DATA_DIR` | `./data` | 数据目录（`bank.json`、`bbg/`、`users.json`、`progress/` 等都在其下） |
| `GEO_ROSTER` | `data/private/roster.json` | 主名单路径；找不到时依次回退 `data/roster.json`、`roster.json`、`data/private/roster.example.json` |

补充名单：`data/private/roster_extra.json` 或 `data/roster_extra.json`（存在即合并）。

## 学生名单与登录

- 登录方式：**学号 + 姓名**，两项都必须与名单完全一致；不支持邮箱注册（`/api/auth/register` 固定返回 403）。
- 名单格式兼容两种写法：

```json
{ "classes": { "高一(1)班": [["20260101", "张三"], ["20260102", "李四"]] } }
```
```json
{ "高一(1)班": [{ "sid": "20260101", "name": "张三" }] }
```

- 登录成功后写入 `HttpOnly; SameSite=Lax` 的 `sid` Cookie；会话保存在服务端内存，**重启服务后需要重新登录**（学习进度已落盘，不受影响）。
- 首次登录自动在 `data/users.json` 建档，学习进度写入 `data/progress/<学号>.json`。
- 学号会做全角/半角空白清理，但不做模糊匹配；姓名必须完全一致。

## 免费版与专业版

### 在线演示模式（`DEMO_MODE=1`）：功能全免费体验，云端保存进度收费

| 权益 | 免费体验版 | 专业版 |
|---|---|---|
| 全部 36 课时 / 11 专题 / 59 套试卷 | ✓ 全部开放 | ✓ 全部开放 |
| 每日题量 / 综合题 / 自适应 / 诊断 | 不限，随便体验 | 不限 |
| **学习进度保存** | **不保存**（仅存当次会话内存，刷新或关闭页面即清零；绝不写入服务端数据库） | **长期保存在云端**（写入 `data/progress/pro_*.json`） |
| **换手机 / 换电脑继续学** | 不支持 | 支持：在任意设备输入同一个激活码即可找回云端进度 |
| 首次开通时带入当前体验进度 | — | 支持（当场开通可把刚才未保存的做题记录一并转入云端） |

**开通流程（收款码 + 人工发码）**：
1. 把你的微信收款码图片命名为 `public/pay/pay_qr.png`（放置说明见 `public/pay/README.txt`），页面会自动展示；价格与微信号可用环境变量 `PRO_PRICE`（默认 `99 元 / 永久使用`）、`PRO_CONTACT` 配置。
2. 买家微信扫码付款后加你微信领激活码，在「专业版」页输入激活码：首次输入即开通并保存云端进度，之后同一激活码就是找回进度的钥匙（多设备通用）。
3. **生成激活码的两种方式**：
   - 本地离线生成（自部署）：`node scripts/gen_codes.js 180 5`（生成 5 个 180 天码到 `data/codes.json`）。
   - **在线版直接生成（无需重新部署）**：服务端设置环境变量 `ADMIN_KEY` 后，在本机运行通用工具：
     ```bash
     export BASE_URL="https://你的在线链接/?sharecode=XXXX" ADMIN_KEY="管理密钥"
     node scripts/online_codes.js generate 0 10        # 生成 10 个永久激活码（天数填 0 = 永久）
     node scripts/online_codes.js list              # 查看激活状态
     node scripts/online_codes.js backup            # 定期下载线上专业版进度与激活码备份到本地
     ```
   > 注意：在线托管沙盒在重新部署或重建时，本地落盘文件存在被重置的风险。卖码运营时请养成定期用 `online_codes.js backup` 导出备份到电脑的习惯（数据若意外丢失可用 `restore 备份文件.json` 恢复）。接口为 `POST /api/admin/pro`（请求头 `x-admin-key`，支持 `generate`/`list`/`export`/`import`）。

### 自部署课堂模式（默认，不带 `DEMO_MODE`）：原名单制 + 限额免费版

| 限制 | 免费版 | 专业版 |
|---|---|---|
| 每日选择题量 | 12 题 | 不限（999） |
| 可学专题/课时 | T1—T3（含课时 L5、L6） | 全部 11 个专题 / 36 课时 |
| 综合题自评 | 每日 1 小问 | 不限（99） |
| 可练试卷 | 2 套（`zj2022-06`、`bbg-ZT13`） | 全部 59 套 |

- 名单学生登录后在「专业版」页输入激活码走原 `/api/redeem` 逻辑（`JW-XXXX-XXXX`，一码绑定一个学号账号，重复兑换返回已绑定，有效期从 `max(当前时间, 原到期时间)` 起累加）。
- 新增接口：`POST /api/auth/guest`（仅 DEMO 模式）、`POST /api/pro/login`（激活码开通/找回，返回独立 token）、`GET /api/pro/info`。

## 间隔复习与掌握度

- 简化 FSRS：每题维护稳定度 `S`（天）、难度 `D`（1—10）、`due`（下次到期时间）、`reps`、`lapses`。
- 作答评分 `grade`：答错 = 1；答对但不自信 = 2；答对且自信 = 3；答对、自信且 8 秒内 = 4。
- 复习队列优先级：`已到期（due 最早）→ 新题 → 其余`；`/api/adaptive` 额外把薄弱专题提前。
- 专题/课时掌握度 = `100 × (0.55 × 正确率 + 0.45 × min(1, 平均 S / 14))`；无作答记录时为 `null`（不显示为 0）。
- 课时状态：掌握度 ≥ 80 为 `mastered`；有作答为 `learning`；仅标记已读为 `read`；否则 `new`。

## 目录结构

```text
earth-code-geo/
├── server.js                 # 零依赖 HTTP 服务：静态资源 + 全部 API（约 780 行）
├── package.json              # start / test / codes 脚本
├── public/
│   ├── index.html            # 单页外壳（无外链）
│   ├── app.js                # 前端路由与交互（hash 路由：#/ #/lessons #/weave #/sprint #/report #/plan）
│   ├── styles.css
│   └── img/
│       ├── bbg/              # 课时/模块配图（50 个目录）
│       └── exams/            # 浙江选考真题配图（9 套）
├── data/
│   ├── bank.json             # 11 专题 + 9 套真题（225 选择 + 28 综合）
│   ├── knowledge.json        # 11 个专题知识卡（core / traps / method / links）
│   ├── topic_overrides.json  # 专题归属覆盖表
│   ├── bbg/                  # lessons.json（36 课时）、questions.json（448 题）、papers.json（50 套）
│   ├── papers/ raw/ answers/ # 9 套真题的结构化原卷、原始抽取与答案
│   └── private/
│       └── roster.example.json   # 示例名单（8 人）；真实 roster.json 不入库
├── scripts/
│   ├── verify_earthcode.js   # 端到端验收（72 项，另含专业版 26 项，共 98 项；零依赖，使用临时数据目录）
│   ├── gen_codes.js          # 生成专业版激活码
│   └── build_bank.py / extract_bbg.py / parse_papers.py / parse_answers.py …  # 数据构建脚本
├── docs/
│   ├── ARCHITECTURE.md       # 架构与模块说明
│   ├── DATA.md               # 数据字典与格式
│   └── DEPLOY.md             # 部署指南（systemd / Docker / 反向代理）
├── .env.example
├── .github/workflows/ci.yml  # Node 20/22 语法检查 + 验收
├── CONTRIBUTING.md
├── SECURITY.md
├── CHANGELOG.md
└── LICENSE
```

## 接口一览

除 `/api/health` 与登录/登出外，所有接口都需要登录 Cookie；未登录返回 `401`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 公开健康检查：`questions / subjectives / lessons / papers / roster / rosterExample` |
| POST | `/api/auth/login` | `{sid, name}` → 设置 `sid` Cookie，返回用户信息 |
| POST | `/api/auth/logout` | 清除会话与 Cookie |
| POST | `/api/auth/register` | 固定 `403`（本站不使用邮箱注册） |
| GET | `/api/me` | 用户、套餐、限额、今日统计、专题/课时掌握度、下一课时与推荐试卷 |
| GET | `/api/meta` | 专题、试卷、课时清单及锁定状态 |
| GET | `/api/lessons` | 36 课时列表（含掌握度、状态、锁定） |
| GET | `/api/lesson/:id` | 课时讲义、课时题目清单（不含答案）、关联综合题与试卷 |
| POST | `/api/lesson/seen` | `{id}` 标记课时已读 |
| GET | `/api/topic/:code` | 专题知识卡、课时、近期题（不含答案） |
| GET | `/api/practice?topic=T1&limit=8`（或 `?lesson=L5`） | 按到期/新题/其余顺序取题，不含答案；受每日限额约束 |
| GET | `/api/adaptive?limit=8` | 自适应组题：到期 → 薄弱专题 → 新题；不含答案 |
| GET | `/api/due?limit=10` | 到期复习题；不含答案 |
| POST | `/api/answer` | `{qid, choice, confident, ms}` → 判分、解析、SRS 状态、剩余题量 |
| POST | `/api/errortag` | `{qid, tag}` 给已作答题目打错因标签 |
| GET | `/api/subjective?topic=T1&limit=2` | 综合题（小问不含参考答案） |
| POST | `/api/subjective/check` | `{id, subNo, hits?}`：不传 `hits` 只返回要点数与分值；传 `hits` 则按要点给分并返回参考答案/解析，计入每日额度 |
| GET | `/api/report` | 诊断报告：专题、弱项课时、错因分布、正确率、用时、综合题记录 |
| GET | `/api/exam?paper=zj2022-06` | 取整套试卷（不含答案）；锁定卷返回 `402 LOCKED_PAPER` |
| POST | `/api/exam/submit` | `{paper, answers, ms}` → 自动判分、逐题解析、写入复习队列 |
| POST | `/api/redeem` | `{code}` 兑换激活码开通专业版 |
| GET | `/api/plan` | 当前套餐、到期时间与免费/专业版限额 |

错误响应统一为 `{ ok: false, error: "中文提示", code?: "LOCKED_TOPIC | LOCKED_PAPER | DAILY_LIMIT" }`。

## 测试

```bash
npm test          # 等价于 node scripts/verify_earthcode.js
```

验收脚本会：

1. 把 `data/` 下公开数据复制到系统临时目录，用 `GEO_DATA_DIR` 指向它启动**真实服务**（不污染仓库内 `data/`，也不会生成 `users.json` / `progress/`）；
2. 覆盖 **9 组 72 项**断言（另有专业版验收 26 项，合计 98 项）：启动与健康检查、静态资源与路径穿越、名单登录、练习与答案保护、每日限额、真题模考判分、综合题自评、诊断报告与激活码升级、重启持久化、数据与 643 张图片完整性、仓库不含隐私文件。

当前结果：**72/72 PASS**。CI 在 Node 20 与 22 上运行语法检查 + `npm test`。

## 部署

详见 [`docs/DEPLOY.md`](docs/DEPLOY.md)。最小步骤：

```bash
export PORT=8310
export HOST=0.0.0.0
export GEO_DATA_DIR=/var/lib/earth-code
export GEO_ROSTER=/etc/earthcode/roster.json
node server.js
```

- 建议放在 Nginx / Caddy 后提供 HTTPS；`/api/` 与静态资源都走同一端口。
- 数据全部是文件（`data/users.json`、`data/progress/`、`data/codes.json`），备份时打包 `GEO_DATA_DIR` 即可；容器部署把该目录挂到卷。
- 单进程内存会话：重启后学生需要重新登录；如需多实例，需要把会话外置（当前未实现）。
- 项目不依赖任何外网资源，可在无互联网的校园内网运行。

## 数据与隐私

- **不入库**：`data/private/roster.json`（真实名单）、`data/users.json`（学生账号与套餐）、`data/progress/`（学习记录）、`data/codes.json`（激活码）、`tmp/`、`.env`。`.gitignore` 已覆盖，验收脚本 9e 也会检查。
- 仓库只带 `data/private/roster.example.json`（8 个虚拟学生）用于本地体验。
- 学生标识为学号，密码学意义上的认证不存在——这是课堂场景的轻量身份；请勿在公网暴露真实名单，建议限制在校内或加反向代理访问控制。
- 题目解析与参考答案只在服务端比对后返回；练习/考试/综合题列表接口均已去除 `answer` / `analysis` 字段（验收 3k、4a、4i、5a、6a 覆盖）。
- 内容版权：真题与讲义版权归原权利人，仅用于教学研究；见 [`LICENSE`](LICENSE) 末尾说明。

## 相关项目

本仓库是「高中地理 AI 辅助教学设计」系列拆分后的第三个独立项目，三个仓库互不依赖，可分别部署：

| 项目 | 定位 | 关系 |
|---|---|---|
| **地球密码**（本仓库） | 一轮复习与考前特训：课时精学 + 真题模考 + 诊断 | 独立 |
| 地球秘境 | 湘教版必修一 21 课时五关闯关 + 学习中心 + 教师看板 + 家长端 + LTI 1.3 | 独立 |
| 地球秘境 · 学考中心 | 高一学业水平合格考 35 考点自主过关 + 图表专项「看原理 · 抓重点」 | 独立 |

三个项目使用同一种「学号 + 姓名」名单格式，名单文件可以共用（各仓库各自配置 `GEO_ROSTER` 指向同一份文件即可）。

## 许可

代码采用 [MIT License](LICENSE)。`data/` 与 `public/img/` 中的题目、讲义、解析与配图版权归原权利人所有，仅用于教学研究，不得商业出版或二次售卖。

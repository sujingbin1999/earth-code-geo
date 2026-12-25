# 更新日志

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)；日期格式 `YYYY-MM-DD`。

## [1.0.0] - 2026-12-25

### 新增

- 从原「地球密码 2.0」线上应用整理为可独立发布的 GitHub 仓库（`GitHub发布/地球密码/`）。
- 服务端支持 `GEO_DATA_DIR`（数据目录）与 `GEO_ROSTER`（名单路径），找不到真实名单时回退 `data/private/roster.example.json` 并在启动日志与 `/api/health` 中明确标记（`rosterExample`）。
- `/api/health` 增加 `roster` 与 `rosterExample` 字段，便于部署后核对名单是否加载。
- 新增端到端验收脚本 `scripts/verify_earthcode.js`（9 组 72 项，使用临时数据目录，不污染仓库）。
- 新增 `Dockerfile`、`.dockerignore`、`.env.example`、`CONTRIBUTING.md`、`SECURITY.md`、`CHANGELOG.md`、`docs/ARCHITECTURE.md`、`docs/DATA.md`、`docs/DEPLOY.md` 与 GitHub Actions CI（Node 20 / 22）。
- `scripts/gen_codes.js` 支持 `GEO_DATA_DIR`。

### 安全与稳健性

- 移除 `public/index.html` 中的第三方统计脚本，前端零外链，可离线/内网部署。
- 静态文件服务加固：`decodeURIComponent` 异常返回 400；`path.resolve` + `PUBLIC + path.sep` 前缀校验防目录穿越；缺失的带扩展名资源返回 404（不再回退 `index.html`）；统一返回 `X-Content-Type-Options: nosniff`。

### 数据与内容

- 随仓库提供公开数据：11 专题知识卡、9 套浙江选考真题（225 选择 + 28 综合）、36 课时讲义与 448 道课时题（396 选择 + 52 综合）、59 套试卷元信息、643 张引用图片。
- 运行时文件（`users.json`、`progress/`、`codes.json`、真实 `roster.json`）与 `tmp/` 全部排除在仓库之外。

### 已知限制

- 会话保存在进程内存，重启后需重新登录。
- 无教师端/管理后台；激活码用 `node scripts/gen_codes.js` 生成。

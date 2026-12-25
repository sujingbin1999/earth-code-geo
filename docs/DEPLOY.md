# 部署指南

## 0. 前置

- Node.js ≥ 20（推荐 22）
- 一台学生可访问的主机（校内服务器 / 云主机 / 容器）
- 无需 `npm install`（零依赖）

## 1. 目录与数据准备

```bash
sudo mkdir -p /opt/earth-code && cd /opt/earth-code
# 放入仓库文件（git clone 或 scp）
cp data/private/roster.example.json data/private/roster.json
# 编辑 roster.json：{"classes":{"高一(1)班":[["学号","姓名"], ...]}}
```

运行时数据默认写在仓库内的 `data/`；推荐把**可变数据**与**内容数据**分开管理，两种方式任选：

- 方式 A（简单）：直接用默认 `data/`，备份时打包整个 `data/`（排除 `private/roster.json` 可不含名单）；
- 方式 B（推荐，容器/多环境）：把 `data/` 整体复制到 `/var/lib/earth-code`，设置 `GEO_DATA_DIR=/var/lib/earth-code`；内容数据（`bank.json`、`bbg/` 等）与运行时文件（`users.json`、`progress/`、`codes.json`）都在该目录下。

```bash
sudo mkdir -p /var/lib/earth-code && sudo cp -r data/* /var/lib/earth-code/
```

## 2. 环境变量

```bash
export PORT=8310
export HOST=0.0.0.0
export GEO_DATA_DIR=/var/lib/earth-code
export GEO_ROSTER=/etc/earthcode/roster.json     # 也可放在 $GEO_DATA_DIR/private/roster.json
```

名单放在仓库外时，注意运行用户对 `GEO_ROSTER` 有读权限即可；修改名单后需重启服务生效。

## 3. 首次启动与自检

```bash
node server.js
# 日志示例：[地球密码] http://127.0.0.1:8310  选择 621 / 综合 80 / 课时 36 / 试卷 59 / 名单 42 人（学号+姓名登录）

curl -s http://127.0.0.1:8310/api/health
# {"ok":true,"questions":621,"subjectives":80,"lessons":36,"papers":59,"roster":42,"rosterExample":false}
```

看到 `rosterExample: true` 说明仍在用示例名单；看到 `名单 0 人` 或日志 `[roster] !! 正式名单为空` 说明名单路径不对。

## 4. systemd（推荐）

`/etc/systemd/system/earth-code.service`：

```ini
[Unit]
Description=Earth Code Geo (地球密码)
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/earth-code
Environment=NODE_ENV=production
Environment=PORT=8310
Environment=HOST=127.0.0.1
Environment=GEO_DATA_DIR=/var/lib/earth-code
Environment=GEO_ROSTER=/etc/earthcode/roster.json
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now earth-code
sudo systemctl status earth-code
journalctl -u earth-code -f
```

> 由 Nginx 反代时把 `HOST` 设为 `127.0.0.1`；直接对学生开放时设为 `0.0.0.0` 并放行防火墙端口。

## 5. Nginx 反向代理（HTTPS）

```nginx
server {
    listen 443 ssl http2;
    server_name earthcode.example.edu.cn;

    ssl_certificate     /etc/ssl/earthcode/fullchain.pem;
    ssl_certificate_key /etc/ssl/earthcode/privkey.pem;

    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:8310;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

项目本身不启用 HSTS/CSP，可按学校统一策略在反代层追加。

## 6. Docker

仓库自带 `Dockerfile`：

```bash
docker build -t earth-code-geo .
docker run -d --name earth-code -p 8310:8310 \
  -v earthcode-data:/app/data \
  -v /etc/earthcode/roster.json:/etc/earthcode/roster.json:ro \
  -e GEO_ROSTER=/etc/earthcode/roster.json \
  earth-code-geo
```

- 命名卷 `earthcode-data` 首次挂载时会从镜像复制 `/app/data` 的默认内容（题库与示例名单）；
- 之后把真实名单放到卷里：`docker cp roster.json earth-code:/app/data/private/roster.json`（或挂载外部文件并设 `GEO_ROSTER`）；
- 升级镜像不会覆盖卷内数据；备份卷即可：`docker run --rm -v earthcode-data:/data -v $PWD:/backup alpine tar czf /backup/earthcode-$(date +%F).tgz -C /data .`

## 7. 激活码

```bash
cd /opt/earth-code
GEO_DATA_DIR=/var/lib/earth-code node scripts/gen_codes.js 180 5
# 已生成 5 个 180 天激活码：JW-XXXX-XXXX …
```

把激活码发给学生，在「订阅」页兑换。`data/codes.json` 不入库，请单独备份。

## 8. 备份与恢复

需要备份的文件（都在 `GEO_DATA_DIR` 下）：

- `users.json`（账号与套餐）
- `progress/`（学习进度）
- `codes.json`（激活码）
- `private/roster.json`（若放在此处）

```bash
tar czf earthcode-$(date +%F).tgz -C /var/lib/earth-code users.json progress codes.json
```

恢复：停止服务 → 解压覆盖 → 启动。注意会话存在内存中，重启后学生需重新登录。

## 9. 升级

```bash
cd /opt/earth-code
git pull
# 若 GEO_DATA_DIR 指向外部目录且本次更新了题库/课时：
sudo cp -r data/bank.json data/knowledge.json data/bbg data/papers data/raw data/answers data/topic_overrides.json /var/lib/earth-code/
sudo systemctl restart earth-code
curl -s http://127.0.0.1:8310/api/health
```

## 10. 常见问题

| 现象 | 排查 |
|---|---|
| 启动报 `ENOENT: data/bank.json` | `GEO_DATA_DIR` 下缺内容数据；把仓库 `data/` 的公开文件复制过去 |
| 学生登录提示「学号不在名单中」 | 检查 `GEO_ROSTER` 路径、JSON 格式、服务日志 `[roster] 已加载学生名单 N 人` |
| `/api/health` 显示 `rosterExample: true` | 仍在用示例名单，把真实名单放到 `data/private/roster.json` 或设置 `GEO_ROSTER` |
| 页面空白 | 打开浏览器控制台；确认 `/app.js`、`/styles.css` 返回 200；旧缓存可强制刷新 |
| 重启后要重新登录 | 正常现象：会话保存在进程内存中 |
| 忘记生成激活码 | `node scripts/gen_codes.js 180 5`（或指定 `GEO_DATA_DIR`） |

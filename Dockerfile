# 地球密码 · 零依赖 Node 运行镜像
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8310 \
    HOST=0.0.0.0

WORKDIR /app

# 只复制运行所需文件（题库、前端、服务端）
COPY package.json server.js ./
COPY public ./public
COPY data ./data
COPY scripts/gen_codes.js ./scripts/gen_codes.js

# 让 node 用户可写运行时数据（users.json / progress / codes.json）
RUN mkdir -p /app/data/progress && chown -R node:node /app

# 运行时数据目录（users.json / progress / codes.json 会写在这里）
VOLUME ["/app/data"]

EXPOSE 8310

USER node

CMD ["node", "server.js"]

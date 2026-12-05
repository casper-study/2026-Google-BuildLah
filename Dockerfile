# ---- 階段 1：基礎與開發環境 (Dev) ----
FROM node:22-alpine AS dev

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---- 階段 2：正式環境建置 (Builder) ----
FROM dev AS builder
RUN npm run build

# ---- 階段 3：Cloud Run 正式環境 (Production) ----
FROM node:22-alpine AS production

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

# 複製打包後的靜態檔案與正式環境伺服器
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.mjs ./server.mjs
COPY --from=builder /app/server ./server

# Cloud Run 預設使用 PORT 環境變數 (預設 8080)
ENV PORT=8080
EXPOSE 8080

# 啟動正式環境伺服器（提供 /healthz、/api/* 與 dist 靜態檔案）
CMD ["node", "server.mjs"]

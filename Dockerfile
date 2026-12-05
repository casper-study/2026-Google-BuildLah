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

# 複製打包後的靜態檔案與設定檔
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./

# Cloud Run 預設使用 PORT 環境變數 (預設 8080)
ENV PORT=8080
EXPOSE 8080

# 使用 shell 形式讓 $PORT 環境變數生效，並綁定 0.0.0.0
CMD ["sh", "-c", "npx vite preview --host 0.0.0.0 --port ${PORT:-8080}"]

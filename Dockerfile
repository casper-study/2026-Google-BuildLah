# 使用輕量級 Node.js Alpine 映像檔
FROM node:22-alpine

# 設定容器內的工作目錄
WORKDIR /app

# 先複製 package.json 與 package-lock.json 以利用 Docker 快取
COPY package*.json ./

# 安裝相依套件
RUN npm install

# 複製專案其餘檔案
COPY . .

# 若為 Next.js / Vite / React 等需要建置的專案，正式環境可取消下方註解
# RUN npm run build

# 開放 Vite 開發伺服器連接埠
EXPOSE 5173

# 啟動 Vite 開發伺服器並綁定 0.0.0.0 讓容器外部可連線
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

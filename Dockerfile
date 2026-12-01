FROM node:26.13.0-alpine3.24 AS base
WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3000
CMD ["npx", "tsx", "watch", "src/server.ts"]

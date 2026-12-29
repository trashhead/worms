FROM oven/bun:1 AS builder
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json vite.config.ts ./
COPY shared ./shared
COPY src ./src
COPY frontend ./frontend
RUN bun run build

FROM oven/bun:1
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile
# The server runs the TypeScript directly; tsconfig.json turns on the decorators.
COPY tsconfig.json ./
COPY shared ./shared
COPY src ./src
COPY --from=builder /app/dist ./dist
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/kuddkrig.sqlite
RUN mkdir /data
EXPOSE 3000
CMD ["bun", "src/server.ts"]

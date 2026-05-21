# ── Build stage ──
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json yarn.lock* ./
RUN yarn install --frozen-lockfile 2>/dev/null || yarn install

COPY tsconfig.json ./
COPY src/ ./src/

RUN yarn build

# ── Production stage ──
FROM node:20-alpine

RUN apk add --no-cache curl

WORKDIR /app

COPY package.json yarn.lock* ./
RUN yarn install --production --frozen-lockfile 2>/dev/null || yarn install --production

COPY --from=builder /app/dist ./dist
COPY entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh

ENV NODE_ENV=production
ENV RELAYER_API_PORT=3001

EXPOSE 3001

ENTRYPOINT ["./entrypoint.sh"]

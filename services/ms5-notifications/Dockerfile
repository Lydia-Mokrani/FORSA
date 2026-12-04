FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY packages/common/package*.json ./packages/common/
COPY services/ms5-notifications/package*.json ./services/ms5-notifications/

RUN npm install

COPY packages/common ./packages/common
COPY services/ms5-notifications ./services/ms5-notifications

RUN npm run build --workspace=packages/common
RUN npx prisma generate --schema=services/ms5-notifications/prisma/schema.prisma
RUN npm run build --workspace=services/ms5-notifications

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
COPY packages/common/package*.json ./packages/common/
COPY services/ms5-notifications/package*.json ./services/ms5-notifications/

RUN npm install --omit=dev

COPY --from=builder /app/packages/common/dist ./packages/common/dist
COPY --from=builder /app/services/ms5-notifications/dist ./services/ms5-notifications/dist
COPY --from=builder /app/services/ms5-notifications/src/generated ./services/ms5-notifications/src/generated
COPY --from=builder /app/services/ms5-notifications/prisma ./services/ms5-notifications/prisma
COPY --from=builder /app/services/ms5-notifications/openapi.yaml ./services/ms5-notifications/openapi.yaml

EXPOSE 3005

CMD ["node", "services/ms5-notifications/dist/index.js"]

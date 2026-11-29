# Build context is the repo root (so ../shared is available).
FROM node:22-alpine AS deps
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app/client
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/client/node_modules ./node_modules
COPY shared /app/shared
COPY client/ ./
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# standalone output is rooted at the repo root because of outputFileTracingRoot
COPY --from=build /app/client/.next/standalone ./
COPY --from=build /app/client/.next/static ./client/.next/static
COPY --from=build /app/client/public ./client/public
USER node
EXPOSE 3000
CMD ["node", "client/server.js"]

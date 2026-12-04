FROM node:22-alpine
WORKDIR /app
# better-sqlite3 is a native module; falls back to building from source on
# musl/alpine if no prebuilt binary matches.
RUN apk add --no-cache python3 make g++
COPY . .
RUN npm ci --no-audit --no-fund
RUN npm run build
EXPOSE 4173
CMD ["npx","vite","preview","--host","0.0.0.0","--port","4173"]

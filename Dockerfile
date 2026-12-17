# Stage 1: Install backend runtime dependencies with Yarn 4 (node-modules linker)
FROM node:22-slim AS deps
WORKDIR /app

# Build tools only in deps stage as a fallback if bcrypt needs native compilation
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare yarn@4.16.0 --activate

COPY .yarnrc.yml ./
COPY dist/backend/package.json ./
COPY dist/backend/yarn.lock* ./

ENV YARN_ENABLE_IMMUTABLE_INSTALLS=false
RUN yarn install

# Stage 2: Minimal production runtime running as non-root user
FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY dist/backend/ ./

USER node
EXPOSE 3000
CMD ["node", "main.js"]
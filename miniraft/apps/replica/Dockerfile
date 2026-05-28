FROM node:20-alpine

RUN npm install -g pnpm

WORKDIR /app

# Copy root configurations
COPY package.json pnpm-workspace.yaml tsconfig.json turbo.json ./

# Copy shared packages and the specific app
COPY packages/ ./packages/
COPY apps/replica/ ./apps/replica/

# Install dependencies (workspaces support)
RUN pnpm install

WORKDIR /app/apps/replica

CMD ["pnpm", "dev"]

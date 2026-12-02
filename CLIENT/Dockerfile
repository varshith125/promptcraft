# PromptCraft website: build the React app, then serve it with Caddy (HTTPS + reverse proxy)
# Used by docker-compose.prod.yml; the Caddyfile is mounted from deploy/Caddyfile.

# ---- 1. build the React app
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The API is on the same domain (/api/v7), so no CORS is needed
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_API_BASE=/api/v7 \
    VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
RUN npm run build

# ---- 2. serve it
FROM caddy:2-alpine
COPY --from=build /app/dist /srv

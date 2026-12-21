# Stage 1: Build static production bundle (base: './')
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY . .
RUN npm run build:web

# Stage 2: Serve static bundle via non-root unprivileged Nginx (UID 101, port 8080)
# Compatible with both Docker and rootless Podman (no root/admin privileges required).
FROM nginxinc/nginx-unprivileged:alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

USER 101
EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]

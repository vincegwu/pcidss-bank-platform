# ---- build stage: compile the React app into static files ----
FROM node:22-alpine AS build
WORKDIR /app

# install exactly what package-lock.json pins (no ad-hoc installs / audit fix --force)
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY public ./public
COPY src ./src

# CRA inlines REACT_APP_* at BUILD time. Empty = same-origin relative "/api" calls,
# which the ingress routes to the backend.
# If you point it at another host, also add that host to connect-src in nginx.conf.
ARG REACT_APP_API_URL=""
ENV REACT_APP_API_URL=${REACT_APP_API_URL} \
    # don't ship source maps to production
    GENERATE_SOURCEMAP=false \
    # keep all JS in files so the CSP can stay script-src 'self' (no inline scripts)
    INLINE_RUNTIME_CHUNK=false
RUN npm run build

# ---- runtime stage: static files served by unprivileged nginx (uid 101, port 8080) ----
FROM nginxinc/nginx-unprivileged:1.31-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html
EXPOSE 8080

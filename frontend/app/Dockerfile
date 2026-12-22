# 1. korak: napravi statičke fajlove
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Keš ostaje na računaru između izgradnji (ne ulazi u image)
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# 2. korak: u image ulaze samo nginx i gotovi fajlovi
FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

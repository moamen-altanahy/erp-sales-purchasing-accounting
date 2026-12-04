# --- build stage ---
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# --- runtime stage ---
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
# Chromium + Arabic fonts are needed by the invoice PDF endpoint (headless Chrome prints the HTML).
RUN apk add --no-cache chromium nss freetype harfbuzz ttf-freefont font-noto-arabic \
    && ln -sf /usr/bin/chromium-browser /usr/bin/chromium || true
ENV CHROME_PATH=/usr/bin/chromium-browser
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/main.js"]

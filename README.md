# hhflix

Web xem Hoạt Hình Trung Quốc (Donghua) giao diện Netflix, tích hợp trình phát HLS (`hls.js`) và Cloudflare Workers Static Assets (`/api/v1/*`).

## Chạy local

```bash
npm install
npm run dev
```

## Build production

```bash
npm run build
```

## Deploy Cloudflare Workers Builds

- **Project name:** `hhflix`
- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Entrypoint & Assets:** `wrangler.jsonc` (`worker/index.mjs` + `dist/`)

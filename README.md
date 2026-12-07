# hhflix

Web xem Hoạt Hình Trung Quốc (Donghua) giao diện Netflix, tích hợp trình phát HLS (`hls.js`) và Cloudflare Pages Functions (`/api/v1/*`).

## Chạy local

```bash
npm install
npm run dev
```

## Build production

```bash
npm run build
```

## Deploy Cloudflare Pages

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Environment variable:** `NODE_VERSION=20`
- **Functions:** tự động nhận `functions/api/v1/[[path]].js`

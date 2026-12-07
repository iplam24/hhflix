import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleApiRequest } from './server/apiHandler.mjs';

function hhflixApiMiddleware(): Plugin {
  const attach = (middlewares: {
    use: (route: string, fn: (req: unknown, res: unknown) => void) => void;
  }) => {
    middlewares.use('/api/v1', (req, res) => {
      void handleApiRequest(req, res);
    });
  };

  return {
    name: 'hhflix-api-middleware',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), hhflixApiMiddleware()],
  build: {
    sourcemap: false,
  },
});

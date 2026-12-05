import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleApiRequest, loadDotEnvIfPresent } from './server/apiMiddleware.mjs';

function tacticalApiPlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (fn: (req: any, res: any, next: () => void) => void) => void;
  }) => {
    loadDotEnvIfPresent();
    middlewares.use((req, res, next) => {
      void handleApiRequest(req, res).then((handled) => {
        if (!handled) next();
      });
    });
  };

  return {
    name: 'tactical-mind-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

const port = Number(process.env.PORT) || 8080;

export default defineConfig({
  plugins: [react(), tailwindcss(), tacticalApiPlugin()],
  server: {
    host: '0.0.0.0',
    port,
  },
  preview: {
    host: '0.0.0.0',
    port,
    allowedHosts: true,
  },
});

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { handleApiRequest, loadDotEnvIfPresent } from './server/apiMiddleware.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStaticFile(filePath, res, isHead) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
  });

  if (isHead) {
    res.end();
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

/**
 * Stateless request handler serving /healthz, /api/*, and read-only static assets from distDir.
 */
export function createRequestListener(distDir = path.resolve(process.cwd(), 'dist')) {
  const resolvedDist = path.resolve(distDir);

  return async (req, res) => {
    try {
      const handled = await handleApiRequest(req, res);
      if (handled) return;

      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
        return;
      }

      const rawPathname = new URL(req.url || '/', 'http://localhost').pathname;
      const decodedPath = decodeURIComponent(rawPathname);
      const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
      const candidate = path.resolve(resolvedDist, relativePath);

      // Prevent path traversal outside distDir
      if (candidate !== resolvedDist && !candidate.startsWith(resolvedDist + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        serveStaticFile(candidate, res, method === 'HEAD');
        return;
      }

      // SPA fallback to index.html
      const indexHtml = path.join(resolvedDist, 'index.html');
      if (fs.existsSync(indexHtml)) {
        serveStaticFile(indexHtml, res, method === 'HEAD');
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      }
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal Server Error' }));
    }
  };
}

/**
 * Creates a stateless HTTP server using createRequestListener.
 */
export function createAppServer(distDir = path.resolve(process.cwd(), 'dist')) {
  return http.createServer(createRequestListener(distDir));
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  loadDotEnvIfPresent();
  const PORT = Number(process.env.PORT) || 8080;
  const HOST = '0.0.0.0';
  const server = createAppServer();

  server.listen(PORT, HOST, () => {
    console.log(`Tactical-Mind server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

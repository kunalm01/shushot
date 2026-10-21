import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gz': 'application/gzip',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.zip': 'application/zip',
};

/**
 * Maps a request URL path to a file inside rootDir.
 * Returns null when the path is malformed or would escape rootDir.
 */
function resolveRequestPath(rootDir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded.endsWith('/') ? `${decoded}index.html` : decoded;
  const filePath = path.resolve(rootDir, `.${path.posix.normalize(relative)}`);
  return filePath.startsWith(rootDir + path.sep) ? filePath : null;
}

/**
 * Serves the files under rootDir over HTTP on 127.0.0.1 for local preview, tests and screenshots.
 * A URL ending in "/" serves that directory's index.html. Anything outside rootDir or
 * missing gets a 404. Pass port 0 to let the OS pick a free port.
 *
 * Resolves to { server, url } once listening. Call server.close() to stop it.
 */
export function startStaticServer(rootDir, port = 0) {
  const root = path.resolve(rootDir);

  const server = createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const { pathname } = new URL(req.url, 'http://localhost');
    const filePath = resolveRequestPath(root, pathname);
    try {
      if (!filePath || !(await stat(filePath)).isFile()) throw new Error('not a file');
      const body = await readFile(filePath);
      const type = CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found\n');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      const { port: actualPort } = server.address();
      resolve({ server, url: `http://127.0.0.1:${actualPort}` });
    });
  });
}

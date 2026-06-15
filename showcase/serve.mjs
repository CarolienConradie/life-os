// Minimal static file server for the LifeOS showcase — serves this folder.
// Run:  node serve.mjs   (then open http://localhost:8799)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8799;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

http
  .createServer(async (req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/' || p === '') p = '/index.html';
    try {
      const file = path.join(dir, path.normalize(p));
      if (!file.startsWith(dir)) throw new Error('forbidden');
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  })
  .listen(PORT, () => console.log(`LifeOS showcase → http://localhost:${PORT}`));

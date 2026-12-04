import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webp':'image/webp', '.ttf':'font/ttf', '.md':'text/plain', '.txt':'text/plain' };
const port = Number(process.argv[2] || 4179);
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '');
    const target = resolve(root, path || 'index.html');
    if (!target.startsWith(resolve(root) + sep)) throw new Error('Invalid path');
    const info = await stat(target);
    if (!info.isFile()) throw new Error('Not a file');
    res.setHeader('Content-Type', (types[extname(target)] || 'application/octet-stream') + (['.html','.js','.css','.json','.txt','.md'].includes(extname(target)) ? '; charset=utf-8' : ''));
    res.setHeader('Content-Length', info.size);
    createReadStream(target).pipe(res);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));

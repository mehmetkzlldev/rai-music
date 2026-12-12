'use strict';
// Arayüzü yalnızca bu bilgisayara (loopback) sunan küçük statik sunucu.
// YouTube'un gömülü oynatıcısı geçerli bir http kaynağı (Referer) ister;
// file:// üzerinden açılan sayfalarda oynatıcı hata verir.
const http = require('http');
const fs = require('fs');
const path = require('path');

const DEFAULT_PORT = 38917;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function handler(root) {
  return (req, res) => {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (host !== '127.0.0.1' && host !== 'localhost') { res.writeHead(403).end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }

    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
    catch { res.writeHead(400).end(); return; }
    if (rel === '/') rel = '/index.html';

    const file = path.join(root, rel);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }

    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  };
}

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve(server.address().port);
    });
  });
}

async function startServer(root, port = DEFAULT_PORT, host = '127.0.0.1') {
  root = path.resolve(root);
  let server = http.createServer(handler(root));
  try {
    return { server, port: await listen(server, port, host) };
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    server = http.createServer(handler(root));
    return { server, port: await listen(server, 0, host) };
  }
}

module.exports = { startServer };

// `npm run web`: arayüzü Electron olmadan tarayıcıda açmak için.
if (require.main === module) {
  startServer(path.join(__dirname, 'app'), Number(process.env.PORT) || DEFAULT_PORT, 'localhost')
    .then(({ port }) => console.log(`Rai Music: http://localhost:${port}`));
}

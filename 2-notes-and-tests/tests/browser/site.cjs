/* A small web server for the browser tests. It serves the app from a folder, as GitHub Pages does, and it can pretend that a
   file is missing or damaged, that there is a new release, or that there is no internet. */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FOLDER = '/Reading-Check-1/';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.gz': 'application/gzip'
};

/* root: the folder to serve, so that a test can also serve an older release */
exports.startSite = async function startSite(root = ROOT) {
  const site = {
    root,
    isOnline: true,
    asked: [],               /* the files that were asked for, in order */
    changes: new Map(),      /* file → what to send instead: a text, or null when it is missing */
    read: file => fs.readFileSync(path.join(site.root, file), 'utf8'),
    /* site.change('sw.js', text => text.replace(…)) */
    change: (file, edit) => site.changes.set(file, edit && edit(site.changes.get(file) ?? site.read(file)))
  };

  const server = http.createServer((request, response) => {
    if (!site.isOnline) return request.socket.destroy();
    const { pathname } = new URL(request.url, 'http://localhost');
    const file = decodeURIComponent(pathname).slice(FOLDER.length) || 'index.html';
    site.asked.push(file);
    const full = path.join(site.root, file);
    const isMissing = !pathname.startsWith(FOLDER) || site.changes.get(file) === null || !fs.existsSync(full) || !fs.statSync(full).isFile();
    if (isMissing) {
      response.writeHead(404, { 'Content-Type': 'text/html' });
      return response.end('<h1>404</h1>');
    }
    /* GitHub Pages lets browsers keep every file for 10 minutes */
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    return response.end(site.changes.get(file) ?? fs.readFileSync(full));
  });
  await new Promise(resolve => { server.listen(0, 'localhost', resolve); });

  site.address = `http://localhost:${server.address().port}${FOLDER}`;
  site.stop = () => { server.closeAllConnections(); server.close(); };
  return site;
};

'use strict';

const { app, BrowserWindow, dialog, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const HOST = '127.0.0.1';
const PORT = 31777; // Stable origin keeps localStorage save data between launches.
const ROOT = path.resolve(__dirname, '..');
const MIME = {
  '.avif': 'image/avif', '.css': 'text/css; charset=utf-8', '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.ogg': 'audio/ogg', '.otf': 'font/otf',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.wav': 'audio/wav',
  '.webm': 'video/webm', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2'
};

let server;
let mainWindow;

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readJson(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Request too large'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function collectFiles(folder, { omitManifest = false, base = folder } = {}) {
  const result = [];
  if (!fs.existsSync(folder)) return result;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) result.push(...collectFiles(full, { omitManifest, base }));
    else if (entry.isFile() && !(omitManifest && entry.name === 'manifest.json')) {
      result.push(path.relative(base, full).split(path.sep).join('/'));
    }
  }
  return result.sort();
}

async function handleApi(req, res, pathname) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (pathname === '/__cache-clear') {
      res.setHeader('Clear-Site-Data', '"cache"');
      return sendJson(res, 200, { ok: true, boot: String(Date.now()) });
    }
    if (pathname === '/__boot') return sendJson(res, 200, { boot: String(app.getVersion()) });
    if (pathname === '/__asset-bridge/status') return sendJson(res, 200, { ok: true, running: false, pid: null });
    if (pathname === '/__factions') {
      const base = path.join(ROOT, 'assets', 'factions');
      const factions = {};
      if (fs.existsSync(base)) {
        for (const name of fs.readdirSync(base)) {
          const folder = path.join(base, name);
          if (fs.statSync(folder).isDirectory()) factions[name] = collectFiles(folder);
        }
      }
      return sendJson(res, 200, factions);
    }
    const match = pathname.match(/^\/assets\/factions\/([\w-]+)\/manifest\.json$/);
    if (match) {
      const folder = path.join(ROOT, 'assets', 'factions', match[1]);
      if (fs.existsSync(folder)) return sendJson(res, 200, collectFiles(folder, { omitManifest: true }));
    }
    return false;
  }

  if (req.method !== 'POST') return false;
  if (pathname === '/__user-activity' || pathname === '/__asset-bridge/start' || pathname === '/__asset-bridge/stop') {
    req.resume();
    return sendJson(res, 200, { ok: false, running: false, message: 'This tool is available in the development build.' });
  }
  if (pathname !== '/__settings-sync' && pathname !== '/__dev-defaults') return false;

  try {
    const settings = await readJson(req);
    if (!settings || Array.isArray(settings) || typeof settings !== 'object' ||
        !Object.entries(settings).every(([key, value]) => typeof key === 'string' && typeof value === 'string')) {
      throw new Error('Expected a map of string settings');
    }
    const destination = app.getPath('userData');
    fs.mkdirSync(destination, { recursive: true });
    const filename = pathname === '/__dev-defaults' ? 'dev-defaults-data.js' : 'dev-settings.json';
    const contents = pathname === '/__dev-defaults'
      ? '"use strict";\nwindow.VF_DEV_DEFAULTS = ' + JSON.stringify(settings, null, 1) + ';\n'
      : JSON.stringify(settings, null, 1) + '\n';
    fs.writeFileSync(path.join(destination, filename), contents, 'utf8');
    return sendJson(res, 200, { ok: true, count: Object.keys(settings).length });
  } catch (error) {
    return sendJson(res, 400, { ok: false, error: error.message });
  }
}

function startLocalHost() {
  server = http.createServer(async (req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, `http://${HOST}:${PORT}`).pathname); }
    catch { res.writeHead(400).end('Bad request'); return; }
    if (pathname.startsWith('/__')) {
      const handled = await handleApi(req, res, pathname);
      if (handled !== false) return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const requestPath = pathname === '/' ? '/index.html' : pathname;
    const file = path.resolve(ROOT, '.' + requestPath);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'Content-Length': stat.size,
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, () => { server.removeListener('error', reject); resolve(); });
  });
}

async function createWindow() {
  await startLocalHost();
  mainWindow = new BrowserWindow({
    title: 'GLXEE',
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#05060a',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== `http://${HOST}:${PORT}/` && !url.startsWith(`http://${HOST}:${PORT}/`)) {
      event.preventDefault();
      if (/^https:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
  await mainWindow.loadURL(`http://${HOST}:${PORT}/`);
}

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) app.quit();
else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(createWindow).catch(error => {
    dialog.showErrorBox('GLXEE konnte nicht gestartet werden', error.message);
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { if (server) server.close(); });
}

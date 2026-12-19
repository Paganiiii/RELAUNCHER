const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

let win = null;
const running = new Map(); // id -> { child, startedAt }

const dataFile = () => path.join(app.getPath('userData'), 'library.json');
const coversDir = () => path.join(app.getPath('userData'), 'covers');

function loadDb() {
  try {
    const db = JSON.parse(fs.readFileSync(dataFile(), 'utf8'));
    if (!Array.isArray(db.games)) db.games = [];
    return db;
  } catch {
    return { games: [] };
  }
}

function saveDb(db) {
  fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
  fs.writeFileSync(dataFile(), JSON.stringify(db, null, 2));
}

function withCoverUrl(g) {
  return {
    ...g,
    coverUrl: g.cover && fs.existsSync(g.cover) ? pathToFileURL(g.cover).href : '',
    running: running.has(g.id),
  };
}

// Copy a chosen cover image into app storage so it keeps working if the original moves.
function storeCover(id, src) {
  if (!src) return '';
  if (path.dirname(src) === coversDir()) return src;
  if (!fs.existsSync(src)) return '';
  fs.mkdirSync(coversDir(), { recursive: true });
  const dest = path.join(coversDir(), `${id}-${Date.now()}${path.extname(src)}`);
  fs.copyFileSync(src, dest);
  return dest;
}

function sendState(id) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('game:state', { id, running: running.has(id) });
  }
}

function addPlayTime(id, seconds) {
  const db = loadDb();
  const g = db.games.find((x) => x.id === id);
  if (g) {
    g.playTime = (g.playTime || 0) + Math.max(0, Math.round(seconds));
    saveDb(db);
  }
}

function launchGame(g) {
  if (g.type === 'uri') {
    return shell.openExternal(g.target).then(() => ({ ok: true }));
  }

  if (!fs.existsSync(g.target)) {
    return Promise.resolve({ ok: false, error: 'File not found. Edit the game and pick it again.' });
  }

  const ext = path.extname(g.target).toLowerCase();
  const args = (g.args || '').match(/(?:[^\s"]+|"[^"]*")+/g)?.map((a) => a.replace(/^"|"$/g, '')) || [];
  const cwd = path.dirname(g.target);
  const isWin = process.platform === 'win32';

  let child;
  try {
    if (isWin && !['.exe', '.bat', '.cmd'].includes(ext)) {
      // Shortcuts (.lnk) and other file types: let the OS open them.
      return shell.openPath(g.target).then((err) => (err ? { ok: false, error: err } : { ok: true }));
    }
    if (process.platform === 'darwin' && ext === '.app') {
      child = spawn('open', ['-W', '-a', g.target, ...(args.length ? ['--args', ...args] : [])], { stdio: 'ignore' });
    } else {
      child = spawn(g.target, args, {
        cwd,
        stdio: 'ignore',
        shell: isWin && ['.bat', '.cmd'].includes(ext),
        windowsHide: false,
      });
    }
  } catch (e) {
    return Promise.resolve({ ok: false, error: String(e.message || e) });
  }

  return new Promise((resolve) => {
    let settled = false;
    const startedAt = Date.now();

    child.once('error', (e) => {
      running.delete(g.id);
      sendState(g.id);
      if (!settled) { settled = true; resolve({ ok: false, error: String(e.message || e) }); }
    });

    child.once('spawn', () => {
      running.set(g.id, { child, startedAt });
      sendState(g.id);
      const db = loadDb();
      const rec = db.games.find((x) => x.id === g.id);
      if (rec) {
        rec.lastPlayed = new Date().toISOString();
        rec.launches = (rec.launches || 0) + 1;
        saveDb(db);
      }
      if (!settled) { settled = true; resolve({ ok: true }); }
    });

    child.once('exit', () => {
      const entry = running.get(g.id);
      running.delete(g.id);
      if (entry) addPlayTime(g.id, (Date.now() - entry.startedAt) / 1000);
      sendState(g.id);
    });
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#0e0f14',
    title: 'RELAUNCH',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('games:list', () => loadDb().games.map(withCoverUrl));

ipcMain.handle('games:add', (_e, data) => {
  const db = loadDb();
  const id = crypto.randomUUID();
  const game = {
    id,
    name: String(data.name || 'Untitled game').trim(),
    type: data.type === 'uri' ? 'uri' : 'exe',
    target: String(data.target || '').trim(),
    args: String(data.args || '').trim(),
    cover: storeCover(id, data.cover),
    favorite: false,
    addedAt: new Date().toISOString(),
    lastPlayed: null,
    playTime: 0,
    launches: 0,
  };
  db.games.push(game);
  saveDb(db);
  return withCoverUrl(game);
});

ipcMain.handle('games:update', (_e, id, data) => {
  const db = loadDb();
  const g = db.games.find((x) => x.id === id);
  if (!g) return null;
  if (data.name !== undefined) g.name = String(data.name).trim() || g.name;
  if (data.type !== undefined) g.type = data.type === 'uri' ? 'uri' : 'exe';
  if (data.target !== undefined) g.target = String(data.target).trim();
  if (data.args !== undefined) g.args = String(data.args).trim();
  if (data.favorite !== undefined) g.favorite = !!data.favorite;
  if (data.cover !== undefined) g.cover = data.cover ? storeCover(id, data.cover) : '';
  saveDb(db);
  return withCoverUrl(g);
});

ipcMain.handle('games:remove', (_e, id) => {
  const db = loadDb();
  db.games = db.games.filter((x) => x.id !== id);
  saveDb(db);
  return true;
});

ipcMain.handle('games:launch', async (_e, id) => {
  const g = loadDb().games.find((x) => x.id === id);
  if (!g) return { ok: false, error: 'Game not found.' };
  if (running.has(id)) return { ok: false, error: 'Already running.' };
  return launchGame(g);
});

ipcMain.handle('dialog:pickExe', async () => {
  const filters =
    process.platform === 'win32'
      ? [{ name: 'Programs', extensions: ['exe', 'bat', 'cmd', 'lnk'] }, { name: 'All files', extensions: ['*'] }]
      : [{ name: 'All files', extensions: ['*'] }];
  const r = await dialog.showOpenDialog(win, { title: 'Choose the game', properties: ['openFile'], filters });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('dialog:pickCover', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose a cover image',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('shell:showInFolder', (_e, p) => shell.showItemInFolder(p));

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

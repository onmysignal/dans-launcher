'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  net,
  shell,
  nativeTheme,
  session,
} = require('electron');

const { loadConfig, applyConfigOverrides } = require('../core/config');
const { parseCatalog, newestBuilds } = require('../core/catalog');
const { fetchCatalog, syncCatalogGames } = require('../core/sync');
const { GameLibrary } = require('../core/install');
const { defaultDataRoot, libraryPaths, gamePaths } = require('../core/paths');
const { ensureDir, readJson, writeJsonAtomic, isInside } = require('../core/fsutil');
const { formatVersionLine } = require('../core/dates');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'dans-game',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'dans-art',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

nativeTheme.themeSource = 'dark';

const config = applyConfigOverrides(loadConfig());
const dataRoot = defaultDataRoot(config);
const paths = libraryPaths(dataRoot);
ensureDir(paths.library);
ensureDir(paths.saves);
ensureDir(paths.downloads);
ensureDir(paths.art);
ensureDir(paths.state);

const playStatePath = path.join(paths.state, 'play.json');
const catalogCachePath = path.join(paths.state, 'catalog-cache.json');

let mainWindow = null;
let catalog = { schemaVersion: 1, updatedAt: null, games: [] };
let catalogError = null;
let selectedGameId = null;
let launcherUpdate = { status: 'idle', latestVersion: null, message: null };
const runningGames = new Map();
const gameProgress = new Map();
const gameErrors = new Map();
let pollTimer = null;
let syncing = false;

const library = new GameLibrary({
  root: dataRoot,
  isGameRunning: (gameId) => runningGames.has(gameId),
  onProgress: (progress) => {
    gameProgress.set(progress.gameId, progress);
    broadcastState();
  },
});

function repoRoot() {
  return path.join(__dirname, '..', '..');
}

function bundledPath(...parts) {
  const candidates = [
    path.join(repoRoot(), ...parts),
    process.resourcesPath ? path.join(process.resourcesPath, ...parts) : null,
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function localCatalogPath() {
  return bundledPath('catalog.json');
}

function localCdnDir() {
  return path.join(repoRoot(), 'dist', 'local-cdn');
}

function rewriteLocalUrl(url, game) {
  if (!config.localMode) return url;
  if (!url) return url;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('file:')) {
    const fileName = path.basename(url.split('?')[0]);
    const localZip = path.join(localCdnDir(), fileName);
    if (fs.existsSync(localZip)) return localZip;
    const assetGuess = [
      path.join(repoRoot(), 'assets', 'games', game.id, fileName),
      path.join(repoRoot(), 'games', game.id, 'art', fileName),
    ].find((candidate) => fs.existsSync(candidate));
    if (assetGuess) return assetGuess;
    return url;
  }
  if (fs.existsSync(url)) return url;
  const relative = path.join(repoRoot(), url);
  if (fs.existsSync(relative)) return relative;
  return url;
}

function localizeCatalog(parsed) {
  if (!config.localMode) return parsed;
  return {
    ...parsed,
    games: parsed.games.map((game) => ({
      ...game,
      thumbnail: rewriteLocalUrl(game.thumbnail, game),
      hero: rewriteLocalUrl(game.hero, game),
      downloadUrl: rewriteLocalUrl(game.downloadUrl, game),
    })),
  };
}

function artUrl(game, kind) {
  return `dans-art://${game.id}/${kind}`;
}

function readPlayState() {
  return readJson(playStatePath, {});
}

function markPlayed(gameId) {
  const state = readPlayState();
  state[gameId] = { lastPlayed: new Date().toISOString() };
  writeJsonAtomic(playStatePath, state);
}

function gameView(game) {
  const installedVersion = library.installedVersion(game.id);
  const previousVersion = library.previousVersion(game.id);
  const pending = library.readPending(game.id);
  const progress = gameProgress.get(game.id) || null;
  const error = gameErrors.get(game.id) || null;
  const play = readPlayState()[game.id] || {};
  let status = 'missing';
  if (error) status = 'error';
  else if (progress && progress.phase) status = 'downloading';
  else if (pending) status = 'pending';
  else if (installedVersion) status = 'ready';

  return {
    ...game,
    thumbnail: artUrl(game, 'thumbnail'),
    hero: artUrl(game, 'hero'),
    installedVersion,
    previousVersion,
    pendingVersion: pending ? pending.version : null,
    status,
    progress,
    error,
    lastPlayed: play.lastPlayed || null,
    versionLine: formatVersionLine({
      version: installedVersion || game.latestVersion,
      releaseDate: game.releaseDate,
      lastPlayed: play.lastPlayed || null,
    }),
    running: runningGames.has(game.id),
  };
}

function currentState() {
  const games = catalog.games.map(gameView);
  if (!selectedGameId && games[0]) selectedGameId = games[0].id;
  return {
    appName: config.appName,
    launcherVersion: app.getVersion(),
    launcherUpdate,
    catalogError,
    catalogUpdatedAt: catalog.updatedAt,
    localMode: Boolean(config.localMode),
    selectedGameId,
    games,
    newestBuilds: newestBuilds(catalog, 8).map((row) => ({
      ...row,
      thumbnail: `dans-art://${row.gameId}/thumbnail`,
    })),
    dataRoot,
  };
}

function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('state', currentState());
  }
}

function resolveArtFile(game, kind) {
  const source = kind === 'hero' ? game.hero : game.thumbnail;
  if (!source) return null;
  if (source.startsWith('file:')) return require('url').fileURLToPath(source);
  if (!source.includes('://') && fs.existsSync(source)) return source;
  const cached = path.join(paths.art, game.id, `${kind}${path.extname(source.split('?')[0]) || '.png'}`);
  if (fs.existsSync(cached)) return cached;
  const bundled = [
    path.join(repoRoot(), 'assets', 'games', game.id, `${kind}.png`),
    path.join(repoRoot(), 'assets', 'games', game.id, `${kind}.jpg`),
    path.join(repoRoot(), 'games', game.id, 'art', `${kind}.png`),
  ].find((candidate) => fs.existsSync(candidate));
  return bundled || cached;
}

async function cacheArt(game) {
  for (const kind of ['thumbnail', 'hero']) {
    const source = kind === 'hero' ? game.hero : game.thumbnail;
    if (!source) continue;
    const ext = path.extname(source.split('?')[0]) || '.png';
    const dest = path.join(paths.art, game.id, `${kind}${ext}`);
    ensureDir(path.dirname(dest));
    try {
      if (source.startsWith('http://') || source.startsWith('https://')) {
        const response = await fetch(source);
        if (!response.ok) continue;
        fs.writeFileSync(dest, Buffer.from(await response.arrayBuffer()));
      } else {
        const local = source.startsWith('file:')
          ? require('url').fileURLToPath(source)
          : source;
        if (fs.existsSync(local) && path.resolve(local) !== path.resolve(dest)) {
          fs.copyFileSync(local, dest);
        }
      }
    } catch {
      // Art is decorative; keep going if a download fails.
    }
  }
}

async function loadCatalog() {
  catalogError = null;
  const catalogUrl = config.localMode ? localCatalogPath() : config.catalogUrl;
  try {
    if (config.localMode) {
      catalog = localizeCatalog(parseCatalog(fs.readFileSync(catalogUrl, 'utf8')));
    } else {
      catalog = await fetchCatalog(catalogUrl, { cachePath: catalogCachePath });
      if (catalog.fetchError) catalogError = catalog.fetchError;
    }
  } catch (error) {
    catalogError = error.message;
    if (fs.existsSync(catalogCachePath)) {
      catalog = parseCatalog(fs.readFileSync(catalogCachePath, 'utf8'));
    } else if (fs.existsSync(localCatalogPath())) {
      catalog = localizeCatalog(parseCatalog(fs.readFileSync(localCatalogPath(), 'utf8')));
    }
  }
  if (!selectedGameId && catalog.games[0]) selectedGameId = catalog.games[0].id;
  broadcastState();
}

async function syncGames() {
  if (syncing) return;
  syncing = true;
  try {
    for (const game of catalog.games) {
      await cacheArt(game);
    }
    const results = await syncCatalogGames(library, catalog);
    for (const result of results) {
      gameProgress.delete(result.gameId);
      if (result.ok) gameErrors.delete(result.gameId);
      else gameErrors.set(result.gameId, result.error);
    }
    for (const game of catalog.games) {
      library.applyPendingIfSafe(game.id);
    }
  } finally {
    syncing = false;
    broadcastState();
  }
}

async function refreshAll() {
  await loadCatalog();
  await syncGames();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 1100,
    minHeight: 680,
    frame: false,
    backgroundColor: '#07111f',
    title: config.appName,
    icon: bundledPath('assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerProtocols() {
  protocol.handle('dans-art', async (request) => {
    const url = new URL(request.url);
    const game = catalog.games.find((item) => item.id === url.hostname);
    if (!game) return new Response('Not found', { status: 404 });
    const kind = url.pathname.replace(/^\/+/, '') || 'thumbnail';
    const filePath = resolveArtFile(game, kind);
    if (!filePath || !fs.existsSync(filePath)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(filePath).toString());
  });

  registerGameProtocol(session.defaultSession);
}

function registerGameProtocol(ses) {
  if (ses.protocol.isProtocolHandled('dans-game')) return;
  ses.protocol.handle('dans-game', async (request) => {
    try {
      const url = new URL(request.url);
      const gameId = url.hostname || url.host;
      const installPath = library.currentInstallPath(gameId);
      if (!installPath) return new Response('Game is not installed', { status: 404 });
      let relative = decodeURIComponent(url.pathname || '/').replace(/^\/+/, '');
      if (!relative) relative = 'index.html';
      const filePath = path.normalize(path.join(installPath, relative));
      if (!isInside(installPath, filePath) || !fs.existsSync(filePath)) {
        return new Response('Not found', { status: 404 });
      }
      const data = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const types = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
        '.json': 'application/json',
        '.wasm': 'application/wasm',
        '.mp3': 'audio/mpeg',
        '.ogg': 'audio/ogg',
        '.wav': 'audio/wav',
      };
      return new Response(data, {
        headers: { 'content-type': types[ext] || 'application/octet-stream' },
      });
    } catch (error) {
      return new Response(String(error), { status: 500 });
    }
  });
}

function findGame(gameId) {
  const game = catalog.games.find((item) => item.id === gameId);
  if (!game) throw new Error(`Unknown game: ${gameId}`);
  return game;
}

async function launchWebGame(game, version) {
  const installPath = version
    ? library.versionPath(game.id, version)
    : library.currentInstallPath(game.id);
  if (!installPath || !fs.existsSync(installPath)) {
    throw new Error(`${game.title} is still downloading`);
  }

  const partition = `persist:dans-game-${game.id}`;
  registerGameProtocol(session.fromPartition(partition));

  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    backgroundColor: '#000000',
    title: game.title,
    autoHideMenuBar: true,
    icon: bundledPath('assets', 'icon.png'),
    webPreferences: {
      partition,
      preload: path.join(__dirname, '..', 'preload', 'game-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  runningGames.set(game.id, { type: 'web', window: win, version: version || library.installedVersion(game.id) });
  markPlayed(game.id);
  broadcastState();

  win.on('closed', () => {
    runningGames.delete(game.id);
    library.applyPendingIfSafe(game.id);
    broadcastState();
  });

  const entry = game.entryPoint.replace(/\\/g, '/');
  if (version && version !== library.installedVersion(game.id)) {
    await win.loadFile(path.join(installPath, entry));
  } else {
    await win.loadURL(`dans-game://${game.id}/${entry}`);
  }
}

function launchExeGame(game, version) {
  const installPath = version
    ? library.versionPath(game.id, version)
    : library.currentInstallPath(game.id);
  if (!installPath) throw new Error(`${game.title} is still downloading`);
  const exePath = path.join(installPath, game.entryPoint);
  if (!fs.existsSync(exePath)) throw new Error(`Missing executable ${game.entryPoint}`);

  const child = spawn(exePath, [], {
    cwd: installPath,
    env: {
      ...process.env,
      DANS_LAUNCHER_SAVE_DIR: library.saveDir(game.id),
      DANS_LAUNCHER_GAME_ID: game.id,
    },
    stdio: 'ignore',
    windowsHide: false,
  });

  runningGames.set(game.id, { type: 'exe', child, version: version || library.installedVersion(game.id) });
  markPlayed(game.id);
  broadcastState();

  child.on('exit', () => {
    runningGames.delete(game.id);
    library.applyPendingIfSafe(game.id);
    broadcastState();
  });
}

async function setupAutoUpdate() {
  if (!app.isPackaged) {
    launcherUpdate = {
      status: 'dev',
      latestVersion: app.getVersion(),
      message: `Launcher ${app.getVersion()}, latest version`,
    };
    broadcastState();
    return;
  }

  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: config.githubOwner,
      repo: config.githubRepo,
    });

    autoUpdater.on('checking-for-update', () => {
      launcherUpdate = { status: 'checking', latestVersion: null, message: `Launcher ${app.getVersion()}` };
      broadcastState();
    });
    autoUpdater.on('update-available', (info) => {
      launcherUpdate = {
        status: 'downloading',
        latestVersion: info.version,
        message: `Launcher ${app.getVersion()}, updating to ${info.version}`,
      };
      broadcastState();
    });
    autoUpdater.on('update-not-available', () => {
      launcherUpdate = {
        status: 'current',
        latestVersion: app.getVersion(),
        message: `Launcher ${app.getVersion()}, latest version`,
      };
      broadcastState();
    });
    autoUpdater.on('update-downloaded', (info) => {
      launcherUpdate = {
        status: 'ready',
        latestVersion: info.version,
        message: `Launcher update ${info.version} ready`,
      };
      broadcastState();
      // Install on quit so a running game is never interrupted.
    });
    autoUpdater.on('error', (error) => {
      launcherUpdate = {
        status: 'error',
        latestVersion: null,
        message: `Launcher ${app.getVersion()}`,
      };
      catalogError = catalogError || error.message;
      broadcastState();
    });

    await autoUpdater.checkForUpdates();
    setInterval(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, config.catalogPollIntervalMs);
  } catch (error) {
    launcherUpdate = {
      status: 'error',
      latestVersion: null,
      message: `Launcher ${app.getVersion()}`,
    };
  }
}

function registerIpc() {
  ipcMain.handle('get-state', () => currentState());
  ipcMain.handle('select-game', (_event, gameId) => {
    selectedGameId = gameId;
    broadcastState();
    return currentState();
  });
  ipcMain.handle('play-game', async (_event, gameId, options = {}) => {
    const game = findGame(gameId);
    if (runningGames.has(gameId)) {
      const running = runningGames.get(gameId);
      if (running.window) running.window.focus();
      return currentState();
    }
    if (!library.currentInstallPath(gameId) && !options.version) {
      await library.syncGame(game);
    }
    if (game.type === 'web') await launchWebGame(game, options.version);
    else launchExeGame(game, options.version);
    return currentState();
  });
  ipcMain.handle('open-folder', async (_event, gameId) => {
    const folder = library.currentInstallPath(gameId) || gamePaths(dataRoot, gameId).gameRoot;
    ensureDir(folder);
    await shell.openPath(folder);
  });
  ipcMain.handle('rollback-game', (_event, gameId) => {
    library.rollback(gameId);
    broadcastState();
    return currentState();
  });
  ipcMain.handle('open-external', async (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) await shell.openExternal(url);
  });
  ipcMain.handle('get-settings', () => ({
    catalogUrl: config.localMode ? localCatalogPath() : config.catalogUrl,
    releasesPageUrl: config.releasesPageUrl,
    dataRoot,
    pollIntervalMs: config.catalogPollIntervalMs,
    localMode: Boolean(config.localMode),
    configPath: config.configPath,
  }));
  ipcMain.handle('refresh-catalog', async () => {
    await refreshAll();
    return currentState();
  });
  ipcMain.on('window-min', () => mainWindow && mainWindow.minimize());
  ipcMain.on('window-max', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window-close', () => mainWindow && mainWindow.close());

  ipcMain.on('game-id', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    for (const [gameId, running] of runningGames.entries()) {
      if (running.window === win) {
        event.returnValue = gameId;
        return;
      }
    }
    event.returnValue = '';
  });
  ipcMain.on('game-save-dir', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    for (const [gameId, running] of runningGames.entries()) {
      if (running.window === win) {
        event.returnValue = library.saveDir(gameId);
        return;
      }
    }
    event.returnValue = '';
  });
  ipcMain.handle('game-read-save', (event, name) => {
    const gameId = gameIdForContents(event.sender);
    if (!gameId) throw new Error('Unknown game window');
    const filePath = safeSavePath(gameId, name);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath, 'utf8');
  });
  ipcMain.handle('game-write-save', (event, name, contents) => {
    const gameId = gameIdForContents(event.sender);
    if (!gameId) throw new Error('Unknown game window');
    const filePath = safeSavePath(gameId, name);
    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, String(contents ?? ''), 'utf8');
    return true;
  });
}

function gameIdForContents(contents) {
  const win = BrowserWindow.fromWebContents(contents);
  for (const [gameId, running] of runningGames.entries()) {
    if (running.window === win) return gameId;
  }
  return null;
}

function safeSavePath(gameId, name) {
  const base = library.saveDir(gameId);
  const cleaned = String(name || 'save.json').replace(/\\/g, '/');
  if (cleaned.includes('..') || path.isAbsolute(cleaned)) {
    throw new Error('Invalid save name');
  }
  const filePath = path.join(base, cleaned);
  if (!isInside(base, filePath)) throw new Error('Invalid save name');
  return filePath;
}

app.whenReady().then(async () => {
  registerProtocols();
  registerIpc();
  createMainWindow();
  await refreshAll();
  await setupAutoUpdate();
  pollTimer = setInterval(() => {
    refreshAll().catch((error) => {
      catalogError = error.message;
      broadcastState();
    });
  }, config.catalogPollIntervalMs);
});

app.on('window-all-closed', () => {
  if (pollTimer) clearInterval(pollTimer);
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  for (const running of runningGames.values()) {
    if (running.child && !running.child.killed) running.child.kill();
  }
});

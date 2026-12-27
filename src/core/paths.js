'use strict';

const os = require('os');
const path = require('path');

function defaultDataRoot(config = {}) {
  if (process.env.DANS_LAUNCHER_HOME) return process.env.DANS_LAUNCHER_HOME;
  const folder = config.libraryFolderName || 'Dans Launcher';
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, folder);
  }
  return path.join(os.homedir(), '.local', 'share', 'dans-launcher');
}

function libraryPaths(root) {
  return {
    root,
    library: path.join(root, 'library'),
    saves: path.join(root, 'saves'),
    cache: path.join(root, 'cache'),
    downloads: path.join(root, 'cache', 'downloads'),
    art: path.join(root, 'cache', 'art'),
    state: path.join(root, 'state'),
  };
}

function gamePaths(root, gameId) {
  const paths = libraryPaths(root);
  const gameRoot = path.join(paths.library, gameId);
  return {
    ...paths,
    gameRoot,
    versions: path.join(gameRoot, 'versions'),
    staging: path.join(gameRoot, 'staging'),
    currentFile: path.join(gameRoot, 'current.json'),
    pendingFile: path.join(gameRoot, 'pending.json'),
    saveDir: path.join(paths.saves, gameId),
  };
}

function versionDir(root, gameId, version) {
  return path.join(gamePaths(root, gameId).versions, version);
}

module.exports = {
  defaultDataRoot,
  libraryPaths,
  gamePaths,
  versionDir,
};

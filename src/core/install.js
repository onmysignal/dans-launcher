'use strict';

const fs = require('fs');
const path = require('path');
const extractZip = require('extract-zip');
const { downloadToFile } = require('./download');
const { verifySha256 } = require('./hash');
const { isNewer, normalizeVersion } = require('./versions');
const {
  ensureDir,
  readJson,
  writeJsonAtomic,
  rmDir,
  isInside,
  listDirs,
} = require('./fsutil');
const { gamePaths, versionDir } = require('./paths');

class GameLibrary {
  constructor(options) {
    this.root = options.root;
    this.isGameRunning = options.isGameRunning || (() => false);
    this.onProgress = options.onProgress || (() => {});
    this.download = options.download || downloadToFile;
  }

  readCurrent(gameId) {
    return readJson(gamePaths(this.root, gameId).currentFile, null);
  }

  readPending(gameId) {
    return readJson(gamePaths(this.root, gameId).pendingFile, null);
  }

  installedVersion(gameId) {
    const current = this.readCurrent(gameId);
    return current && current.version ? current.version : null;
  }

  previousVersion(gameId) {
    const current = this.readCurrent(gameId);
    return current && current.previousVersion ? current.previousVersion : null;
  }

  versionPath(gameId, version) {
    return versionDir(this.root, gameId, version);
  }

  currentInstallPath(gameId) {
    const version = this.installedVersion(gameId);
    if (!version) return null;
    const dir = this.versionPath(gameId, version);
    return fs.existsSync(dir) ? dir : null;
  }

  saveDir(gameId) {
    const dir = gamePaths(this.root, gameId).saveDir;
    ensureDir(dir);
    return dir;
  }

  async syncGame(game) {
    const current = this.installedVersion(game.id);
    if (current && !isNewer(game.latestVersion, current) && this.currentInstallPath(game.id)) {
      this.applyPendingIfSafe(game.id);
      return { status: 'up-to-date', version: current };
    }

    await this.downloadVerifyAndStage(game);

    if (this.isGameRunning(game.id)) {
      writeJsonAtomic(gamePaths(this.root, game.id).pendingFile, {
        version: game.latestVersion,
        sha256: game.sha256,
        queuedAt: new Date().toISOString(),
      });
      return { status: 'pending', version: game.latestVersion, currentVersion: current };
    }

    this.activate(game.id, game.latestVersion);
    return { status: current ? 'updated' : 'installed', version: game.latestVersion };
  }

  async downloadVerifyAndStage(game) {
    const paths = gamePaths(this.root, game.id);
    ensureDir(paths.downloads);
    ensureDir(paths.staging);
    ensureDir(paths.versions);
    ensureDir(paths.saveDir);

    const zipPath = path.join(paths.downloads, `${game.id}-${game.latestVersion}.zip`);
    this.onProgress({ gameId: game.id, phase: 'download', received: 0, total: game.size || 0 });
    await this.download(game.downloadUrl, zipPath, {
      onProgress: ({ received, total }) => {
        this.onProgress({
          gameId: game.id,
          phase: 'download',
          received,
          total: total || game.size || 0,
        });
      },
    });

    this.onProgress({ gameId: game.id, phase: 'verify', received: 1, total: 1 });
    await verifySha256(zipPath, game.sha256);

    const staged = path.join(paths.staging, game.latestVersion);
    rmDir(staged);
    ensureDir(staged);
    await extractZipSafe(zipPath, staged);

    const entry = path.join(staged, game.entryPoint);
    if (!fs.existsSync(entry)) {
      rmDir(staged);
      throw new Error(`Game ${game.id} is missing entry point ${game.entryPoint}`);
    }

    const finalDir = this.versionPath(game.id, game.latestVersion);
    rmDir(finalDir);
    fs.renameSync(staged, finalDir);
    return finalDir;
  }

  activate(gameId, version) {
    const normalized = normalizeVersion(version);
    const dir = this.versionPath(gameId, normalized);
    if (!fs.existsSync(dir)) {
      throw new Error(`Cannot activate ${gameId} ${normalized}: files are missing`);
    }
    const previous = this.readCurrent(gameId);
    const previousVersion =
      previous && previous.version && previous.version !== normalized
        ? previous.version
        : previous && previous.previousVersion
          ? previous.previousVersion
          : null;

    writeJsonAtomic(gamePaths(this.root, gameId).currentFile, {
      version: normalized,
      previousVersion,
      activatedAt: new Date().toISOString(),
    });
    fs.rmSync(gamePaths(this.root, gameId).pendingFile, { force: true });
    this.pruneOldVersions(gameId);
    return this.readCurrent(gameId);
  }

  applyPendingIfSafe(gameId) {
    const pending = this.readPending(gameId);
    if (!pending || !pending.version) return false;
    if (this.isGameRunning(gameId)) return false;
    this.activate(gameId, pending.version);
    return true;
  }

  rollback(gameId) {
    if (this.isGameRunning(gameId)) {
      throw new Error('Cannot roll back while the game is running');
    }
    const current = this.readCurrent(gameId);
    if (!current || !current.previousVersion) {
      throw new Error(`No previous version is available for ${gameId}`);
    }
    const previousDir = this.versionPath(gameId, current.previousVersion);
    if (!fs.existsSync(previousDir)) {
      throw new Error(`Previous version files are missing for ${gameId}`);
    }
    writeJsonAtomic(gamePaths(this.root, gameId).currentFile, {
      version: current.previousVersion,
      previousVersion: current.version,
      activatedAt: new Date().toISOString(),
      rolledBackFrom: current.version,
    });
    fs.rmSync(gamePaths(this.root, gameId).pendingFile, { force: true });
    return this.readCurrent(gameId);
  }

  pruneOldVersions(gameId) {
    const current = this.readCurrent(gameId);
    if (!current) return;
    const keep = new Set([current.version, current.previousVersion].filter(Boolean));
    const versionsRoot = gamePaths(this.root, gameId).versions;
    for (const name of listDirs(versionsRoot)) {
      if (!keep.has(name)) rmDir(path.join(versionsRoot, name));
    }
  }
}

async function extractZipSafe(zipPath, destDir) {
  ensureDir(destDir);
  await extractZip(zipPath, {
    dir: destDir,
    onEntry: (entry) => {
      const target = path.join(destDir, entry.fileName);
      if (!isInside(destDir, target)) {
        throw new Error(`Refusing to extract unsafe path: ${entry.fileName}`);
      }
    },
  });
}

module.exports = {
  GameLibrary,
  extractZipSafe,
};

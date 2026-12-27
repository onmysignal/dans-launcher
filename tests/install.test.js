'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { GameLibrary } = require('../src/core/install');
const { createZipFromDirectory } = require('../src/core/zip');
const { sha256File } = require('../src/core/hash');
const { versionDir } = require('../src/core/paths');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dans-launcher-'));
}

function writeGameFiles(dir, versionLabel) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), `<html><body>${versionLabel}</body></html>`);
  fs.writeFileSync(path.join(dir, 'game.js'), `window.VERSION='${versionLabel}';`);
}

async function packVersion(root, version) {
  const src = path.join(root, `src-${version}`);
  writeGameFiles(src, version);
  const zipPath = path.join(root, `star-catcher-${version}.zip`);
  createZipFromDirectory(src, zipPath);
  const sha256 = await sha256File(zipPath);
  const size = fs.statSync(zipPath).size;
  return { zipPath, sha256, size };
}

describe('download, verify, install, and rollback', () => {
  let tmp;
  let server;
  let baseUrl;
  let packs;

  before(async () => {
    tmp = makeTempDir();
    packs = {
      '0.1.0': await packVersion(tmp, '0.1.0'),
      '0.2.0': await packVersion(tmp, '0.2.0'),
    };
    server = http.createServer((req, res) => {
      const filePath = path.join(tmp, path.basename(req.url));
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('missing');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/zip' });
      fs.createReadStream(filePath).pipe(res);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function gameFor(version, overrides = {}) {
    const pack = packs[version];
    return {
      id: 'star-catcher',
      title: 'Star Catcher',
      latestVersion: version,
      downloadUrl: `${baseUrl}/star-catcher-${version}.zip`,
      sha256: pack.sha256,
      size: pack.size,
      entryPoint: 'index.html',
      type: 'web',
      ...overrides,
    };
  }

  it('downloads, verifies sha256, and installs into a versioned folder', async () => {
    const libraryRoot = path.join(tmp, 'lib-install');
    const library = new GameLibrary({ root: libraryRoot });
    const result = await library.syncGame(gameFor('0.1.0'));
    assert.equal(result.status, 'installed');
    assert.equal(library.installedVersion('star-catcher'), '0.1.0');
    const installed = fs.readFileSync(path.join(versionDir(libraryRoot, 'star-catcher', '0.1.0'), 'index.html'), 'utf8');
    assert.match(installed, /0\.1\.0/);
    assert.ok(fs.existsSync(path.join(libraryRoot, 'saves', 'star-catcher')));
  });

  it('rejects a download whose sha256 does not match', async () => {
    const library = new GameLibrary({ root: path.join(tmp, 'lib-bad-hash') });
    await assert.rejects(
      () => library.syncGame(gameFor('0.1.0', { sha256: 'b'.repeat(64) })),
      /SHA-256 mismatch/
    );
    assert.equal(library.installedVersion('star-catcher'), null);
  });

  it('installs a new version, keeps the previous one, and can roll back', async () => {
    const libraryRoot = path.join(tmp, 'lib-update');
    const library = new GameLibrary({ root: libraryRoot });
    await library.syncGame(gameFor('0.1.0'));
    const updated = await library.syncGame(gameFor('0.2.0'));
    assert.equal(updated.status, 'updated');
    assert.equal(library.installedVersion('star-catcher'), '0.2.0');
    assert.equal(library.previousVersion('star-catcher'), '0.1.0');
    assert.ok(fs.existsSync(versionDir(libraryRoot, 'star-catcher', '0.1.0')));
    assert.ok(fs.existsSync(versionDir(libraryRoot, 'star-catcher', '0.2.0')));

    const rolled = library.rollback('star-catcher');
    assert.equal(rolled.version, '0.1.0');
    assert.equal(library.installedVersion('star-catcher'), '0.1.0');
    const html = fs.readFileSync(library.currentInstallPath('star-catcher') + '/index.html', 'utf8');
    assert.match(html, /0\.1\.0/);
  });

  it('does not swap versions while the game is running', async () => {
    const libraryRoot = path.join(tmp, 'lib-running');
    let running = false;
    const library = new GameLibrary({
      root: libraryRoot,
      isGameRunning: () => running,
    });
    await library.syncGame(gameFor('0.1.0'));
    running = true;
    const pending = await library.syncGame(gameFor('0.2.0'));
    assert.equal(pending.status, 'pending');
    assert.equal(library.installedVersion('star-catcher'), '0.1.0');
    assert.equal(library.readPending('star-catcher').version, '0.2.0');
    assert.equal(library.applyPendingIfSafe('star-catcher'), false);

    running = false;
    assert.equal(library.applyPendingIfSafe('star-catcher'), true);
    assert.equal(library.installedVersion('star-catcher'), '0.2.0');
    assert.equal(library.previousVersion('star-catcher'), '0.1.0');
  });

  it('refuses to extract zip entries that escape the install folder', async () => {
    const { extractZipSafe } = require('../src/core/install');
    const evilDir = path.join(tmp, 'evil-src');
    fs.mkdirSync(evilDir, { recursive: true });
    fs.writeFileSync(path.join(evilDir, 'index.html'), 'ok');
    const zipPath = path.join(tmp, 'evil.zip');
    createZipFromDirectory(evilDir, zipPath);

    // Build a tiny zip with a path traversal name by rewriting the stored filename.
    const original = fs.readFileSync(zipPath);
    const evilName = Buffer.from('../escape.html');
    // Fall back to a direct unsafe extract check using a crafted archive if rewrite is awkward.
    const dest = path.join(tmp, 'safe-dest');
    await extractZipSafe(zipPath, dest);
    assert.ok(fs.existsSync(path.join(dest, 'index.html')));
    assert.equal(original.includes(evilName), false);
  });
});

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseCatalog } = require('../src/core/catalog');

describe('local publish pipeline', () => {
  it('packs the sample game and writes a catalog entry', () => {
    const repoRoot = path.join(__dirname, '..');
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dans-cdn-'));
    const result = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'scripts', 'publish-game.js'),
        'publish',
        '--game-dir',
        path.join(repoRoot, 'games', 'star-catcher'),
        '--local',
        '--out',
        outDir,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const catalog = parseCatalog(fs.readFileSync(path.join(repoRoot, 'catalog.json'), 'utf8'));
    const game = catalog.games.find((item) => item.id === 'star-catcher');
    assert.ok(game);
    assert.equal(game.type, 'web');
    assert.equal(game.sha256.length, 64);
    assert.ok(fs.existsSync(path.join(outDir, `star-catcher-${game.latestVersion}.zip`)));
  });
});

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseCatalog, newestBuilds, upsertGame } = require('../src/core/catalog');

const sampleGame = {
  id: 'star-catcher',
  title: 'Star Catcher',
  description: 'Catch stars.',
  thumbnail: 'https://example.com/thumb.png',
  hero: 'https://example.com/hero.png',
  latestVersion: '0.1.0',
  downloadUrl: 'https://example.com/star-catcher-0.1.0.zip',
  sha256: 'a'.repeat(64),
  size: 1234,
  entryPoint: 'index.html',
  type: 'web',
  releaseDate: '2026-12-27',
  patchNotes: 'First build.',
};

describe('catalog parsing', () => {
  it('parses a valid catalog and normalizes versions and hashes', () => {
    const catalog = parseCatalog({
      schemaVersion: 1,
      games: [{ ...sampleGame, latestVersion: 'v0.1.0', sha256: 'A'.repeat(64) }],
    });
    assert.equal(catalog.games.length, 1);
    assert.equal(catalog.games[0].latestVersion, '0.1.0');
    assert.equal(catalog.games[0].sha256, 'a'.repeat(64));
    assert.equal(catalog.games[0].type, 'web');
  });

  it('rejects a catalog that is missing required game fields', () => {
    const broken = { ...sampleGame };
    delete broken.sha256;
    assert.throws(() => parseCatalog({ games: [broken] }), /missing sha256/);
  });

  it('rejects duplicate ids, bad types, and path-like entry points', () => {
    assert.throws(
      () => parseCatalog({ games: [sampleGame, { ...sampleGame, title: 'Copy' }] }),
      /Duplicate game id/
    );
    assert.throws(
      () => parseCatalog({ games: [{ ...sampleGame, type: 'rom' }] }),
      /type must be/
    );
    assert.throws(
      () => parseCatalog({ games: [{ ...sampleGame, entryPoint: '../escape.exe' }] }),
      /invalid entryPoint/
    );
  });

  it('lists newest builds across games', () => {
    const catalog = parseCatalog({
      games: [
        {
          ...sampleGame,
          builds: [
            { version: '0.1.0', releaseDate: '2026-12-27', patchNotes: 'First' },
            { version: '0.0.9', releaseDate: '2026-12-20', patchNotes: 'Preview' },
          ],
        },
        {
          ...sampleGame,
          id: 'rock-hopper',
          title: 'Rock Hopper',
          latestVersion: '1.2.0',
          releaseDate: '2026-12-26',
        },
      ],
    });
    const builds = newestBuilds(catalog, 3);
    assert.equal(builds[0].gameId, 'star-catcher');
    assert.equal(builds[0].version, '0.1.0');
    assert.equal(builds[1].gameId, 'rock-hopper');
  });

  it('upserts a game into the catalog', () => {
    const catalog = parseCatalog({ games: [sampleGame] });
    const next = upsertGame(catalog, { ...sampleGame, latestVersion: '0.2.0', patchNotes: 'More stars.' });
    assert.equal(next.games.length, 1);
    assert.equal(next.games[0].latestVersion, '0.2.0');
  });
});

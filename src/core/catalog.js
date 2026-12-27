'use strict';

const { isValidVersion, normalizeVersion } = require('./versions');

const REQUIRED_GAME_FIELDS = [
  'id',
  'title',
  'description',
  'thumbnail',
  'hero',
  'latestVersion',
  'downloadUrl',
  'sha256',
  'size',
  'entryPoint',
  'type',
  'releaseDate',
  'patchNotes',
];

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function parseCatalog(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Catalog must be a JSON object');
  }
  if (!Array.isArray(data.games)) {
    throw new Error('Catalog is missing a games array');
  }

  const games = data.games.map((game, index) => normalizeGame(game, index));
  const ids = new Set();
  for (const game of games) {
    if (ids.has(game.id)) {
      throw new Error(`Duplicate game id: ${game.id}`);
    }
    ids.add(game.id);
  }

  return {
    schemaVersion: Number(data.schemaVersion) || 1,
    updatedAt: isNonEmptyString(data.updatedAt) ? data.updatedAt : null,
    games,
  };
}

function normalizeGame(game, index) {
  if (!game || typeof game !== 'object' || Array.isArray(game)) {
    throw new Error(`Game at index ${index} must be an object`);
  }

  for (const field of REQUIRED_GAME_FIELDS) {
    if (game[field] === undefined || game[field] === null || game[field] === '') {
      throw new Error(`Game at index ${index} is missing ${field}`);
    }
  }

  if (!ID_RE.test(game.id)) {
    throw new Error(`Game id "${game.id}" must be lowercase letters, numbers, and hyphens`);
  }
  if (!isValidVersion(game.latestVersion)) {
    throw new Error(`Game ${game.id} has an invalid latestVersion`);
  }
  if (!SHA256_RE.test(String(game.sha256))) {
    throw new Error(`Game ${game.id} has an invalid sha256`);
  }
  const size = Number(game.size);
  if (!Number.isFinite(size) || size < 0) {
    throw new Error(`Game ${game.id} has an invalid size`);
  }
  if (game.type !== 'web' && game.type !== 'exe') {
    throw new Error(`Game ${game.id} type must be "web" or "exe"`);
  }
  if (!DATE_RE.test(String(game.releaseDate))) {
    throw new Error(`Game ${game.id} releaseDate must be YYYY-MM-DD`);
  }
  if (!isNonEmptyString(game.entryPoint) || game.entryPoint.includes('..')) {
    throw new Error(`Game ${game.id} has an invalid entryPoint`);
  }

  const builds = Array.isArray(game.builds)
    ? game.builds.map((build, buildIndex) => normalizeBuild(game.id, build, buildIndex))
    : [
        {
          version: normalizeVersion(game.latestVersion),
          releaseDate: String(game.releaseDate),
          patchNotes: String(game.patchNotes),
          downloadUrl: String(game.downloadUrl),
          sha256: String(game.sha256).toLowerCase(),
          size,
        },
      ];

  return {
    id: game.id,
    title: String(game.title),
    description: String(game.description),
    thumbnail: String(game.thumbnail),
    hero: String(game.hero),
    latestVersion: normalizeVersion(game.latestVersion),
    downloadUrl: String(game.downloadUrl),
    sha256: String(game.sha256).toLowerCase(),
    size,
    entryPoint: String(game.entryPoint).replace(/\\/g, '/'),
    type: game.type,
    releaseDate: String(game.releaseDate),
    patchNotes: String(game.patchNotes),
    fullNotesUrl: isNonEmptyString(game.fullNotesUrl) ? String(game.fullNotesUrl) : null,
    builds,
  };
}

function normalizeBuild(gameId, build, index) {
  if (!build || typeof build !== 'object') {
    throw new Error(`Game ${gameId} build at index ${index} must be an object`);
  }
  if (!isValidVersion(build.version)) {
    throw new Error(`Game ${gameId} build at index ${index} has an invalid version`);
  }
  return {
    version: normalizeVersion(build.version),
    releaseDate: isNonEmptyString(build.releaseDate) ? String(build.releaseDate) : null,
    patchNotes: build.patchNotes == null ? '' : String(build.patchNotes),
    downloadUrl: build.downloadUrl == null ? null : String(build.downloadUrl),
    sha256: build.sha256 == null ? null : String(build.sha256).toLowerCase(),
    size: build.size == null ? null : Number(build.size),
  };
}

function newestBuilds(catalog, limit = 8) {
  const rows = [];
  for (const game of catalog.games) {
    const builds = game.builds && game.builds.length ? game.builds : [];
    for (const build of builds) {
      rows.push({
        gameId: game.id,
        title: game.title,
        thumbnail: game.thumbnail,
        version: build.version,
        releaseDate: build.releaseDate || game.releaseDate,
        patchNotes: build.patchNotes || game.patchNotes,
      });
    }
  }
  rows.sort((a, b) => {
    const dateCmp = String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(b.version).localeCompare(String(a.version), undefined, { numeric: true });
  });
  return rows.slice(0, limit);
}

function upsertGame(catalog, game) {
  const parsed = parseCatalog({
    schemaVersion: catalog.schemaVersion || 1,
    updatedAt: catalog.updatedAt,
    games: catalog.games || [],
  });
  const nextGame = normalizeGame(game, 0);
  const index = parsed.games.findIndex((item) => item.id === nextGame.id);
  if (index >= 0) parsed.games[index] = nextGame;
  else parsed.games.push(nextGame);
  parsed.updatedAt = new Date().toISOString();
  return parsed;
}

module.exports = {
  REQUIRED_GAME_FIELDS,
  parseCatalog,
  newestBuilds,
  upsertGame,
};

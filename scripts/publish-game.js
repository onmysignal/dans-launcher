#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseCatalog, upsertGame } = require('../src/core/catalog');
const { sha256File } = require('../src/core/hash');
const { createZipFromDirectory } = require('../src/core/zip');
const { bumpVersion, normalizeVersion } = require('../src/core/versions');
const { loadConfig } = require('../src/core/config');

function usage() {
  console.log(`Publish or update a game for Dan's Launcher.

Usage:
  node scripts/publish-game.js publish --game-dir <dir> [--local] [--out <dir>]
  node scripts/publish-game.js pack --game-dir <dir> --out <zip>
  node scripts/publish-game.js bump --game-dir <dir> [patch|minor|major]
  node scripts/publish-game.js catalog-entry --game-dir <dir> --zip <zip> --download-url <url>

Options:
  --game-dir   Folder that contains game.json
  --local      Pack the game and update this repo's catalog.json without GitHub
  --out        Output folder for --local, or zip path for pack
  --download-url  Override the catalog download URL
  --notes      Override patch notes
`);
}

function argValue(args, name, fallback = null) {
  const index = args.indexOf(name);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  const prefixed = args.find((arg) => arg.startsWith(`${name}=`));
  if (prefixed) return prefixed.slice(name.length + 1);
  return fallback;
}

function hasFlag(args, name) {
  return args.includes(name);
}

function readGame(gameDir) {
  const metaPath = path.join(gameDir, 'game.json');
  if (!fs.existsSync(metaPath)) {
    throw new Error(`Missing ${metaPath}`);
  }
  const game = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  if (!game.id || !game.version) throw new Error('game.json needs id and version');
  game.version = normalizeVersion(game.version);
  game.type = game.type || 'web';
  game.entryPoint = game.entryPoint || (game.type === 'web' ? 'index.html' : `${game.id}.exe`);
  game.releaseDate = game.releaseDate || new Date().toISOString().slice(0, 10);
  game.patchNotes = game.patchNotes || `Release ${game.version}`;
  game.thumbnail = game.thumbnail || 'art/thumbnail.png';
  game.hero = game.hero || 'art/hero.png';
  return game;
}

function packGame(gameDir, zipPath) {
  const game = readGame(gameDir);
  const entry = path.join(gameDir, game.entryPoint);
  if (!fs.existsSync(entry)) {
    throw new Error(`Missing entry point ${entry}`);
  }
  createZipFromDirectory(gameDir, zipPath, {
    exclude: (rel) =>
      rel === 'game.json' ||
      rel.startsWith('art/') ||
      rel.startsWith('.git/') ||
      rel.startsWith('.github/') ||
      rel.startsWith('node_modules/'),
  });
  return { game, zipPath };
}

async function buildCatalogEntry(gameDir, zipPath, downloadUrl, config) {
  const game = readGame(gameDir);
  const sha256 = await sha256File(zipPath);
  const size = fs.statSync(zipPath).size;
  const ownerRepo = game.repo || `${config.githubOwner}/${game.id}`;
  const thumbName = path.basename(game.thumbnail);
  const heroName = path.basename(game.hero);
  const catalogGame = {
    id: game.id,
    title: game.title,
    description: game.description,
    thumbnail:
      game.thumbnailUrl ||
      `https://raw.githubusercontent.com/${config.githubOwner}/${config.githubRepo}/main/assets/games/${game.id}/${thumbName}`,
    hero:
      game.heroUrl ||
      `https://raw.githubusercontent.com/${config.githubOwner}/${config.githubRepo}/main/assets/games/${game.id}/${heroName}`,
    latestVersion: game.version,
    downloadUrl:
      downloadUrl ||
      `https://github.com/${ownerRepo}/releases/download/v${game.version}/${game.id}-${game.version}.zip`,
    sha256,
    size,
    entryPoint: game.entryPoint,
    type: game.type,
    releaseDate: game.releaseDate,
    patchNotes: game.patchNotes,
    fullNotesUrl: `https://github.com/${ownerRepo}/releases/tag/v${game.version}`,
    builds: [
      {
        version: game.version,
        releaseDate: game.releaseDate,
        patchNotes: game.patchNotes,
        downloadUrl:
          downloadUrl ||
          `https://github.com/${ownerRepo}/releases/download/v${game.version}/${game.id}-${game.version}.zip`,
        sha256,
        size,
      },
    ],
  };
  return catalogGame;
}

function copyArt(gameDir, game, repoRoot) {
  const destDir = path.join(repoRoot, 'assets', 'games', game.id);
  fs.mkdirSync(destDir, { recursive: true });
  for (const kind of ['thumbnail', 'hero']) {
    const src = path.join(gameDir, game[kind]);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(destDir, path.basename(game[kind])));
    }
  }
}

function mergeBuilds(existing, next) {
  const builds = [...(next.builds || [])];
  for (const build of existing && existing.builds ? existing.builds : []) {
    if (!builds.some((item) => item.version === build.version)) builds.push(build);
  }
  next.builds = builds.slice(0, 12);
  return next;
}

async function publishLocal(gameDir, outDir, repoRoot) {
  const config = loadConfig([path.join(repoRoot, 'launcher.config.json')]);
  const game = readGame(gameDir);
  fs.mkdirSync(outDir, { recursive: true });
  const zipName = `${game.id}-${game.version}.zip`;
  const zipPath = path.join(outDir, zipName);
  packGame(gameDir, zipPath);
  copyArt(gameDir, game, repoRoot);

  const catalogPath = path.join(repoRoot, 'catalog.json');
  const current = fs.existsSync(catalogPath)
    ? parseCatalog(fs.readFileSync(catalogPath, 'utf8'))
    : { schemaVersion: 1, updatedAt: null, games: [] };
  const existing = current.games.find((item) => item.id === game.id);
  const entry = mergeBuilds(
    existing,
    await buildCatalogEntry(gameDir, zipPath, null, config)
  );
  const next = upsertGame(current, entry);
  fs.writeFileSync(catalogPath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Packed ${zipPath}`);
  console.log(`Updated ${catalogPath}`);
  console.log(`sha256 ${entry.sha256}`);
  return entry;
}

function githubRequest(method, url, token, body, extraHeaders = {}) {
  const args = ['-sS', '-X', method, '-H', `Authorization: Bearer ${token}`, '-H', 'Accept: application/vnd.github+json', '-H', 'User-Agent: dans-launcher-publish'];
  for (const [key, value] of Object.entries(extraHeaders)) {
    args.push('-H', `${key}: ${value}`);
  }
  if (body && !Buffer.isBuffer(body)) {
    args.push('-H', 'Content-Type: application/json', '-d', JSON.stringify(body));
  }
  args.push(url);
  const result = spawnSync('curl', args, {
    encoding: Buffer.isBuffer(body) ? 'buffer' : 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    input: Buffer.isBuffer(body) ? body : undefined,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr.toString() || 'GitHub request failed');
  }
  return result.stdout;
}

async function publishGithub(gameDir, repoRoot) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.CATALOG_TOKEN;
  if (!token) {
    throw new Error('Set GITHUB_TOKEN or CATALOG_TOKEN to publish to GitHub');
  }
  const config = loadConfig([path.join(repoRoot, 'launcher.config.json')]);
  const game = readGame(gameDir);
  const ownerRepo = process.env.GITHUB_REPOSITORY || game.repo;
  if (!ownerRepo) throw new Error('Set GITHUB_REPOSITORY or game.json repo');

  const tmpDir = path.join(repoRoot, 'dist', 'publish');
  fs.mkdirSync(tmpDir, { recursive: true });
  const zipName = `${game.id}-${game.version}.zip`;
  const zipPath = path.join(tmpDir, zipName);
  packGame(gameDir, zipPath);

  const tag = `v${game.version}`;
  const releaseBody = {
    tag_name: tag,
    name: `${game.title} ${game.version}`,
    body: game.patchNotes,
    draft: false,
    prerelease: false,
  };
  const createdRaw = githubRequest(
    'POST',
    `https://api.github.com/repos/${ownerRepo}/releases`,
    token,
    releaseBody
  );
  const created = JSON.parse(createdRaw.toString());
  if (!created.upload_url) {
    throw new Error(`Could not create release: ${createdRaw}`);
  }

  const uploadUrl = created.upload_url.replace('{?name,label}', `?name=${encodeURIComponent(zipName)}`);
  const zipBytes = fs.readFileSync(zipPath);
  const upload = spawnSync(
    'curl',
    [
      '-sS',
      '-X',
      'POST',
      '-H',
      `Authorization: Bearer ${token}`,
      '-H',
      'Accept: application/vnd.github+json',
      '-H',
      'Content-Type: application/zip',
      '-H',
      'User-Agent: dans-launcher-publish',
      '--data-binary',
      `@${zipPath}`,
      uploadUrl,
    ],
    { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
  );
  if (upload.status !== 0) throw new Error(upload.stderr || 'Asset upload failed');

  const downloadUrl = `https://github.com/${ownerRepo}/releases/download/${tag}/${zipName}`;
  const entry = await buildCatalogEntry(gameDir, zipPath, downloadUrl, config);

  const catalogToken = process.env.CATALOG_TOKEN || token;
  const dispatch = githubRequest(
    'POST',
    `https://api.github.com/repos/${config.githubOwner}/${config.githubRepo}/dispatches`,
    catalogToken,
    {
      event_type: 'catalog-update',
      client_payload: {
        game: entry,
        art: {
          thumbnailPath: game.thumbnail,
          heroPath: game.hero,
        },
      },
    }
  );
  console.log(`Published ${downloadUrl}`);
  console.log(`Dispatched catalog update for ${game.id} ${game.version}`);
  if (dispatch && dispatch.toString().trim()) console.log(dispatch.toString());
  return entry;
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  if (!command || command === '-h' || command === '--help') {
    usage();
    process.exit(command ? 0 : 1);
  }

  const repoRoot = path.join(__dirname, '..');
  const gameDir = path.resolve(argValue(args, '--game-dir', '.'));

  if (command === 'bump') {
    const kind = args[1] && !args[1].startsWith('--') ? args[1] : 'patch';
    const metaPath = path.join(gameDir, 'game.json');
    const game = readGame(gameDir);
    game.version = bumpVersion(game.version, kind);
    game.releaseDate = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(metaPath, `${JSON.stringify(game, null, 2)}\n`);
    console.log(`Bumped ${game.id} to ${game.version}`);
    return;
  }

  if (command === 'pack') {
    const zipPath = path.resolve(argValue(args, '--out', path.join(repoRoot, 'dist', 'game.zip')));
    packGame(gameDir, zipPath);
    console.log(zipPath);
    return;
  }

  if (command === 'catalog-entry') {
    const zipPath = path.resolve(argValue(args, '--zip'));
    const downloadUrl = argValue(args, '--download-url');
    const config = loadConfig([path.join(repoRoot, 'launcher.config.json')]);
    const entry = await buildCatalogEntry(gameDir, zipPath, downloadUrl, config);
    console.log(JSON.stringify(entry, null, 2));
    return;
  }

  if (command === 'publish') {
    if (hasFlag(args, '--local')) {
      const outDir = path.resolve(argValue(args, '--out', path.join(repoRoot, 'dist', 'local-cdn')));
      await publishLocal(gameDir, outDir, repoRoot);
      return;
    }
    await publishGithub(gameDir, repoRoot);
    return;
  }

  usage();
  process.exit(1);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});

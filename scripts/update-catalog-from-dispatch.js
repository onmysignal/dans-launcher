#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { parseCatalog, upsertGame } = require('../src/core/catalog');

function mergeBuilds(existing, next) {
  const builds = [...(next.builds || [])];
  for (const build of existing && existing.builds ? existing.builds : []) {
    if (!builds.some((item) => item.version === build.version)) builds.push(build);
  }
  next.builds = builds.slice(0, 12);
  return next;
}

function main() {
  const repoRoot = path.join(__dirname, '..');
  const payloadPath = process.argv[2] || process.env.CATALOG_PAYLOAD_PATH;
  if (!payloadPath) throw new Error('Pass the repository_dispatch payload JSON path');
  const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
  const game = payload.game || payload.client_payload && payload.client_payload.game;
  if (!game) throw new Error('Payload is missing game');

  const catalogPath = path.join(repoRoot, 'catalog.json');
  const current = fs.existsSync(catalogPath)
    ? parseCatalog(fs.readFileSync(catalogPath, 'utf8'))
    : { schemaVersion: 1, updatedAt: null, games: [] };
  const existing = current.games.find((item) => item.id === game.id);
  const next = upsertGame(current, mergeBuilds(existing, game));
  fs.writeFileSync(catalogPath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Catalog now lists ${next.games.length} game(s); updated ${game.id} to ${game.latestVersion}`);
}

main();

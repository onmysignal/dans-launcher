'use strict';

const { parseCatalog } = require('./catalog');
const fs = require('fs');
const path = require('path');
const { ensureDir } = require('./fsutil');

async function fetchCatalog(catalogUrl, options = {}) {
  if (catalogUrl.startsWith('file:') || (!catalogUrl.includes('://') && fs.existsSync(catalogUrl))) {
    const filePath = catalogUrl.startsWith('file:')
      ? require('url').fileURLToPath(catalogUrl)
      : catalogUrl;
    return parseCatalog(fs.readFileSync(filePath, 'utf8'));
  }

  if (options.cachePath) {
    try {
      const response = await fetch(catalogUrl, { redirect: 'follow' });
      if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
      const text = await response.text();
      const catalog = parseCatalog(text);
      ensureDir(path.dirname(options.cachePath));
      fs.writeFileSync(options.cachePath, text, 'utf8');
      return catalog;
    } catch (error) {
      if (fs.existsSync(options.cachePath)) {
        const cached = parseCatalog(fs.readFileSync(options.cachePath, 'utf8'));
        cached.fromCache = true;
        cached.fetchError = error.message;
        return cached;
      }
      throw error;
    }
  }

  const response = await fetch(catalogUrl, { redirect: 'follow' });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  return parseCatalog(await response.text());
}

async function syncCatalogGames(library, catalog, options = {}) {
  const results = [];
  for (const game of catalog.games) {
    try {
      const result = await library.syncGame(game);
      results.push({ gameId: game.id, ok: true, ...result });
    } catch (error) {
      results.push({ gameId: game.id, ok: false, error: error.message });
      if (options.stopOnError) throw error;
    }
  }
  return results;
}

module.exports = {
  fetchCatalog,
  syncCatalogGames,
};

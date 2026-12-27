'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  appName: "Dan's Launcher",
  githubOwner: 'onmysignal',
  githubRepo: 'dans-launcher',
  catalogUrl: 'https://raw.githubusercontent.com/onmysignal/dans-launcher/main/catalog.json',
  releasesApiUrl: 'https://api.github.com/repos/onmysignal/dans-launcher/releases/latest',
  releasesPageUrl: 'https://github.com/onmysignal/dans-launcher/releases',
  releasesDownloadBaseUrl: 'https://github.com/onmysignal/dans-launcher/releases',
  catalogPollIntervalMs: 180000,
  libraryFolderName: 'Dans Launcher',
};

function candidateConfigPaths(extraPaths = []) {
  const paths = [...extraPaths];
  if (process.env.DANS_LAUNCHER_CONFIG) paths.push(process.env.DANS_LAUNCHER_CONFIG);
  paths.push(path.join(process.cwd(), 'launcher.config.json'));
  paths.push(path.join(__dirname, '..', '..', 'launcher.config.json'));
  if (process.resourcesPath) {
    paths.push(path.join(process.resourcesPath, 'launcher.config.json'));
  }
  return paths;
}

function loadConfig(extraPaths = []) {
  for (const filePath of candidateConfigPaths(extraPaths)) {
    if (filePath && fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return { ...DEFAULT_CONFIG, ...parsed, configPath: filePath };
    }
  }
  return { ...DEFAULT_CONFIG, configPath: null };
}

function applyConfigOverrides(config, argv = process.argv, env = process.env) {
  const next = { ...config };
  const catalogFlag = argv.find((arg) => arg.startsWith('--catalog-url='));
  if (catalogFlag) next.catalogUrl = catalogFlag.slice('--catalog-url='.length);
  if (env.DANS_CATALOG_URL) next.catalogUrl = env.DANS_CATALOG_URL;
  if (env.DANS_RELEASES_API_URL) next.releasesApiUrl = env.DANS_RELEASES_API_URL;
  next.localMode = argv.includes('--local') || env.DANS_LAUNCHER_LOCAL === '1';
  return next;
}

module.exports = {
  DEFAULT_CONFIG,
  loadConfig,
  applyConfigOverrides,
};

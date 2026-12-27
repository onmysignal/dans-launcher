'use strict';

const { spawnSync } = require('child_process');
const path = require('path');

async function publishLocal(gameDir, outDir, repoRoot) {
  const result = spawnSync(
    process.execPath,
    [
      path.join(__dirname, 'publish-game.js'),
      'publish',
      '--game-dir',
      gameDir,
      '--local',
      '--out',
      outDir,
    ],
    { cwd: repoRoot, stdio: 'inherit' }
  );
  if (result.status !== 0) {
    throw new Error('Local publish failed');
  }
}

module.exports = { publishLocal };

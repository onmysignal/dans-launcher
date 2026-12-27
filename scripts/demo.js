#!/usr/bin/env node
'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { publishLocal } = require('./publish-game-local');

const repoRoot = path.join(__dirname, '..');

async function main() {
  await publishLocal(
    path.join(repoRoot, 'games', 'star-catcher'),
    path.join(repoRoot, 'dist', 'local-cdn'),
    repoRoot
  );
  const electronBin = require('electron');
  const child = spawn(electronBin, ['.', '--local'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, DANS_LAUNCHER_LOCAL: '1' },
  });
  child.on('exit', (code) => process.exit(code || 0));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

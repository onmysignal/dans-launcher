'use strict';

const crypto = require('crypto');
const fs = require('fs');

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function verifySha256(filePath, expected) {
  const actual = await sha256File(filePath);
  const want = String(expected).toLowerCase();
  if (actual !== want) {
    const error = new Error(`SHA-256 mismatch: expected ${want}, got ${actual}`);
    error.code = 'SHA256_MISMATCH';
    error.actual = actual;
    error.expected = want;
    throw error;
  }
  return actual;
}

module.exports = {
  sha256File,
  sha256Buffer,
  verifySha256,
};

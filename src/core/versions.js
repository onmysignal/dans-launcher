'use strict';

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/i;

function parseVersion(value) {
  const text = String(value ?? '').trim();
  const match = text.match(VERSION_RE);
  if (!match) {
    throw new Error(`Invalid version: ${value}`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    raw: `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`,
  };
}

function isValidVersion(value) {
  try {
    parseVersion(value);
    return true;
  } catch {
    return false;
  }
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  return left.patch - right.patch;
}

function isNewer(candidate, current) {
  if (current == null || current === '') return true;
  return compareVersions(candidate, current) > 0;
}

function normalizeVersion(value) {
  return parseVersion(value).raw;
}

function bumpVersion(value, kind = 'patch') {
  const parsed = parseVersion(value);
  if (kind === 'major') return `${parsed.major + 1}.0.0`;
  if (kind === 'minor') return `${parsed.major}.${parsed.minor + 1}.0`;
  if (kind === 'patch') return `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`;
  throw new Error(`Unknown bump kind: ${kind}`);
}

module.exports = {
  parseVersion,
  isValidVersion,
  compareVersions,
  isNewer,
  normalizeVersion,
  bumpVersion,
};

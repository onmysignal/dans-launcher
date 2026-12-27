'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseVersion,
  compareVersions,
  isNewer,
  normalizeVersion,
  bumpVersion,
  isValidVersion,
} = require('../src/core/versions');

describe('version comparison', () => {
  it('parses dotted versions and a leading v', () => {
    assert.deepEqual(parseVersion('1.4.4'), { major: 1, minor: 4, patch: 4, raw: '1.4.4' });
    assert.equal(normalizeVersion('v0.1.0'), '0.1.0');
  });

  it('orders versions numerically rather than as strings', () => {
    assert.equal(compareVersions('0.1.0', '0.1.0'), 0);
    assert.ok(compareVersions('0.1.9', '0.1.10') < 0);
    assert.ok(compareVersions('1.0.0', '0.9.9') > 0);
    assert.ok(compareVersions('0.2.0', '0.1.9') > 0);
  });

  it('treats a missing installed version as older than any catalog version', () => {
    assert.equal(isNewer('0.1.0', null), true);
    assert.equal(isNewer('0.1.1', '0.1.0'), true);
    assert.equal(isNewer('0.1.0', '0.1.0'), false);
    assert.equal(isNewer('0.1.0', '0.2.0'), false);
  });

  it('bumps patch, minor, and major versions', () => {
    assert.equal(bumpVersion('0.1.0', 'patch'), '0.1.1');
    assert.equal(bumpVersion('0.1.9', 'minor'), '0.2.0');
    assert.equal(bumpVersion('1.2.3', 'major'), '2.0.0');
  });

  it('rejects invalid versions', () => {
    assert.equal(isValidVersion('1.0'), false);
    assert.throws(() => parseVersion('latest'), /Invalid version/);
  });
});

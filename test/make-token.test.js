const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { generateKeyPairSync, verify } = require('node:crypto');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { loadPackage } = require('./helpers');

test('the example script signs a token that verifies and has no warnings', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'apple-music-kit-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const keyFile = path.join(dir, 'key.p8');
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }));

  const script = path.join(__dirname, '..', 'example', 'scripts', 'make-token.mjs');
  const token = execFileSync(process.execPath, [script, keyFile, 'KEY1234567', 'TEAM123456', '180'], {
    encoding: 'utf8',
  }).trim();

  const [header, payload, signature] = token.split('.');
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url')
    )
  );
  const result = loadPackage().debugToken(token);
  assert.equal(result.valid, true);
  assert.equal(result.warnings, undefined);
});

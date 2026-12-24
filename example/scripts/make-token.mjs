// Prints an Apple Music developer token.
// Usage: node scripts/make-token.mjs <AuthKey.p8> <keyId> <teamId> [days]
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [keyFile, keyId, teamId, days = '30'] = process.argv.slice(2);
if (!keyFile || !keyId || !teamId || !(Number(days) > 0 && Number(days) <= 180)) {
  console.error('Usage: node scripts/make-token.mjs <AuthKey.p8> <keyId> <teamId> [days, 180 at most]');
  process.exit(1);
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const iat = Math.floor(Date.now() / 1000);
const exp = iat + Math.floor(Number(days) * 24 * 60 * 60);
const unsigned = `${encode({ alg: 'ES256', kid: keyId })}.${encode({ iss: teamId, iat, exp })}`;

const signature = sign('sha256', Buffer.from(unsigned), {
  key: createPrivateKey(readFileSync(keyFile)),
  // JWTs need the raw signature, not Node's default DER format.
  dsaEncoding: 'ieee-p1363',
});

console.log(`${unsigned}.${signature.toString('base64url')}`);

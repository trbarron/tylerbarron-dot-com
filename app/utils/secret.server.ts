import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

// There are no accounts: whoever holds the secret handed out when something was
// made can change it. Only the secret's digest is stored.

export const newSecret = () => randomBytes(24).toString('base64url');

/** SHA-256, in hex. */
export const digest = (text: string) => createHash('sha256').update(text).digest('hex');

export function secretMatches(storedDigest: string, secret: string): boolean {
  const expected = Buffer.from(storedDigest, 'hex');
  const given = Buffer.from(digest(secret), 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { EditToken as DeckToken } from '~/contracts/marginal-maia-mentor';
import { digest, newSecret, secretMatches } from '~/utils/secret.server';

it('makes secrets that differ and pass the strictest token check', () => {
  const secrets = Array.from({ length: 100 }, newSecret);
  expect(new Set(secrets).size).toBe(100);
  for (const secret of secrets) expect(DeckToken.safeParse(secret).success).toBe(true);
});

// Digests already in Redis have to keep matching.
it('digests as hex SHA-256', () => {
  expect(digest('café')).toBe(createHash('sha256').update('café').digest('hex'));
});

it('matches only the secret the digest came from', () => {
  const secret = newSecret();
  expect(secretMatches(digest(secret), secret)).toBe(true);
  expect(secretMatches(digest(secret), newSecret())).toBe(false);
  expect(secretMatches('', secret)).toBe(false);
  expect(secretMatches(digest(secret).slice(0, 20), secret)).toBe(false);
});

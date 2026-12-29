import { z } from 'zod';
import { USERNAME_RE, USERNAME_RULE } from '~/utils/username';

export const Username = z.string({ error: USERNAME_RULE }).regex(USERNAME_RE, { error: USERNAME_RULE });

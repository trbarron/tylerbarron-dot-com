// The leaderboard is produced by the tournament runner (Camel_Up_Cup_2K18 repo)
// and published to the CDN bucket as JSON.

import type { PendingSubmission } from '~/contracts/camel-up-cup';

export type { Leaderboard, LeaderboardBot } from '~/contracts/camel-up-cup';

/** Public metadata for a bot waiting in Redis (never includes source code). */
export type PendingBot = Pick<PendingSubmission, 'id' | 'botName' | 'author' | 'submitted'>;

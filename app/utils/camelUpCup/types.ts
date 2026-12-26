// The leaderboard is produced by the tournament runner (Camel_Up_Cup_2K18 repo)
// and published to the CDN bucket as JSON.

// The shapes are the contract's: app/contracts/camelUpCup.ts.
import type { PendingSubmission } from '~/contracts/camelUpCup';

export type { HeadToHead, Leaderboard, LeaderboardBot, PendingSubmission } from '~/contracts/camelUpCup';

/** Public metadata for a bot waiting in Redis (never includes source code). */
export type PendingBot = Pick<PendingSubmission, 'id' | 'botName' | 'author' | 'submitted'>;

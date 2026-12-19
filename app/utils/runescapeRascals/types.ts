// The snapshot the party's orchestrator (runscape-local/agents) publishes to Redis every
// 15 seconds (positions and actions) and, in slower sections, the rest. This page only reads it; the
// shape is owned by agents/dashboard.ts there and the sections by agents/lanes.ts.
// Contract: app/contracts/runescapeRascals.ts.

export type {
  Achievement,
  Bot,
  BotMetrics,
  LogEntry,
  Milestone,
  Mission,
  Post,
  Route,
  RouteOutcome,
  Routine,
  ScorecardRow,
  Skill,
  Snapshot,
} from '~/contracts/runescapeRascals';

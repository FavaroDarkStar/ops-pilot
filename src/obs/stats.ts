import type {
  LatencyPercentiles,
  RequestStats,
  StatsFact,
  StatsGroup,
} from "../domain/types.js";

const SINCE_PATTERN = /^([1-9][0-9]*)([hd])$/;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const DEFAULT_SINCE = "24h";
const UNKNOWN = "unknown";

export interface StatsWindow {
  since: string;
  sinceMs: number;
  durationMs: number;
}

export function defaultSince(): string {
  return DEFAULT_SINCE;
}

export function parseSince(value: string, nowMs: number): StatsWindow | null {
  const match = SINCE_PATTERN.exec(value);
  if (match === null) {
    return null;
  }
  const amount = Number(match[1]);
  const unit = match[2];
  const durationMs = unit === "d" ? amount * DAY_MS : amount * HOUR_MS;
  return {
    since: value,
    sinceMs: nowMs - durationMs,
    durationMs,
  };
}

export function isFreeModel(modelUsed: string): boolean {
  return modelUsed.includes(":free") || modelUsed.endsWith("/free");
}

export function turnCost(modelUsed: string | null, promptTokens: number): number {
  if (modelUsed === null) {
    return 0;
  }
  if (isFreeModel(modelUsed)) {
    return 0;
  }
  return promptTokens;
}

export function nearestRank(sortedAscending: number[], percentile: number): number {
  if (sortedAscending.length === 0) {
    return 0;
  }
  const rawIndex = Math.ceil((percentile / 100) * sortedAscending.length) - 1;
  const index = Math.min(
    sortedAscending.length - 1,
    Math.max(0, rawIndex),
  );
  return sortedAscending[index] ?? 0;
}

function percentilesOf(latencies: number[]): LatencyPercentiles {
  const sorted = [...latencies].sort((left, right) => left - right);
  return {
    p50: nearestRank(sorted, 50),
    p95: nearestRank(sorted, 95),
  };
}

interface MutableGroup {
  total: number;
  errors: number;
  tokens: number;
  cost: number;
  latencies: number[];
}

function emptyMutable(): MutableGroup {
  return { total: 0, errors: 0, tokens: 0, cost: 0, latencies: [] };
}

function addFact(group: MutableGroup, fact: StatsFact): void {
  group.total += 1;
  if (fact.status >= 400) {
    group.errors += 1;
  }
  const promptTokens = fact.metrics?.promptTokens ?? 0;
  const modelUsed = fact.metrics?.modelUsed ?? null;
  group.tokens += promptTokens;
  group.cost += turnCost(modelUsed, promptTokens);
  if (fact.metrics !== null) {
    group.latencies.push(fact.metrics.latencyMs);
  }
}

function freezeGroup(group: MutableGroup): StatsGroup {
  return {
    total: group.total,
    errors: group.errors,
    tokens: group.tokens,
    cost: group.cost,
    latencyMs: percentilesOf(group.latencies),
  };
}

function addToRecord(
  groups: Map<string, MutableGroup>,
  key: string,
  fact: StatsFact,
): void {
  const current = groups.get(key) ?? emptyMutable();
  addFact(current, fact);
  groups.set(key, current);
}

function freezeRecord(groups: Map<string, MutableGroup>): Record<string, StatsGroup> {
  const result: Record<string, StatsGroup> = {};
  for (const [key, group] of groups) {
    result[key] = freezeGroup(group);
  }
  return result;
}

export function aggregateStats(facts: StatsFact[], since: string): RequestStats {
  const overall = emptyMutable();
  const byRoute = new Map<string, MutableGroup>();
  const byModel = new Map<string, MutableGroup>();

  for (const fact of facts) {
    addFact(overall, fact);
    addToRecord(byRoute, fact.route ?? UNKNOWN, fact);
    addToRecord(byModel, fact.metrics?.modelUsed ?? UNKNOWN, fact);
  }

  const frozen = freezeGroup(overall);
  return {
    since,
    total: frozen.total,
    errors: frozen.errors,
    tokens: frozen.tokens,
    cost: frozen.cost,
    latencyMs: frozen.latencyMs,
    byRoute: freezeRecord(byRoute),
    byModel: freezeRecord(byModel),
  };
}

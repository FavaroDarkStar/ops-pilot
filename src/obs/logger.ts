import type { ObsLogEvent } from "../domain/types.js";

export type LogWriter = (line: string) => void;

const ALLOWED_KEYS = [
  "ts",
  "level",
  "event",
  "requestId",
  "type",
  "node",
  "status",
  "conversationId",
  "llmCalls",
  "latencyMs",
  "promptTokens",
] as const;

function defaultWriter(line: string): void {
  process.stdout.write(line);
}

let writer: LogWriter = defaultWriter;

export function setLogWriter(next: LogWriter | null): void {
  writer = next ?? defaultWriter;
}

function sanitize(event: ObsLogEvent): ObsLogEvent {
  const clean: Record<string, unknown> = {};
  for (const key of ALLOWED_KEYS) {
    const value = event[key];
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean as unknown as ObsLogEvent;
}

export function logEvent(event: ObsLogEvent): void {
  try {
    writer(`${JSON.stringify(sanitize(event))}\n`);
  } catch {
    // Falha de log não derruba o turno.
  }
}

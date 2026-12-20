export const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.floor(text.length / CHARS_PER_TOKEN);
}

export const estimate_tokens = estimateTokens;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function readNonNegativeInt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return undefined;
  }
  return value;
}

function firstPromptTokens(source: Record<string, unknown>): number | undefined {
  const usageMetadata = asRecord(source.usage_metadata);
  const fromUsageMetadata = readNonNegativeInt(usageMetadata?.input_tokens);
  if (fromUsageMetadata !== undefined) {
    return fromUsageMetadata;
  }

  const responseMetadata = asRecord(source.response_metadata);
  const tokenUsage = asRecord(responseMetadata?.tokenUsage);
  const fromTokenUsage = readNonNegativeInt(tokenUsage?.promptTokens);
  if (fromTokenUsage !== undefined) {
    return fromTokenUsage;
  }

  const nestedUsage =
    asRecord(responseMetadata?.usage) ?? asRecord(source.usage);
  const fromNestedUsage =
    readNonNegativeInt(nestedUsage?.prompt_tokens) ??
    readNonNegativeInt(nestedUsage?.input_tokens);
  if (fromNestedUsage !== undefined) {
    return fromNestedUsage;
  }

  return (
    readNonNegativeInt(source.input_tokens) ??
    readNonNegativeInt(source.promptTokens) ??
    readNonNegativeInt(source.prompt_tokens)
  );
}

export function promptTokensFromUsage(source: unknown): number {
  const record = asRecord(source);
  if (record === undefined) {
    return 0;
  }

  const direct = firstPromptTokens(record);
  if (direct !== undefined) {
    return direct;
  }

  if ("raw" in record) {
    return promptTokensFromUsage(record.raw);
  }

  return 0;
}

export function sumPromptTokens(sources: readonly unknown[]): number {
  let total = 0;
  for (const source of sources) {
    total += promptTokensFromUsage(source);
  }
  return total;
}

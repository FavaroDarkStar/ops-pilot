import { AsyncLocalStorage } from "node:async_hooks";

interface MemoryTurnContext {
  userId: string;
}

const storage = new AsyncLocalStorage<MemoryTurnContext>();

export function runWithMemoryTurn<T>(
  userId: string | undefined,
  run: () => Promise<T>,
): Promise<T> {
  if (userId === undefined) {
    return run();
  }
  return storage.run({ userId }, run);
}

export function currentMemoryUserId(): string | undefined {
  return storage.getStore()?.userId;
}

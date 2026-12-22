import { AsyncLocalStorage } from "node:async_hooks";

import type { GraphNode } from "../domain/types.js";

export interface ModelTurnUsage {
  fallbackUsed: boolean;
  fallbackNode: GraphNode | null;
  modelUsed: string;
  currentNode: GraphNode | null;
  primaryId: string;
  fallbackId: string;
}

const storage = new AsyncLocalStorage<ModelTurnUsage>();

export function runWithModelTurn<T>(
  run: () => Promise<T>,
  ids?: { primaryId?: string; fallbackId?: string },
): Promise<T> {
  const primaryId =
    ids?.primaryId?.trim() ||
    process.env.OPENROUTER_MODEL?.trim() ||
    "primary";
  const fallbackId =
    ids?.fallbackId?.trim() ||
    process.env.OPENROUTER_MODEL_FALLBACK?.trim() ||
    "fallback";
  return storage.run(
    {
      fallbackUsed: false,
      fallbackNode: null,
      modelUsed: primaryId,
      currentNode: null,
      primaryId,
      fallbackId,
    },
    run,
  );
}

export function currentModelTurn(): ModelTurnUsage | undefined {
  return storage.getStore();
}

export function setCurrentModelNode(node: GraphNode | null): void {
  const store = storage.getStore();
  if (store) {
    store.currentNode = node;
  }
}

export function bindModelIds(primaryId: string, fallbackId: string): void {
  const store = storage.getStore();
  if (!store) {
    return;
  }
  const previousPrimary = store.primaryId;
  store.primaryId = primaryId;
  store.fallbackId = fallbackId;
  if (!store.fallbackUsed && store.modelUsed === previousPrimary) {
    store.modelUsed = primaryId;
  }
}

function isAnswerPath(node: GraphNode | null): boolean {
  return node !== "router" && node !== "context";
}

export function recordPrimarySuccess(modelId: string): void {
  const store = storage.getStore();
  if (!store) {
    return;
  }
  if (isAnswerPath(store.currentNode)) {
    store.modelUsed = modelId;
  }
}

export function recordFallbackSuccess(modelId: string): void {
  const store = storage.getStore();
  if (!store) {
    return;
  }
  store.fallbackUsed = true;
  if (store.fallbackNode === null) {
    store.fallbackNode = store.currentNode ?? "react";
  }
  if (isAnswerPath(store.currentNode)) {
    store.modelUsed = modelId;
  }
}

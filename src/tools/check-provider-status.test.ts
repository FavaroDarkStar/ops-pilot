import assert from "node:assert/strict";
import test from "node:test";

import {
  STATUS_URL,
  createCheckProviderStatusTool,
  type FetchFn,
} from "./check-provider-status.js";

interface FakeFetch {
  fetchFn: FetchFn;
  calls: string[];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createFakeFetch(
  handler: (attempt: number, url: string, init?: RequestInit) => Promise<Response> | Response,
): FakeFetch {
  const calls: string[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    return handler(calls.length, url, init);
  }) as FetchFn;
  return { fetchFn, calls };
}

const validGithub = {
  page: { name: "GitHub" },
  status: { indicator: "none", description: "All Systems Operational" },
};

const validCloudflare = {
  page: { name: "Cloudflare Status" },
  status: { indicator: "minor", description: "Partially Degraded Service" },
};

test("check_provider_status defaults to github and returns one status line", async () => {
  const fake = createFakeFetch(() => jsonResponse(validGithub));
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({}));

  assert.equal(result, "github esta none: All Systems Operational");
  assert.equal(result.includes("\n"), false);
  assert.deepEqual(fake.calls, [STATUS_URL.github]);
});

test("check_provider_status queries cloudflare status URL", async () => {
  const fake = createFakeFetch(() => jsonResponse(validCloudflare));
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({ provider: "cloudflare" }));

  assert.equal(result, "cloudflare esta minor: Partially Degraded Service");
  assert.equal(result.includes("\n"), false);
  assert.deepEqual(fake.calls, [STATUS_URL.cloudflare]);
});

test("check_provider_status rejects invalid provider before fetch", async () => {
  const fake = createFakeFetch(() => jsonResponse(validGithub));
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  await assert.rejects(() => tool.invoke({ provider: "aws" } as never));
  assert.equal(fake.calls.length, 0);
});

test("check_provider_status description says when to use", () => {
  const fake = createFakeFetch(() => jsonResponse(validGithub));
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  assert.match(tool.description, /problema externo/i);
  assert.match(tool.description, /nosso ou do provedor/i);
  assert.match(tool.description, /fora do ar/i);
  assert.equal(tool.name, "check_provider_status");
});

test("check_provider_status returns readable error after timeout on both attempts", async () => {
  const fake = createFakeFetch(() => {
    const error = new Error("The operation was aborted due to timeout");
    error.name = "TimeoutError";
    throw error;
  });
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({ provider: "github" }));

  assert.match(result, /nao consegui consultar o status de github/);
  assert.equal(result.includes("\n"), false);
  assert.equal(fake.calls.length, 2);
});

test("check_provider_status returns readable error on invalid body without retry", async () => {
  const fake = createFakeFetch(() => jsonResponse({}));
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({ provider: "github" }));

  assert.equal(result, "nao consegui consultar o status de github (invalid response)");
  assert.equal(fake.calls.length, 1);
});

test("check_provider_status retries once after HTTP 5xx and then succeeds", async () => {
  const fake = createFakeFetch((attempt) => {
    if (attempt === 1) {
      return jsonResponse({ error: "unavailable" }, 503);
    }
    return jsonResponse(validGithub);
  });
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({ provider: "github" }));

  assert.equal(result, "github esta none: All Systems Operational");
  assert.equal(fake.calls.length, 2);
});

test("check_provider_status does not retry HTTP 4xx", async () => {
  const fake = createFakeFetch(() => jsonResponse({ error: "missing" }, 404));
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({ provider: "cloudflare" }));

  assert.equal(result, "status page de cloudflare respondeu HTTP 404");
  assert.equal(fake.calls.length, 1);
});

test("check_provider_status retries once after network failure and then succeeds", async () => {
  const fake = createFakeFetch((attempt) => {
    if (attempt === 1) {
      throw new Error("fetch failed");
    }
    return jsonResponse(validCloudflare);
  });
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  const result = String(await tool.invoke({ provider: "cloudflare" }));

  assert.equal(result, "cloudflare esta minor: Partially Degraded Service");
  assert.equal(fake.calls.length, 2);
});

test("check_provider_status passes AbortSignal timeout to fetch", async () => {
  let seenSignal: AbortSignal | undefined;
  const fake = createFakeFetch((_attempt, _url, init) => {
    seenSignal = init?.signal ?? undefined;
    return jsonResponse(validGithub);
  });
  const tool = createCheckProviderStatusTool(fake.fetchFn);

  await tool.invoke({ provider: "github" });

  assert.ok(seenSignal);
  assert.equal(seenSignal.aborted, false);
});

test("check_provider_status tests use injected fake fetch only", () => {
  const fake = createFakeFetch(() => jsonResponse(validGithub));
  const tool = createCheckProviderStatusTool(fake.fetchFn);
  assert.equal(typeof tool.invoke, "function");
  assert.notEqual(fake.fetchFn, globalThis.fetch);
});

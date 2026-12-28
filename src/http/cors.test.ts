import assert from "node:assert/strict";
import test from "node:test";

import { createCorsMiddleware } from "./cors.js";

test("CORS reflects allowed origin and answers OPTIONS", () => {
  const middleware = createCorsMiddleware("http://localhost:5173");
  const headers = new Map<string, string>();
  const req = {
    method: "OPTIONS",
    headers: { origin: "http://localhost:5173" },
  } as const;
  let status = 0;
  const res = {
    setHeader(name: string, value: string) {
      headers.set(name, value);
    },
    status(code: number) {
      status = code;
      return { end() {} };
    },
  };

  let nextCalled = false;
  middleware(req as never, res as never, () => {
    nextCalled = true;
  });

  assert.equal(status, 204);
  assert.equal(headers.get("Access-Control-Allow-Origin"), "http://localhost:5173");
  assert.equal(nextCalled, false);
});
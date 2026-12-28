import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";

const traceEventSchema = z.object({
  type: z.string(),
  content: z.string(),
  from: z.string().optional(),
  to: z.string().optional(),
  brief: z.string().optional(),
  node: z.string().optional(),
});

test("US3: traceEventSchema accepts handoff with from, to, and brief", () => {
  const parsed = traceEventSchema.safeParse({
    type: "handoff",
    content: "liste alertas firing",
    from: "supervisor",
    to: "analista",
    brief: "liste alertas firing",
    node: "team",
  });
  assert.equal(parsed.success, true);
});

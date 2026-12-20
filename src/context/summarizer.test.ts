import assert from "node:assert/strict";
import test from "node:test";

import type { ConversationMessage } from "../domain/types.js";

import { estimateTokens } from "./tokens.js";
import {
  SUMMARIZER_PROMPT,
  parseSummaryOutput,
  summaryOutputSchema,
  type SummarizeFn,
  type SummarizeInput,
} from "./summarizer.js";

const batch: ConversationMessage[] = [
  {
    conversationId: "conv-1",
    role: "user",
    content: "decisao: o freeze de deploys termina dia 15",
    createdAt: new Date(),
  },
];

test("SUMMARIZER_PROMPT asks for 150 tokens and merge of previous summary", () => {
  assert.match(SUMMARIZER_PROMPT, /150 tokens/);
  assert.match(SUMMARIZER_PROMPT, /resumo anterior/i);
  assert.match(SUMMARIZER_PROMPT, /decisoes tomadas/);
});

test("summary schema rejects empty text", () => {
  assert.equal(parseSummaryOutput(""), null);
  assert.equal(parseSummaryOutput("   "), null);
  assert.equal(summaryOutputSchema.safeParse({ summary: "" }).success, false);
  assert.equal(parseSummaryOutput("freeze ate dia 15"), "freeze ate dia 15");
});

test("fake summarizer records previousSummary and batch", async () => {
  const calls: SummarizeInput[] = [];
  const fake: SummarizeFn = async (input) => {
    calls.push(input);
    const previous = input.previousSummary ?? "";
    const body = `${previous} ${input.batch.map((entry) => entry.content).join(" ")}`;
    return `${body} ${"contexto ".repeat(70)}`.slice(0, 600);
  };

  const first = await fake({ previousSummary: null, batch });
  const second = await fake({
    previousSummary: first,
    batch,
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.previousSummary, null);
  assert.equal(calls[0]?.batch[0]?.content, batch[0]?.content);
  assert.equal(calls[1]?.previousSummary, first);
  assert.equal(estimateTokens(first) <= 150, true);
  assert.match(second, /freeze de deploys termina dia 15/);
});

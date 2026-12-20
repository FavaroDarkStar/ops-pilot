import assert from "node:assert/strict";
import test from "node:test";

import {
  estimate_tokens,
  estimateTokens,
  promptTokensFromUsage,
  sumPromptTokens,
} from "./tokens.js";

test("estimateTokens empty text is 0", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimate_tokens(""), 0);
});

test("estimateTokens uses floor chars/4", () => {
  assert.equal(estimateTokens("12345"), 1);
  assert.equal(estimateTokens("12345678"), 2);
  assert.equal(estimate_tokens("abcd"), 1);
});

test("promptTokensFromUsage reads usage_metadata.input_tokens", () => {
  assert.equal(
    promptTokensFromUsage({ usage_metadata: { input_tokens: 17 } }),
    17,
  );
});

test("promptTokensFromUsage reads promptTokens and prompt_tokens fallbacks", () => {
  assert.equal(
    promptTokensFromUsage({
      response_metadata: { tokenUsage: { promptTokens: 11 } },
    }),
    11,
  );
  assert.equal(
    promptTokensFromUsage({
      response_metadata: { usage: { prompt_tokens: 13 } },
    }),
    13,
  );
  assert.equal(promptTokensFromUsage({ prompt_tokens: 9 }), 9);
  assert.equal(promptTokensFromUsage({ promptTokens: 8 }), 8);
});

test("promptTokensFromUsage reads includeRaw.raw", () => {
  assert.equal(
    promptTokensFromUsage({
      parsed: { steps: [] },
      raw: { usage_metadata: { input_tokens: 21 } },
    }),
    21,
  );
});

test("promptTokensFromUsage invalid or missing usage is 0", () => {
  assert.equal(promptTokensFromUsage(undefined), 0);
  assert.equal(promptTokensFromUsage({}), 0);
  assert.equal(promptTokensFromUsage({ usage_metadata: { input_tokens: -1 } }), 0);
  assert.equal(promptTokensFromUsage({ usage_metadata: { input_tokens: 1.5 } }), 0);
  assert.equal(promptTokensFromUsage({ promptTokens: "12" }), 0);
});

test("sumPromptTokens adds dummy messages and empty list is 0", () => {
  assert.equal(sumPromptTokens([]), 0);
  assert.equal(
    sumPromptTokens([
      { usage_metadata: { input_tokens: 10 } },
      { usage_metadata: { input_tokens: 7 } },
    ]),
    17,
  );
});

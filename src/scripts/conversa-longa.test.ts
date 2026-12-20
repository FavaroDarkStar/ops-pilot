import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const scriptsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts");

function readScript(name: string): string {
  return readFileSync(join(scriptsDir, name), "utf8");
}

test("011 US3: conversa-longa.sh prints metrics.promptTokens and n/a fallback", () => {
  const source = readScript("conversa-longa.sh");
  assert.match(source, /metrics\.promptTokens/);
  assert.match(source, /n\/a/);
  assert.match(source, /promptTokens=/);
});

test("011 US3: conversa-longa.ps1 prints metrics.promptTokens and n/a fallback", () => {
  const source = readScript("conversa-longa.ps1");
  assert.match(source, /"promptTokens"/);
  assert.match(source, /n\/a/);
  assert.match(source, /promptTokens=/);
});

test("011 US3: conversa-longa.cmd delegates to conversa-longa.ps1", () => {
  const source = readScript("conversa-longa.cmd");
  assert.match(source, /conversa-longa\.ps1/);
});

test("011 US3: conversa-longa scripts keep 30 turns, planted freeze, and chars\/4 estimates", () => {
  for (const name of ["conversa-longa.sh", "conversa-longa.ps1"]) {
    const source = readScript(name);
    assert.match(source, /PLANTAR/);
    assert.match(source, /freeze de deploys termina dia 15/);
    assert.match(source, /CHARS_PER_TOKEN/);
    const quotedTurns = source
      .split(/\r?\n/)
      .filter((line) => /^\s*"[^"]+"\s*,?\s*(#.*)?$/.test(line));
    assert.equal(quotedTurns.length, 30);
  }
});

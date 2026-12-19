import assert from "node:assert/strict";
import test from "node:test";

import { parseArgs } from "./arena.js";
import { CliParseError } from "./domain/errors.js";

const PEDIDO_AULA =
  "abra tres incidentes sev2 para os alertas do checkout, payment e catalog, nessa ordem, e resolva o primeiro";

test("positional + --strategies uses the class command as input", () => {
  const args = parseArgs([PEDIDO_AULA, "--strategies", "plan-and-execute"]);
  assert.equal(args.input, PEDIDO_AULA);
  assert.deepEqual(args.strategies, ["plan-and-execute"]);
});

test("multiple positionals are joined with spaces", () => {
  const args = parseArgs(["abra", "tres", "incidentes", "--strategies", "react"]);
  assert.equal(args.input, "abra tres incidentes");
  assert.deepEqual(args.strategies, ["react"]);
});

test("--input + --strategies uses the flag value", () => {
  const args = parseArgs(["--input", "pedido A", "--strategies", "react"]);
  assert.equal(args.input, "pedido A");
  assert.deepEqual(args.strategies, ["react"]);
});

test("--input wins over positional", () => {
  const args = parseArgs(["pedido B", "--input", "pedido A", "--strategies", "react"]);
  assert.equal(args.input, "pedido A");
});

test("default input when only --strategies is present", () => {
  const args = parseArgs(["--strategies", "react"]);
  assert.equal(args.input, "Quais serviços têm alertas ativos?");
});

test("missing --strategies throws CliParseError without zod dump", () => {
  assert.throws(
    () => parseArgs([PEDIDO_AULA]),
    (error: unknown) => {
      assert.ok(error instanceof CliParseError);
      assert.match(error.message, /--strategies/);
      assert.match(error.message, /react/);
      assert.match(error.message, /plan-and-execute/);
      assert.doesNotMatch(error.message, /too_small/);
      assert.doesNotMatch(error.message, /"origin"/);
      return true;
    },
  );
});

test("unknown strategy throws human CliParseError", () => {
  assert.throws(() => parseArgs(["--strategies", "reflect"]), CliParseError);
  try {
    parseArgs(["--strategies", "reflect"]);
  } catch (error) {
    assert.ok(error instanceof CliParseError);
    assert.match(error.message, /reflect:react/);
    assert.match(error.message, /reflect:plan-and-execute/);
    assert.doesNotMatch(error.message, /too_small/);
  }
});

test("parseArgs accepts reflect:react", () => {
  const args = parseArgs(["--strategies", "reflect:react"]);
  assert.deepEqual(args.strategies, ["reflect:react"]);
});

test("parseArgs accepts reflect:plan-and-execute and CSV with base", () => {
  const pe = parseArgs(["--strategies", "reflect:plan-and-execute"]);
  assert.deepEqual(pe.strategies, ["reflect:plan-and-execute"]);
  const mixed = parseArgs(["--strategies", "react,reflect:react"]);
  assert.deepEqual(mixed.strategies, ["react", "reflect:react"]);
});

test("empty --strategies throws CliParseError", () => {
  assert.throws(() => parseArgs(["--strategies", "   "]), CliParseError);
});

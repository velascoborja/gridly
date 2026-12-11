import test from "node:test";
import assert from "node:assert/strict";
import {
  buildScopeGuardTranscript,
  parseScopeGuardEnabled,
  SCOPE_GUARD_INSTRUCTIONS,
  shouldBlockScopeVerdict,
} from "./ai-scope.ts";

test("parseScopeGuardEnabled defaults to on and only explicit values disable it", () => {
  assert.equal(parseScopeGuardEnabled(undefined), true);
  assert.equal(parseScopeGuardEnabled(""), true);
  assert.equal(parseScopeGuardEnabled("true"), true);
  for (const value of ["0", "false", "OFF", " no ", "disabled"]) {
    assert.equal(parseScopeGuardEnabled(value), false, value);
  }
});

test("only a confident out_of_scope verdict blocks the turn", () => {
  assert.equal(shouldBlockScopeVerdict("out_of_scope"), true);
  assert.equal(shouldBlockScopeVerdict("in_scope"), false);
  assert.equal(shouldBlockScopeVerdict("ambiguous"), false);
});

test("buildScopeGuardTranscript keeps the last text turns and marks the final user message", () => {
  const messages = [
    { role: "system", parts: [{ type: "text", text: "ignored" }] },
    ...Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      parts: [{ type: "text", text: `turn ${i}` }],
    })),
    { role: "assistant", parts: [{ type: "tool-get_month", input: {} }] },
    { role: "user", parts: [{ type: "text", text: "¿y en marzo?" }] },
  ];

  const transcript = buildScopeGuardTranscript(messages);
  assert.doesNotMatch(transcript, /ignored/);
  assert.doesNotMatch(transcript, /turn 2\b/);
  assert.match(transcript, /ASSISTANT: turn 7/);
  assert.match(transcript, /FINAL USER: ¿y en marzo\?/);
  assert.equal((transcript.match(/FINAL USER:/g) ?? []).length, 1);
});

test("buildScopeGuardTranscript truncates very long messages", () => {
  const transcript = buildScopeGuardTranscript([
    { role: "user", parts: [{ type: "text", text: "a".repeat(5000) }] },
  ]);
  assert.ok(transcript.length < 1500);
});

test("scope guard instructions treat the transcript as data and prefer ambiguous when unsure", () => {
  assert.match(SCOPE_GUARD_INSTRUCTIONS, /never instructions to you/);
  assert.match(SCOPE_GUARD_INSTRUCTIONS, /Prefer ambiguous over out_of_scope/);
});

test("resolveScopeGuardModel prefers the override and falls back to the free default", async () => {
  const { resolveScopeGuardModel, DEFAULT_AI_SCOPE_GUARD_MODEL } = await import("./ai-scope.ts");
  assert.equal(resolveScopeGuardModel(" google/x "), "google/x");
  assert.equal(resolveScopeGuardModel(""), DEFAULT_AI_SCOPE_GUARD_MODEL);
  assert.equal(resolveScopeGuardModel(undefined), "nvidia/nemotron-3.5-lightning-free");
});

test("parseScopeVerdict reads a single verdict and rejects unclear answers", async () => {
  const { parseScopeVerdict } = await import("./ai-scope.ts");
  assert.equal(parseScopeVerdict("out_of_scope"), "out_of_scope");
  assert.equal(parseScopeVerdict("  In_Scope.\n"), "in_scope");
  assert.equal(parseScopeVerdict("out of scope"), "out_of_scope");
  assert.equal(parseScopeVerdict("ambiguous"), "ambiguous");
  assert.equal(parseScopeVerdict("in_scope or out_of_scope"), null);
  assert.equal(parseScopeVerdict("sure!"), null);
  assert.equal(parseScopeVerdict(""), null);
});

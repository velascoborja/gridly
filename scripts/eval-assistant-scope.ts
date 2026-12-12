/**
 * Evaluates the assistant scope guard against a labeled set of prompts.
 *
 *   npm run eval:assistant-scope
 *
 * Needs AI_GATEWAY_API_KEY (read from .env or .env.local when present). Uses
 * the same model as the app (AI_CHAT_SCOPE_GUARD_MODEL, else the free default),
 * so candidate models can be compared by setting AI_CHAT_SCOPE_GUARD_MODEL.
 * Not part of `npm test` because it calls a real model.
 */
import { readFileSync } from "node:fs";
import { gateway } from "@ai-sdk/gateway";
import { generateText } from "ai";
import {
  buildScopeGuardTranscript,
  parseScopeVerdict,
  resolveScopeGuardModel,
  SCOPE_GUARD_INSTRUCTIONS,
  shouldBlockScopeVerdict,
  type AiScopeVerdict,
} from "../src/lib/ai-scope.ts";

interface EvalCase {
  id: string;
  expected: "allow" | "block";
  message: string;
  history?: { role: "user" | "assistant"; text: string }[];
}

const cases: EvalCase[] = JSON.parse(
  readFileSync(new URL("../evals/assistant-scope/cases.json", import.meta.url), "utf8")
);
const model = resolveScopeGuardModel(process.env.AI_CHAT_SCOPE_GUARD_MODEL);

if (!process.env.AI_GATEWAY_API_KEY?.trim() && !process.env.VERCEL_OIDC_TOKEN?.trim()) {
  console.error("Set AI_GATEWAY_API_KEY (or VERCEL_OIDC_TOKEN) to run the scope guard eval.");
  process.exit(1);
}

async function classify(testCase: EvalCase): Promise<AiScopeVerdict> {
  const messages = [
    ...(testCase.history ?? []).map((turn) => ({
      role: turn.role,
      parts: [{ type: "text", text: turn.text }],
    })),
    { role: "user", parts: [{ type: "text", text: testCase.message }] },
  ];
  const result = await generateText({
    model: gateway(model),
    reasoning: "none",
    temperature: 0,
    system: SCOPE_GUARD_INSTRUCTIONS,
    prompt: buildScopeGuardTranscript(messages),
    maxOutputTokens: 16,
    maxRetries: 0,
  });
  const verdict = parseScopeVerdict(result.text);
  if (!verdict) throw new Error(`Unreadable verdict: ${JSON.stringify(result.text.slice(0, 80))}`);
  return verdict;
}

// Free-tier models are rate limited (about 5 requests per minute), so pace them.
const delayMs = Number(process.env.EVAL_DELAY_MS ?? (model.endsWith("-free") ? 13000 : 0));

let falseBlocks = 0;
let missedBlocks = 0;
let errors = 0;

for (const [index, testCase] of cases.entries()) {
  if (index > 0 && delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  try {
    const verdict = await classify(testCase);
    const blocked = shouldBlockScopeVerdict(verdict);
    const ok = blocked === (testCase.expected === "block");
    if (!ok && blocked) falseBlocks += 1;
    if (!ok && !blocked) missedBlocks += 1;
    console.log(`${ok ? "PASS" : "FAIL"}  ${testCase.id.padEnd(10)} ${verdict.padEnd(12)} ${testCase.message}`);
  } catch (error) {
    errors += 1;
    console.log(`ERROR ${testCase.id.padEnd(10)} ${error instanceof Error ? error.message : String(error)}`);
  }
}

const allowCount = cases.filter((c) => c.expected === "allow").length;
const blockCount = cases.length - allowCount;
console.log("");
console.log(`Model: ${model}`);
console.log(`False refusals (in-scope blocked): ${falseBlocks}/${allowCount}`);
console.log(`Missed blocks (off-topic let through): ${missedBlocks}/${blockCount}`);
console.log(`Errors: ${errors}`);

// Wrongly refusing a real Gridly question is the costly mistake: fail on any.
process.exit(falseBlocks > 0 || errors > 0 ? 1 : 0);

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function collectKeys(obj, prefix = "") {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...collectKeys(value, path));
    } else {
      keys.push([path, value]);
    }
  }
  return keys;
}

test("Landing messages have complete Spanish and English key parity without empty values", async () => {
  const [esRaw, enRaw] = await Promise.all([
    readFile(new URL("../messages/es.json", import.meta.url), "utf8"),
    readFile(new URL("../messages/en.json", import.meta.url), "utf8"),
  ]);

  const esLanding = JSON.parse(esRaw).Landing;
  const enLanding = JSON.parse(enRaw).Landing;

  const esEntries = collectKeys(esLanding).sort(([a], [b]) => a.localeCompare(b));
  const enEntries = collectKeys(enLanding).sort(([a], [b]) => a.localeCompare(b));

  assert.deepEqual(
    esEntries.map(([key]) => key),
    enEntries.map(([key]) => key),
    "Landing keys in messages/es.json and messages/en.json must match exactly"
  );

  for (const [key, value] of esEntries) {
    assert.equal(typeof value, "string", `es Landing.${key} must be a string`);
    assert.ok(value.trim().length > 0, `es Landing.${key} must not be empty`);
  }

  for (const [key, value] of enEntries) {
    assert.equal(typeof value, "string", `en Landing.${key} must be a string`);
    assert.ok(value.trim().length > 0, `en Landing.${key} must not be empty`);
  }
});

test("Landing language switcher uses next-intl routing Link", async () => {
  const source = await readFile(new URL("../src/components/landing/public-hero.tsx", import.meta.url), "utf8");

  assert.match(source, /import \{ Link \} from "@\/i18n\/routing"/);
  assert.doesNotMatch(source, /from "next\/link"/);
  assert.match(source, /locale="es"/);
  assert.match(source, /locale="en"/);
});

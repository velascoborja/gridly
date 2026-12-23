import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readSource(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("public hero keeps header compact and stacks primary CTAs safely on mobile", async () => {
  const source = await readSource("src/components/landing/public-hero.tsx");

  assert.match(source, /<header className="sticky top-0 z-40 app-header-surface">/, "landing header should use the shared sticky translucent surface");
  assert.match(source, /locale="es"/, "landing should offer a Spanish locale link");
  assert.match(source, /locale="en"/, "landing should offer an English locale link");
  assert.match(source, /className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row/, "hero CTA container should stack full-width on mobile and align horizontally on sm+");
  assert.match(source, /buttonVariants\(\{ variant: "outline", size: "lg" \}\),\s*"[^"]*w-full[^"]*justify-center[^"]*sm:w-auto/, "demo CTA should stretch and center on mobile");
  assert.match(
    source,
    /<GoogleSignInButton\s+className="w-full sm:w-auto"\s+buttonClassName="w-full justify-center sm:w-auto"\s*\/>/,
    "Google CTA should match the mobile-safe width behavior"
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readSource(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("additional entry display rows stay on one line on mobile", async () => {
  const source = await readSource("src/components/monthly/additional-entries-card.tsx");

  assert.doesNotMatch(
    source,
    /flex flex-col gap-1\.5 sm:flex-row sm:items-center sm:justify-between/,
    "display rows should not stack label and amount/actions on mobile",
  );
  assert.match(
    source,
    /flex min-w-0 items-center justify-between gap-2/,
    "display rows should use a single compact horizontal row",
  );
  assert.match(
    source,
    /truncate text-left/,
    "entry labels should truncate instead of pushing amount/actions to a second line",
  );
  assert.match(
    source,
    /shrink-0 items-center/,
    "amount and action controls should keep their width in the row",
  );
});

test("additional entry rows do not render a separate edit action", async () => {
  const source = await readSource("src/components/monthly/additional-entries-card.tsx");

  assert.match(
    source,
    /onClick=\{\(\) => openEditForm\(entry, "label"\)\}/,
    "display rows should remain editable by clicking the row label",
  );
  assert.doesNotMatch(
    source,
    /Pencil/,
    "display rows should not import or render the pencil edit icon",
  );
  const buttonBlocks = source.match(/<Button[\s\S]*?<\/Button>/g) ?? [];
  assert.equal(
    buttonBlocks.some((block) => block.includes("openEditForm(entry)")),
    false,
    "display rows should not expose a separate edit action button",
  );
});

test("expense card actions group add-group and import-statement on mobile without dangling dividers", async () => {
  const source = await readSource("src/components/monthly/additional-entries-card.tsx");

  assert.match(
    source,
    /<div className="@container">/,
    "action bar wrapper should establish a container query context",
  );
  assert.match(
    source,
    /type === "expense" && onOpenStatementImport[\s\S]*?"flex-col items-start gap-2 @sm:flex-row @sm:items-center @sm:gap-x-3 @sm:gap-y-1\.5"/,
    "three-action expense toolbar should stack primary and secondary rows below @sm",
  );
  assert.match(
    source,
    /onOpenStatementImport \? "hidden @sm:block" : undefined/,
    "divider after Add entry should be hidden while stacked below @sm",
  );
});


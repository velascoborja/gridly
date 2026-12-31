import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFallbackSectionTitle,
  computeSelectedStatementSummary,
  findPossibleDuplicateLabel,
  isDateOutsideMonth,
  isSupportedStatementFilename,
  normalizeStatementDate,
  parseStatementAmountInput,
  parseStatementImportPayload,
  redactSensitiveStatementText,
  STATEMENT_MAX_ENTRIES,
} from "./statement-import.ts";

test("redactSensitiveStatementText masks IBANs and card PANs while preserving amounts and dates", () => {
  const raw = [
    "Cuenta ES91 2100 0418 4502 0005 1332",
    "Tarjeta 4548 1234 5678 9012",
    "2026-03-14 MERCADONA 42,50 EUR Ref 12345678",
  ].join("\n");

  const redacted = redactSensitiveStatementText(raw);
  assert.ok(redacted.includes("[IBAN]"));
  assert.ok(!redacted.includes("ES91 2100 0418"));
  assert.ok(redacted.includes("****9012"));
  assert.ok(!redacted.includes("4548 1234 5678"));
  assert.ok(redacted.includes("2026-03-14 MERCADONA 42,50 EUR Ref 12345678"));
});

test("normalizeStatementDate and isDateOutsideMonth validate calendar dates accurately", () => {
  assert.equal(normalizeStatementDate("2026-03-15"), "2026-03-15");
  assert.equal(normalizeStatementDate("2026-02-30"), null);
  assert.equal(normalizeStatementDate("15/03/2026"), null);
  assert.equal(normalizeStatementDate(null), null);

  assert.equal(isDateOutsideMonth("2026-03-15", 2026, 3), false);
  assert.equal(isDateOutsideMonth("2026-02-27", 2026, 3), true);
  assert.equal(isDateOutsideMonth("2025-03-15", 2026, 3), true);
  assert.equal(isDateOutsideMonth(null, 2026, 3), false);
});

test("findPossibleDuplicateLabel detects matching amount + overlapping merchant without false positives", () => {
  const existing = [
    { label: "Compra Mercadona", amount: 54.2 },
    { label: "Café", amount: 2.5 },
  ];

  assert.equal(
    findPossibleDuplicateLabel(
      { label: "Mercadona", rawDescription: "MERCADONA S.A. MADRID", amount: 54.2 },
      existing
    ),
    "Compra Mercadona"
  );

  // Same small amount but completely different merchant should not flag
  assert.equal(
    findPossibleDuplicateLabel(
      { label: "Parking", rawDescription: "APARCAMIENTO CENTRO", amount: 2.5 },
      existing
    ),
    null
  );

  // Different amount should not flag
  assert.equal(
    findPossibleDuplicateLabel(
      { label: "Mercadona", rawDescription: "MERCADONA S.A.", amount: 60.0 },
      existing
    ),
    null
  );
});

test("computeSelectedStatementSummary totals selected items and checks reported total", () => {
  const summary = computeSelectedStatementSummary(
    [
      { selected: true, amount: 40.15 },
      { selected: true, amount: 19.85 },
      { selected: true, amount: -10.0 },
      { selected: false, amount: 500.0 },
    ],
    50.0
  );

  assert.equal(summary.selectedCount, 3);
  assert.equal(summary.selectedTotal, 50);
  assert.equal(summary.differenceFromReported, 0);
  assert.equal(summary.matchesReportedTotal, true);

  const mismatch = computeSelectedStatementSummary(
    [{ selected: true, amount: 45.0 }],
    50.0
  );
  assert.equal(mismatch.differenceFromReported, -5);
  assert.equal(mismatch.matchesReportedTotal, false);
});

test("parseStatementImportPayload accepts valid payloads including refunds and rejects invalid inputs", () => {
  const valid = parseStatementImportPayload({
    label: "  Tarjeta Visa · Marzo  ",
    tagId: 3,
    entries: [
      { label: "Mercadona", amount: 42.556 },
      { label: "Devolución Amazon", amount: -12.3 },
    ],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.label, "Tarjeta Visa · Marzo");
    assert.equal(valid.value.tagId, 3);
    assert.deepEqual(valid.value.entries, [
      { label: "Mercadona", amount: 42.56 },
      { label: "Devolución Amazon", amount: -12.3 },
    ]);
  }

  assert.equal(parseStatementImportPayload({ label: "", entries: [{ label: "A", amount: 10 }] }).ok, false);
  assert.equal(parseStatementImportPayload({ label: "Visa", entries: [] }).ok, false);
  assert.equal(parseStatementImportPayload({ label: "Visa", entries: [{ label: "A", amount: 0 }] }).ok, false);
  assert.equal(
    parseStatementImportPayload({ label: "Visa", tagId: -1, entries: [{ label: "A", amount: 10 }] }).ok,
    false
  );
  assert.equal(
    parseStatementImportPayload({
      label: "Visa",
      entries: Array.from({ length: STATEMENT_MAX_ENTRIES + 1 }, (_, i) => ({ label: `E${i}`, amount: 1 })),
    }).ok,
    false
  );
});

test("filename helpers recognize supported extensions and create clean fallback titles", () => {
  assert.equal(isSupportedStatementFilename("extracto.pdf"), true);
  assert.equal(isSupportedStatementFilename("EXTRACTO.XLS"), true);
  assert.equal(isSupportedStatementFilename("movimientos.xlsx"), true);
  assert.equal(isSupportedStatementFilename("gastos.csv"), true);
  assert.equal(isSupportedStatementFilename("notas.md"), true);
  assert.equal(isSupportedStatementFilename("imagen.png"), false);

  assert.equal(buildFallbackSectionTitle("extracto.pdf", "marzo", "es"), "Extracto tarjeta · Marzo");
  assert.equal(buildFallbackSectionTitle("Visa_BBVA_Marzo.xlsx", "marzo", "es"), "Visa BBVA Marzo");
  assert.equal(buildFallbackSectionTitle("statement.pdf", "march", "en"), "Card statement · March");
});

test("parseStatementAmountInput accepts positive, negative refund, and expression inputs", () => {
  assert.deepEqual(parseStatementAmountInput("42,50"), { ok: true, value: 42.5 });
  assert.deepEqual(parseStatementAmountInput("-15,50"), { ok: true, value: -15.5 });
  assert.deepEqual(parseStatementAmountInput("10+5,25"), { ok: true, value: 15.25 });
  assert.deepEqual(parseStatementAmountInput("10-25"), { ok: true, value: -15 });
  assert.deepEqual(parseStatementAmountInput("0"), { ok: false });
  assert.deepEqual(parseStatementAmountInput(""), { ok: false });
  assert.deepEqual(parseStatementAmountInput("abc"), { ok: false });
});

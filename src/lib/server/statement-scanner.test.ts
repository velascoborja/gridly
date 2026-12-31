import assert from "node:assert/strict";
import test from "node:test";
import { buildStatementScanResult } from "../statement-import.ts";

test("buildStatementScanResult normalizes signs, validates tags, flags warnings, and detects duplicates", () => {
  const result = buildStatementScanResult({
    raw: {
      suggestedTitle: "Tarjeta BBVA · Marzo",
      suggestedTagId: 999, // unknown tag ID must be stripped to null
      currency: "eur",
      reportedTotal: 80.0,
      items: [
        {
          label: "Mercadona",
          rawDescription: "COMPRA TARJ. MERCADONA S.A. MADRID",
          amount: -45.5, // bank negative sign normalized to positive expense
          date: "2026-03-10",
          kind: "expense",
          note: null,
        },
        {
          label: "Zara",
          rawDescription: "DEVOLUCION ZARA ONLINE",
          amount: 15.5, // refund normalized to negative
          date: "2026-02-26", // outside target month
          kind: "refund",
          note: null,
        },
        {
          label: "Restaurante La Plaza",
          rawDescription: "RESTAURANTE LA PLAZA",
          amount: 50.0,
          date: "2026-03-12",
          kind: "expense",
          note: null,
        },
        {
          label: "Pago recibo tarjeta",
          rawDescription: "LIQUIDACION TARJETA CREDITO",
          amount: 320.0,
          date: "2026-03-01",
          kind: "payment",
          note: null,
        },
      ],
    },
    filename: "bbva_marzo.xls",
    fileFormat: "xls",
    truncated: false,
    targetYear: 2026,
    targetMonth: 3,
    monthName: "marzo",
    locale: "es",
    availableTags: [{ id: 1, name: "Hogar" }],
    existingExpenses: [{ label: "Cena La Plaza", amount: 50.0 }],
  });

  assert.equal(result.suggestedTitle, "Tarjeta BBVA · Marzo");
  assert.equal(result.suggestedTagId, null);
  assert.equal(result.currency, "EUR");
  assert.equal(result.reportedTotal, 80);
  // Selected: 45.5 - 15.5 + 50.0 = 80.0 (payment excluded)
  assert.equal(result.computedTotal, 80);
  assert.equal(result.items.length, 4);

  assert.equal(result.items[0].amount, 45.5);
  assert.equal(result.items[0].selected, true);

  assert.equal(result.items[1].amount, -15.5);
  assert.equal(result.items[1].selected, true);
  assert.equal(result.items[1].outsideTargetMonth, true);

  assert.equal(result.items[2].possibleDuplicateOf, "Cena La Plaza");

  assert.equal(result.items[3].kind, "payment");
  assert.equal(result.items[3].selected, false);

  assert.ok(result.warnings.includes("out_of_month_dates"));
  assert.ok(result.warnings.includes("possible_duplicates"));
  assert.ok(result.warnings.includes("refunds_included"));
  assert.ok(result.warnings.includes("payments_excluded"));
  assert.ok(!result.warnings.includes("total_mismatch"));
  assert.ok(!result.warnings.includes("non_eur_currency"));
});

test("buildStatementScanResult flags total_mismatch, non_eur_currency, truncated_document, and keeps valid tag", () => {
  const result = buildStatementScanResult({
    raw: {
      suggestedTitle: null,
      suggestedTagId: 4,
      currency: "USD",
      reportedTotal: 100.0,
      items: [
        {
          label: "Hotel",
          rawDescription: "HOTEL",
          amount: 85.0,
          date: "2026-04-05",
          kind: "expense",
          note: "Billed in USD",
        },
      ],
    },
    filename: "statement.pdf",
    fileFormat: "pdf",
    truncated: true,
    targetYear: 2026,
    targetMonth: 4,
    monthName: "April",
    locale: "en",
    availableTags: [{ id: 4, name: "Travel" }],
    existingExpenses: [],
  });

  assert.equal(result.suggestedTitle, "Card statement · April");
  assert.equal(result.suggestedTagId, 4);
  assert.equal(result.items[0].rawDescription, null); // omitted when identical to label
  assert.ok(result.warnings.includes("non_eur_currency"));
  assert.ok(result.warnings.includes("truncated_document"));
  assert.ok(result.warnings.includes("total_mismatch"));
});

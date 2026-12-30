import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { WriteActionPreview } from "./ai-chat.ts";
import { markdownToTelegramHtml } from "./telegram.ts";
import {
  formatTelegramWriteAppliedMarkdown,
  formatTelegramWriteCancelledMarkdown,
  formatTelegramWriteFailedMarkdown,
  formatTelegramWritePreviewMarkdown,
  summarizeTelegramWriteForHistory,
  type ActionTranslator,
} from "./telegram-write-format.ts";

const messagesByLocale = {
  es: JSON.parse(readFileSync(new URL("../../messages/es.json", import.meta.url), "utf8")),
  en: JSON.parse(readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8")),
};

function makeActionTranslator(locale: "es" | "en"): ActionTranslator {
  const actions = messagesByLocale[locale].Assistant.actions as Record<string, unknown>;
  return (key, values) => {
    let cursor: unknown = actions;
    for (const part of key.split(".")) {
      cursor = (cursor as Record<string, unknown>)[part];
    }
    assert.equal(typeof cursor, "string", `Missing Assistant.actions.${key} (${locale})`);
    let out = cursor as string;
    if (values) {
      for (const [k, v] of Object.entries(values)) {
        out = out.replaceAll(`{${k}}`, String(v));
      }
    }
    return out;
  };
}

test("formats add_entry preview and applied messages cleanly in Spanish and HTML", () => {
  const tActions = makeActionTranslator("es");
  const preview: WriteActionPreview = {
    toolName: "add_entry",
    valid: true,
    summary: {
      year: 2026,
      month: 12,
      label: "Gimnasio",
      entryType: "expense",
      amount: 45,
      tag: { name: "Salud", color: "emerald" },
      isInvestment: false,
      isRecurring: false,
    },
    impact: {
      scope: "month",
      year: 2026,
      month: 12,
      savingsBefore: 1284.5,
      savingsAfter: 1239.5,
      endingBalanceBefore: 18465,
      endingBalanceAfter: 18420,
      yearFinalBalanceBefore: 18465,
      yearFinalBalanceAfter: 18420,
    },
  };

  const md = formatTelegramWritePreviewMarkdown({
    preview,
    rawInput: { year: 2026, month: 12, type: "expense", label: "Gimnasio", amount: 45 },
    locale: "es",
    tActions,
    expiresNote: "Caduca en 15 minutos.",
  });
  assert.match(md, /\*\*Añadir gasto · Requiere confirmación\*\*/);
  assert.match(md, /\*\*Gimnasio\*\*/);
  assert.match(md, /Etiqueta: Salud/);
  assert.match(md, /Ahorro de diciembre:/);
  assert.match(md, /\*Caduca en 15 minutos\.\*/);

  const appliedMd = formatTelegramWriteAppliedMarkdown({
    preview,
    rawInput: { year: 2026, month: 12, type: "expense", label: "Gimnasio", amount: 45 },
    toolOutput: {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            months: [{ year: 2026, month: 12, savings: 1239.5 }],
            yearFinalBalance: 18420,
          }),
        },
      ],
    },
    locale: "es",
    tActions,
  });
  assert.match(appliedMd, /✅ \*\*Añadir gasto · Guardado\*\*/);
  assert.match(appliedMd, /\[Ver diciembre\]\(\/2026\/12\)/);

  const html = markdownToTelegramHtml(appliedMd, "https://appgridly.com");
  assert.match(html, /<a href="https:\/\/appgridly\.com\/2026\/12">Ver diciembre<\/a>/);
});

test("formats update_year_config warnings, template changes and invalid previews", () => {
  const tActions = makeActionTranslator("en");
  const configPreview: WriteActionPreview = {
    toolName: "update_year_config",
    valid: true,
    summary: {
      year: 2026,
      fromMonth: 10,
      fieldsChanged: [
        { field: "estimatedSalary", before: 3000, after: 3200 },
        { field: "interestRate", before: 0.02, after: 0.025 },
      ],
    },
    impact: {
      scope: "months",
      year: 2026,
      affectedMonthCount: 3,
      yearFinalBalanceBefore: 18000,
      yearFinalBalanceAfter: 18610,
    },
    warnings: ["overwritesManualMonthEdits"],
  };

  const configMd = formatTelegramWritePreviewMarkdown({
    preview: configPreview,
    rawInput: { year: 2026, applyFromMonth: 10, estimatedSalary: 3200, interestRate: 0.025 },
    locale: "en",
    tActions,
  });
  assert.match(configMd, /\*\*Update year configuration · Needs confirmation\*\*/);
  assert.match(configMd, /From October through December 2026/);
  assert.match(configMd, /Estimated salary: ~~.*3,000\.00~~ → \*\*.*3,200\.00\*\*/);
  assert.match(configMd, /Annual interest rate: ~~2 %~~ → \*\*2\.5 %\*\*/);
  assert.match(configMd, /2026 final balance:/);
  assert.match(configMd, /\*Will overwrite manually edited fixed values from October through December\.\*/);

  const templatesPreview: WriteActionPreview = {
    toolName: "update_recurring_templates",
    valid: true,
    summary: {
      year: 2026,
      fromMonth: 6,
      templateChanges: {
        added: [{ label: "Cloud", amount: 12 }],
        updated: [{ label: "Gym", beforeAmount: 45, afterAmount: 50 }],
        removed: [{ label: "Old", amount: 10 }],
      },
    },
    warnings: ["recreatesMonthlyRecurringCopies"],
  };
  const templatesMd = formatTelegramWritePreviewMarkdown({
    preview: templatesPreview,
    rawInput: { year: 2026, applyFromMonth: 6 },
    locale: "en",
    tActions,
  });
  assert.match(templatesMd, /Add "Cloud"/);
  assert.match(templatesMd, /Update "Gym"/);
  assert.match(templatesMd, /Remove "Old"/);
  assert.match(templatesMd, /replace recurring expenses from June through December/);

  const invalidPreview: WriteActionPreview = {
    toolName: "delete_entry",
    valid: false,
    validationError: "Completed entries are locked.",
    summary: {},
  };
  const invalidMd = formatTelegramWritePreviewMarkdown({
    preview: invalidPreview,
    rawInput: { entryId: 12 },
    locale: "en",
    tActions,
  });
  assert.match(invalidMd, /⚠️ \*\*Delete entry · Could not apply\*\*/);
  assert.match(invalidMd, /Completed entries are locked\./);
});

test("formats cancelled, failed and history summaries", () => {
  const tActions = makeActionTranslator("es");
  const preview: WriteActionPreview = {
    toolName: "delete_entry",
    valid: true,
    summary: { year: 2026, month: 11, label: "Cena", entryType: "expense", amount: 38.5 },
  };
  const rawInput = { entryId: 9 };

  const cancelled = formatTelegramWriteCancelledMarkdown({ preview, rawInput, locale: "es", tActions });
  assert.match(cancelled, /❌ \*\*Eliminar movimiento · Cancelado\*\*/);
  assert.match(cancelled, /\*\*Cena\*\*/);

  const failed = formatTelegramWriteFailedMarkdown({
    preview,
    rawInput,
    errorMessage: "El movimiento está completado.",
    locale: "es",
    tActions,
  });
  assert.match(failed, /⚠️ \*\*Eliminar movimiento · No se ha podido aplicar\*\*/);
  assert.match(failed, /El movimiento está completado\./);

  const historyLine = summarizeTelegramWriteForHistory({
    status: "applied",
    preview,
    rawInput,
    locale: "es",
    tActions,
  });
  assert.doesNotMatch(historyLine, /\*\*/);
  assert.match(historyLine, /Eliminar movimiento \(Guardado\): Cena/);
});

test("formats update_expense_group preview with group tag note in Spanish and English", () => {
  const preview: WriteActionPreview = {
    toolName: "update_expense_group",
    valid: true,
    summary: {
      year: 2026,
      month: 5,
      label: "Viaje Roma",
      entryType: "expense",
      amount: 420,
      tag: { name: "Viajes", color: "blue" },
      tagAppliedToGroupEntries: true,
      fieldsChanged: [{ field: "tag", before: null, after: "Viajes" }],
    },
    impact: { scope: "none" },
  };

  const esMd = formatTelegramWritePreviewMarkdown({
    preview,
    rawInput: { groupId: 30, tag: "Viajes" },
    locale: "es",
    tActions: makeActionTranslator("es"),
  });
  assert.match(esMd, /\*\*Editar grupo de gastos · Requiere confirmación\*\*/);
  assert.match(esMd, /\*\*Viaje Roma\*\*/);
  assert.match(esMd, /La etiqueta se aplicará al grupo y a todos sus gastos/);

  const enMd = formatTelegramWritePreviewMarkdown({
    preview,
    rawInput: { groupId: 30, tag: "Viajes" },
    locale: "en",
    tActions: makeActionTranslator("en"),
  });
  assert.match(enMd, /\*\*Update expense group · Needs confirmation\*\*/);
  assert.match(enMd, /The tag will be applied to the group and all its entries/);
});

test("formats historical year preview and applied confirmation with /evolution link", () => {
  const preview: WriteActionPreview = {
    toolName: "update_historical_year",
    valid: true,
    summary: {
      year: 2023,
      fieldsChanged: [
        { field: "year", before: 2024, after: 2023 },
        { field: "finalBalance", before: 12000, after: 14500 },
        { field: "savingsRate", before: 0.2, after: 0.3 },
      ],
    },
    impact: {
      scope: "historical",
      year: 2023,
      savingsBefore: 2000,
      savingsAfter: 4500,
    },
  };

  const previewMd = formatTelegramWritePreviewMarkdown({
    preview,
    rawInput: { year: 2024, newYear: 2023, finalBalance: 14500, savingsRate: 0.3 },
    locale: "es",
    tActions: makeActionTranslator("es"),
  });
  assert.match(previewMd, /\*\*Editar año histórico · Requiere confirmación\*\*/);
  assert.match(previewMd, /\*\*2023\*\*/);
  assert.match(previewMd, /Año: ~~2024~~ → \*\*2023\*\*/);
  assert.match(previewMd, /Tasa de ahorro: ~~20 %~~ → \*\*30 %\*\*/);
  assert.match(previewMd, /Ahorro de 2023:/);

  const appliedMd = formatTelegramWriteAppliedMarkdown({
    preview,
    rawInput: { year: 2024, newYear: 2023, finalBalance: 14500, savingsRate: 0.3 },
    toolOutput: {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            historicalYear: {
              year: 2023,
              startingBalance: 10000,
              finalBalance: 14500,
              savedAmount: 4500,
              investedAmount: 2000,
              interestsEarned: 0,
              savingsRate: 0.3,
            },
          }),
        },
      ],
    },
    locale: "es",
    tActions: makeActionTranslator("es"),
  });
  assert.match(appliedMd, /✅ \*\*Editar año histórico · Guardado\*\*/);
  assert.match(appliedMd, /Ahorro de 2023:/);
  assert.match(appliedMd, /\[Ver evolución\]\(\/evolution\)/);
});

# Feature: Card Statement Import

Users can upload a credit or debit card statement (`.pdf`, `.xlsx`, `.xls`, `.csv`, or `.md`/`.txt`) inside a month's **Additional expenses** card, have an AI model extract and clean its transactions, review and edit the draft, and save the confirmed expenses atomically as a new editable expense group in that month.

## Availability & Configuration

Statement import shares the same availability flag and monthly EUR usage budget as the [AI Assistant](ai-assistant.md) (`isAiAssistantEnabled()` and `ai_monthly_usage` in `src/lib/server/ai-usage.ts`). When AI is unavailable or the monthly view is read-only (such as the public demo), the **Import statement** action is hidden and the scan endpoint returns `503`.

| Variable | Default | Notes |
|---|---|---|
| `AI_STATEMENT_MODEL` | `AI_CHAT_MODEL` (`openai/gpt-6-luna`) | Optional Vercel AI Gateway `provider/model` override for statement scanning (must support `file-input` for PDFs and structured outputs) |
| `AI_STATEMENT_REASONING_EFFORT` | `low` | Portable reasoning effort passed to `generateText` for fast, low-cost extraction |

## File Parsing & Privacy

Uploaded files are read strictly in memory inside `POST /api/months/[monthId]/statement-imports/scan` (`maxDuration = 60`, `Cache-Control: no-store`, max size 4 MB) and discarded immediately after scanning — no file is ever written to disk, object storage, or PostgreSQL.

`parseStatementFile` (`src/lib/server/statement-file-parser.ts`) inspects magic bytes first so misnamed bank exports work reliably:

- **PDF (`%PDF-`):** passed natively as a multimodal `file` part (`mediaType: "application/pdf"`) to the AI model without brittle text-only PDF extraction.
- **OOXML Excel (`PK\x03\x04`, `.xlsx` or misnamed `.xls`):** parsed with `ExcelJS` into compact tab-separated sheets (capped at 2,000 rows/sheet and 50,000 cells).
- **Legacy Excel (`D0 CF 11 E0`, BIFF8 `.xls`):** parsed with `xls-reader` (`maxCells: 50_000`), mapping password-protected workbooks to `encrypted_file`.
- **HTML / SpreadsheetML disguised as `.xls`:** decoded as UTF-8 with Windows-1252 fallback (for Spanish bank exports) and converted to clean tabular text.
- **CSV / Markdown / plain text:** decoded as UTF-8 with Windows-1252 fallback.

All extracted plain text passes through `redactSensitiveStatementText` (`src/lib/statement-import.ts`) to mask IBANs and 13–19 digit card PANs (preserving only the last 4 digits) before leaving the server, and is capped at `STATEMENT_MAX_TEXT_CHARS` (120,000 chars).

## AI Extraction & Deterministic Validation

`scanStatementDocumentWithAi` (`src/lib/server/statement-scanner.ts`) calls AI SDK `generateText` with `Output.object({ schema })` and records tokens and Gateway cost into `ai_monthly_usage`.

The system prompt treats document content strictly as untrusted data and asks the model to:
- Extract each individual transaction, clean cryptic merchant strings into readable `label`s while keeping `rawDescription`, and extract `date`, `currency`, `reportedTotal`, `suggestedTitle`, and an optional section-level `suggestedTagId` (only from the user's real tag list).
- Classify each line as `expense`, `refund`, `payment` (card bill settlement / direct debit), or `ignored` (subtotals/balances).

`buildStatementScanResult` applies deterministic post-processing:
- Normalizes signs (`expense` positive, `refund` negative).
- Pre-selects `expense` and `refund` rows and leaves `payment` and `ignored` rows unchecked by default.
- Strips any `suggestedTagId` not owned by the user.
- Flags `outsideTargetMonth` dates, `possibleDuplicateOf` matches against existing expenses in the same month, `non_eur_currency`, `truncated_document`, and `total_mismatch` against `reportedTotal`.

## Review UI & Atomic Persistence

- **Entry point:** `AdditionalEntriesCard` (`src/components/monthly/additional-entries-card.tsx`) exposes **Import statement** beside **Add entry** and **Add group** for editable expense cards when AI is enabled. Inside narrow containers (`< @sm`), **Add group** and **Import statement** stack together on a second row below **Add entry** without leaving a trailing divider.
- **Modal:** `StatementImportModal` (`src/components/monthly/statement-import-modal.tsx`) renders a centered `Dialog` on desktop (`>= 768px`) and a bottom `Sheet` on mobile (`< 768px`), closing automatically if the user switches months.
  - **Upload step:** drag-and-drop zone + file picker with client-side size/extension validation and cancelable scanning via `AbortController`.
  - **Review step:** editable section name, section-level `TagPicker`, live selected-count and total summary with automatic comparison against `reportedTotal`, contextual warning banner, select/deselect all, manual row addition, and per-row editing (checkbox, description, signed amount expression via `parseStatementAmountInput`, badges for payments/refunds/other-month/possible duplicates, and row removal).
- **Save endpoint:** `POST /api/months/[monthId]/statement-imports` runs `importStatementExpenseGroup` (`src/lib/server/mutations/entry-groups.ts`) inside `withFinancialTransaction`. It validates `label`, optional owned `tagId`, and up to 250 non-zero finite entries, creates a standard editable `additional_entry_groups` row (`isCompleted: false`), batch-inserts all child `additional_entries` (`type: "expense"`, `isCompleted: false`, inheriting the group's `tagId`), and runs `propagateYearCarryOver` once for the entire batch.
- **Client update:** `MonthOverview` inserts the returned `AdditionalEntryGroup` into local `YearData` and recalculates the month chain without calling `router.refresh()`.

## i18n & Tests

- Copy lives under `Monthly.additionalEntries.importStatement` and `Monthly.statementImport` in `messages/es.json` and `messages/en.json`.
- Unit and boundary tests live in `src/lib/statement-import.test.ts`, `src/lib/server/statement-file-parser.test.ts`, `src/lib/server/statement-scanner.test.ts`, `src/app/api/months/[monthId]/statement-imports/route.test.ts`, and `tests/financial-write-boundaries.test.mjs`.

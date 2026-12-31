import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { STATEMENT_MAX_FILE_BYTES } from "../statement-import.ts";
import { parseStatementFile, StatementFileParseError } from "./statement-file-parser.ts";

test("parseStatementFile detects PDF files by magic bytes", async () => {
  const bytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
  const result = await parseStatementFile({
    bytes,
    filename: "extracto-marzo.pdf",
    mimeType: "application/pdf",
  });

  assert.equal(result.kind, "pdf");
  assert.equal(result.format, "pdf");
  assert.equal(result.filename, "extracto-marzo.pdf");
  assert.equal(result.data.byteLength, bytes.byteLength);
});

test("parseStatementFile extracts tabular text from real .xlsx workbooks and redacts PAN/IBAN", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Movimientos");
  sheet.addRow(["Cuenta", "ES91 2100 0418 4502 0005 1332"]);
  sheet.addRow(["Fecha", "Concepto", "Importe"]);
  sheet.addRow([new Date(Date.UTC(2026, 2, 10)), "MERCADONA 4548 1234 5678 9012", -42.5]);
  sheet.addRow([new Date(Date.UTC(2026, 2, 12)), "CAFETERIA CENTRAL", -3.8]);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(rawBuffer);

  // Even if a bank names an OOXML workbook ".xls", ZIP magic bytes route it to ExcelJS.
  const result = await parseStatementFile({
    bytes,
    filename: "extracto.xls",
    mimeType: "application/vnd.ms-excel",
  });

  assert.equal(result.kind, "text");
  if (result.kind === "text") {
    assert.equal(result.format, "xlsx");
    assert.ok(result.text.includes("--- Sheet: Movimientos ---"));
    assert.ok(result.text.includes("[IBAN]"));
    assert.ok(result.text.includes("****9012"));
    assert.ok(result.text.includes("2026-03-10"));
    assert.ok(result.text.includes("-42.5"));
  }
});

test("parseStatementFile parses HTML-disguised .xls bank exports including Windows-1252 characters", async () => {
  // Encode "Café · 4,50 €" in Windows-1252: é = 0xE9, € = 0x80
  const prefix = new TextEncoder().encode("<html><body><table><tr><th>Concepto</th><th>Importe</th></tr><tr><td>Caf");
  const win1252Mid = new Uint8Array([0xe9]); // é
  const mid2 = new TextEncoder().encode("</td><td>4,50 ");
  const euroByte = new Uint8Array([0x80]); // €
  const suffix = new TextEncoder().encode("</td></tr></table></body></html>");

  const bytes = new Uint8Array(prefix.length + win1252Mid.length + mid2.length + euroByte.length + suffix.length);
  let offset = 0;
  for (const part of [prefix, win1252Mid, mid2, euroByte, suffix]) {
    bytes.set(part, offset);
    offset += part.length;
  }

  const result = await parseStatementFile({
    bytes,
    filename: "movimientos_bbva.xls",
    mimeType: "application/vnd.ms-excel",
  });

  assert.equal(result.kind, "text");
  if (result.kind === "text") {
    assert.equal(result.format, "html-xls");
    assert.ok(result.text.includes("Café"));
    assert.ok(result.text.includes("4,50 €"));
  }
});

test("parseStatementFile handles Markdown and CSV statements", async () => {
  const md = new TextEncoder().encode("# Gastos Visa\n- Mercadona: 35,20 €\n- Uber: 14,50 €\n");
  const mdRes = await parseStatementFile({ bytes: md, filename: "gastos.md" });
  assert.equal(mdRes.kind, "text");
  if (mdRes.kind === "text") {
    assert.equal(mdRes.format, "markdown");
    assert.ok(mdRes.text.includes("Mercadona: 35,20 €"));
  }

  const csv = new TextEncoder().encode("Fecha;Concepto;Importe\n2026-03-04;Zara;-49,95\n");
  const csvRes = await parseStatementFile({ bytes: csv, filename: "tarjeta.csv", mimeType: "text/csv" });
  assert.equal(csvRes.kind, "text");
  if (csvRes.kind === "text") {
    assert.equal(csvRes.format, "csv");
    assert.ok(csvRes.text.includes("Zara;-49,95"));
  }
});

test("parseStatementFile rejects empty, oversized, corrupt OLE2, and unsupported binary files", async () => {
  await assert.rejects(
    () => parseStatementFile({ bytes: new Uint8Array(0), filename: "empty.md" }),
    (err: unknown) => err instanceof StatementFileParseError && err.code === "empty_file"
  );

  await assert.rejects(
    () => parseStatementFile({ bytes: new Uint8Array(STATEMENT_MAX_FILE_BYTES + 1), filename: "huge.pdf" }),
    (err: unknown) => err instanceof StatementFileParseError && err.code === "file_too_large"
  );

  // Corrupt OLE2 header (D0 CF 11 E0 A1 B1 1A E1 + garbage)
  const corruptOle2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 1, 2, 3]);
  await assert.rejects(
    () => parseStatementFile({ bytes: corruptOle2, filename: "broken.xls" }),
    (err: unknown) => err instanceof StatementFileParseError && err.code === "corrupt_file"
  );

  // Unsupported binary (PNG header)
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  await assert.rejects(
    () => parseStatementFile({ bytes: png, filename: "receipt.png", mimeType: "image/png" }),
    (err: unknown) => err instanceof StatementFileParseError && err.code === "unsupported_format"
  );
});

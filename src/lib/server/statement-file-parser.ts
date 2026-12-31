import ExcelJS from "exceljs";
import { cellToString, readXls, XlsError } from "xls-reader";
import {
  isSupportedStatementFilename,
  redactSensitiveStatementText,
  STATEMENT_MAX_FILE_BYTES,
  STATEMENT_MAX_TEXT_CHARS,
  type StatementFileFormat,
} from "../statement-import.ts";

export type StatementFileErrorCode =
  | "empty_file"
  | "file_too_large"
  | "unsupported_format"
  | "encrypted_file"
  | "corrupt_file"
  | "no_readable_content";

export class StatementFileParseError extends Error {
  readonly code: StatementFileErrorCode;

  constructor(code: StatementFileErrorCode, message: string) {
    super(message);
    this.name = "StatementFileParseError";
    this.code = code;
  }
}

export type ParsedStatementDocument =
  | {
      kind: "pdf";
      format: "pdf";
      data: Uint8Array;
      filename: string;
      truncated: false;
    }
  | {
      kind: "text";
      format: Exclude<StatementFileFormat, "pdf">;
      text: string;
      filename: string;
      truncated: boolean;
    };

const MAX_SPREADSHEET_CELLS = 50_000;
const MAX_SPREADSHEET_ROWS_PER_SHEET = 2_000;

function hasBytesAt(bytes: Uint8Array, offset: number, expected: number[]): boolean {
  if (bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

function isPdfBytes(bytes: Uint8Array): boolean {
  // "%PDF-"
  return hasBytesAt(bytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2d]);
}

function isZipBytes(bytes: Uint8Array): boolean {
  // "PK\x03\x04" or "PK\x05\x06"
  return (
    hasBytesAt(bytes, 0, [0x50, 0x4b, 0x03, 0x04]) ||
    hasBytesAt(bytes, 0, [0x50, 0x4b, 0x05, 0x06])
  );
}

function isOle2Bytes(bytes: Uint8Array): boolean {
  // OLE2 Compound Document Header: D0 CF 11 E0 A1 B1 1A E1
  return hasBytesAt(bytes, 0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
}

function formatIsoUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function stringifyExcelJsCellValue(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return formatIsoUtcDate(value);
  if (typeof value === "string") return value.replace(/\r?\n/g, " ").trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => part.text ?? "")
        .join("")
        .replace(/\r?\n/g, " ")
        .trim();
    }
    if ("result" in value && value.result !== undefined) {
      return stringifyExcelJsCellValue(value.result as ExcelJS.CellValue);
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text.replace(/\r?\n/g, " ").trim();
    }
    if ("error" in value && typeof value.error === "string") {
      return value.error;
    }
  }

  return "";
}

function formatSheetRows(sheetName: string, rows: string[][]): string {
  const cleanedRows: string[] = [];
  for (const row of rows) {
    let lastNonEmpty = -1;
    for (let i = row.length - 1; i >= 0; i--) {
      if (row[i] !== "") {
        lastNonEmpty = i;
        break;
      }
    }
    if (lastNonEmpty === -1) continue;
    cleanedRows.push(row.slice(0, lastNonEmpty + 1).join("\t"));
  }
  if (cleanedRows.length === 0) return "";
  return `--- Sheet: ${sheetName} ---\n${cleanedRows.join("\n")}`;
}

function finalizeTextResult(
  rawText: string,
  format: Exclude<StatementFileFormat, "pdf">,
  filename: string,
  alreadyTruncated = false
): ParsedStatementDocument {
  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) {
    throw new StatementFileParseError("no_readable_content", "The uploaded file contains no readable text.");
  }

  const redacted = redactSensitiveStatementText(normalized);
  const truncated = alreadyTruncated || redacted.length > STATEMENT_MAX_TEXT_CHARS;
  const text = redacted.length > STATEMENT_MAX_TEXT_CHARS
    ? redacted.slice(0, STATEMENT_MAX_TEXT_CHARS)
    : redacted;

  return {
    kind: "text",
    format,
    text,
    filename,
    truncated,
  };
}

async function parseXlsxBuffer(bytes: Uint8Array, filename: string): Promise<ParsedStatementDocument> {
  const workbook = new ExcelJS.Workbook();
  try {
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await workbook.xlsx.load(arrayBuffer);
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : "";
    if (message.includes("encrypt") || message.includes("password")) {
      throw new StatementFileParseError("encrypted_file", "Password-protected spreadsheets are not supported.");
    }
    throw new StatementFileParseError("corrupt_file", "Could not read the Excel (.xlsx) workbook.");
  }

  const sheetBlocks: string[] = [];
  let totalCells = 0;
  let truncated = false;

  for (const worksheet of workbook.worksheets) {
    if (worksheet.state === "veryHidden") continue;
    const rows: string[][] = [];
    let rowCount = 0;

    worksheet.eachRow({ includeEmpty: false }, (row) => {
      if (rowCount >= MAX_SPREADSHEET_ROWS_PER_SHEET || totalCells >= MAX_SPREADSHEET_CELLS) {
        truncated = true;
        return;
      }
      rowCount += 1;
      const values: string[] = [];
      const colCount = Math.min(row.cellCount, 50);
      for (let col = 1; col <= colCount; col++) {
        if (totalCells >= MAX_SPREADSHEET_CELLS) {
          truncated = true;
          break;
        }
        totalCells += 1;
        values.push(stringifyExcelJsCellValue(row.getCell(col).value));
      }
      rows.push(values);
    });

    const formatted = formatSheetRows(worksheet.name, rows);
    if (formatted) sheetBlocks.push(formatted);
  }

  return finalizeTextResult(sheetBlocks.join("\n\n"), "xlsx", filename, truncated);
}

function parseLegacyXlsBuffer(bytes: Uint8Array, filename: string): ParsedStatementDocument {
  let workbook;
  try {
    workbook = readXls(bytes, { maxCells: MAX_SPREADSHEET_CELLS });
  } catch (error) {
    if (error instanceof XlsError) {
      if (error.reason === "encrypted") {
        throw new StatementFileParseError("encrypted_file", "Password-protected .xls files are not supported.");
      }
      if (error.reason === "too-large") {
        throw new StatementFileParseError("file_too_large", "The spreadsheet has too many cells to process.");
      }
      throw new StatementFileParseError("corrupt_file", `Could not read the .xls file (${error.reason}).`);
    }
    throw new StatementFileParseError("corrupt_file", "Could not read the .xls workbook.");
  }

  const sheetBlocks: string[] = [];
  let truncated = false;

  for (const sheet of workbook.sheets) {
    if (sheet.visibility === "very-hidden") continue;
    const rows: string[][] = [];
    const maxRows = Math.min(sheet.rows.length, MAX_SPREADSHEET_ROWS_PER_SHEET);
    if (sheet.rows.length > MAX_SPREADSHEET_ROWS_PER_SHEET) {
      truncated = true;
    }
    for (let r = 0; r < maxRows; r++) {
      const sourceRow = sheet.rows[r];
      const maxCols = Math.min(sourceRow.length, 50);
      const rendered: string[] = [];
      for (let c = 0; c < maxCols; c++) {
        rendered.push(cellToString(sourceRow[c], { dateFormat: "compact" }).replace(/\r?\n/g, " ").trim());
      }
      rows.push(rendered);
    }
    const formatted = formatSheetRows(sheet.name, rows);
    if (formatted) sheetBlocks.push(formatted);
  }

  return finalizeTextResult(sheetBlocks.join("\n\n"), "xls", filename, truncated);
}

function decodeTextBuffer(bytes: Uint8Array): string {
  // Handle UTF-16 BOMs if present
  if (hasBytesAt(bytes, 0, [0xff, 0xfe])) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (hasBytesAt(bytes, 0, [0xfe, 0xff])) {
    return new TextDecoder("utf-16be").decode(bytes);
  }

  // Reject binary payloads containing null bytes in the first 4 KB
  const sampleLen = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0x00) {
      throw new StatementFileParseError("unsupported_format", "Binary file format is not supported.");
    }
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Many Spanish bank CSV and HTML-.xls exports use Windows-1252 / ISO-8859-1.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  euro: "€",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  Ntilde: "Ñ",
  Uuml: "Ü",
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const codePoint = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    if (entity.startsWith("#")) {
      const codePoint = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    return HTML_ENTITY_MAP[entity] ?? match;
  });
}

function looksLikeMarkupSpreadsheet(text: string): boolean {
  const head = text.slice(0, 2048).trimStart().toLowerCase();
  if (
    head.startsWith("<!doctype html") ||
    head.startsWith("<html") ||
    head.startsWith("<table") ||
    head.startsWith("<meta") ||
    head.startsWith("<?xml")
  ) {
    return true;
  }
  return /<tr[\s>]/i.test(head) && /<td[\s>]/i.test(head);
}

function extractTextFromMarkupSpreadsheet(markup: string): string {
  const withoutNoise = markup
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "");

  const structured = withoutNoise
    .replace(/<\/(?:tr|row|p|div|li|h[1-6])>/gi, "\n")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:td|th|cell|data)>/gi, "\t")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(structured);
  return decoded
    .split("\n")
    .map((line) =>
      line
        .split("\t")
        .map((cell) => cell.replace(/\s+/g, " ").trim())
        .filter((cell, index, arr) => cell !== "" || index < arr.length - 1)
        .join("\t")
        .trim()
    )
    .filter((line) => line.length > 0)
    .join("\n");
}

export async function parseStatementFile(input: {
  bytes: Uint8Array;
  filename: string;
  mimeType?: string | null;
}): Promise<ParsedStatementDocument> {
  const { bytes, filename, mimeType } = input;
  const safeName = filename.trim() || "statement";

  if (bytes.byteLength === 0) {
    throw new StatementFileParseError("empty_file", "The uploaded file is empty.");
  }
  if (bytes.byteLength > STATEMENT_MAX_FILE_BYTES) {
    throw new StatementFileParseError("file_too_large", "The uploaded file exceeds the 4 MB limit.");
  }

  // 1. Native PDF (magic bytes)
  if (isPdfBytes(bytes)) {
    return {
      kind: "pdf",
      format: "pdf",
      data: bytes,
      filename: safeName,
      truncated: false,
    };
  }

  // 2. OOXML .xlsx (ZIP container — even if a bank named it .xls)
  if (isZipBytes(bytes)) {
    return parseXlsxBuffer(bytes, safeName);
  }

  // 3. Legacy BIFF8 .xls (OLE2 container)
  if (isOle2Bytes(bytes)) {
    return parseLegacyXlsBuffer(bytes, safeName);
  }

  // 4. Text-based files: HTML/XML-disguised .xls, CSV, Markdown, plain text
  const lowerName = safeName.toLowerCase();
  const lowerMime = (mimeType ?? "").toLowerCase();
  const allowedByNameOrMime =
    isSupportedStatementFilename(safeName) ||
    lowerMime.startsWith("text/") ||
    lowerMime === "application/vnd.ms-excel";

  if (!allowedByNameOrMime) {
    throw new StatementFileParseError("unsupported_format", "Unsupported file format.");
  }

  const decoded = decodeTextBuffer(bytes);
  if (looksLikeMarkupSpreadsheet(decoded)) {
    const extracted = extractTextFromMarkupSpreadsheet(decoded);
    return finalizeTextResult(extracted, "html-xls", safeName);
  }

  const format: Exclude<StatementFileFormat, "pdf"> =
    lowerName.endsWith(".csv") || lowerMime === "text/csv" ? "csv" : "markdown";
  return finalizeTextResult(decoded, format, safeName);
}

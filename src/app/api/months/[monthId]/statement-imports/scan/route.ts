import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { additionalEntries, tags, years } from "@/db/schema";
import { getUserMonthlyAiUsage, isAiAssistantEnabled } from "@/lib/server/ai-usage";
import { getOwnedMonth } from "@/lib/server/ownership";
import { getSessionUser } from "@/lib/server/session";
import {
  parseStatementFile,
  StatementFileParseError,
} from "@/lib/server/statement-file-parser";
import { scanStatementDocumentWithAi } from "@/lib/server/statement-scanner";
import { formatMonthName } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(
  request: Request,
  { params }: { params: Promise<{ monthId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (!isAiAssistantEnabled()) {
    return Response.json({ error: "assistant_unavailable" }, { status: 503, headers: NO_STORE });
  }

  const { monthId } = await params;
  const parsedMonthId = Number.parseInt(monthId, 10);
  if (!Number.isInteger(parsedMonthId) || parsedMonthId <= 0) {
    return Response.json({ error: "invalid_month" }, { status: 400, headers: NO_STORE });
  }

  const month = await getOwnedMonth(user.id, parsedMonthId);
  if (!month) {
    return Response.json({ error: "month_not_found" }, { status: 404, headers: NO_STORE });
  }

  let usage;
  try {
    usage = await getUserMonthlyAiUsage(user.id);
  } catch (error) {
    console.error("Failed to check AI usage for statement scan:", error);
    return Response.json({ error: "scan_failed" }, { status: 500, headers: NO_STORE });
  }

  if (usage.isLimitReached) {
    return Response.json(
      { error: "monthlyLimitReached", usage },
      { status: 429, headers: NO_STORE }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "invalid_form_data" }, { status: 400, headers: NO_STORE });
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return Response.json({ error: "missing_file" }, { status: 400, headers: NO_STORE });
  }

  const rawLocale = formData.get("locale");
  const locale = rawLocale === "en" ? "en" : "es";

  let parsedDocument;
  try {
    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    parsedDocument = await parseStatementFile({
      bytes,
      filename: fileEntry.name || "statement",
      mimeType: fileEntry.type || null,
    });
  } catch (error) {
    if (error instanceof StatementFileParseError) {
      const status = error.code === "file_too_large" ? 413 : 400;
      return Response.json({ error: error.code }, { status, headers: NO_STORE });
    }
    console.error("Unexpected statement parse error:", error);
    return Response.json({ error: "corrupt_file" }, { status: 400, headers: NO_STORE });
  }

  try {
    const [yearRows, userTags, existingEntryRows] = await Promise.all([
      db
        .select({ year: years.year })
        .from(years)
        .where(eq(years.id, month.yearId))
        .limit(1),
      db
        .select({ id: tags.id, name: tags.name })
        .from(tags)
        .where(eq(tags.userId, user.id)),
      db
        .select({ label: additionalEntries.label, amount: additionalEntries.amount })
        .from(additionalEntries)
        .where(
          and(
            eq(additionalEntries.monthId, month.id),
            eq(additionalEntries.type, "expense")
          )
        ),
    ]);

    const targetYear = yearRows[0]?.year ?? new Date().getFullYear();
    const monthName = formatMonthName(month.month, locale);

    const scanResult = await scanStatementDocumentWithAi({
      userId: user.id,
      document: parsedDocument,
      targetYear,
      targetMonth: month.month,
      monthName,
      locale,
      availableTags: userTags,
      existingExpenses: existingEntryRows.map((row) => ({
        label: row.label,
        amount: Number(row.amount),
      })),
      abortSignal: request.signal,
    });

    return Response.json(scanResult, { status: 200, headers: NO_STORE });
  } catch (error) {
    if (request.signal.aborted) {
      return new Response(null, { status: 499, headers: NO_STORE });
    }
    console.error("AI statement scan failed:", error);
    return Response.json({ error: "scan_failed" }, { status: 500, headers: NO_STORE });
  }
}

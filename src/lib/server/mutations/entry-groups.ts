import { and, eq } from "drizzle-orm";
import type { FinancialTransaction } from "@/db/financial-transaction";
import { additionalEntries, additionalEntryGroups, tags } from "@/db/schema";
import { COMPLETED_LOCK_ERROR, isCompletionOnlyRequest } from "@/lib/additional-entry-completion";
import { parseStatementImportPayload } from "@/lib/statement-import";
import { getOwnedGroup, getOwnedMonth } from "@/lib/server/ownership";
import { getYearNumberForYearId, propagateYearCarryOver } from "@/lib/server/year-carry-over";
import type { AdditionalEntryRow } from "./entries";
import { fail, succeed, type MutationResult } from "./result";

export type AdditionalEntryGroupRow = typeof additionalEntryGroups.$inferSelect;

export interface ImportedStatementGroupResult {
  group: AdditionalEntryGroupRow;
  entries: AdditionalEntryRow[];
}

/** Fields as received from a client (JSON body or MCP tool). Validation happens here. */
export type AdditionalEntryGroupInput = Record<string, unknown>;

export async function updateAdditionalEntryGroup(
  userId: string,
  monthId: number,
  groupId: number,
  body: AdditionalEntryGroupInput,
  db: FinancialTransaction,
): Promise<MutationResult<AdditionalEntryGroupRow>> {
  const month = await getOwnedMonth(userId, monthId, db);
  if (!month) return fail(404, "Month not found");

  const group = await getOwnedGroup(userId, monthId, groupId, db);
  if (!group) return fail(404, "Group not found");

  if (!isCompletionOnlyRequest(body, group.isCompleted)) {
    return fail(409, COMPLETED_LOCK_ERROR);
  }

  const hasLabel = body.label !== undefined;
  const label = hasLabel ? (typeof body.label === "string" ? body.label.trim() : "") : group.label;
  if (!label) {
    return fail(400, "label is required");
  }

  const groupUpdate: {
    label: string;
    tagId?: number | null;
    monthId?: number;
    isCompleted?: boolean;
  } = { label };

  let affectsCarryOver = false;
  if (body.isCompleted !== undefined) {
    if (typeof body.isCompleted !== "boolean") {
      return fail(400, "isCompleted must be a boolean");
    }
    groupUpdate.isCompleted = body.isCompleted;
  }

  let targetMonth = month;
  if (body.monthId !== undefined) {
    const targetMonthId = parseInt(String(body.monthId), 10);
    if (Number.isNaN(targetMonthId)) {
      return fail(400, "Invalid target month");
    }
    const ownedTargetMonth = await getOwnedMonth(userId, targetMonthId, db);
    if (!ownedTargetMonth) {
      return fail(404, "Target month not found");
    }
    if (ownedTargetMonth.yearId !== month.yearId) {
      return fail(400, "Target month must be in the same year");
    }
    targetMonth = ownedTargetMonth;
    groupUpdate.monthId = ownedTargetMonth.id;
    affectsCarryOver = ownedTargetMonth.id !== month.id;
  }

  let newTagId: number | null | undefined;
  if (body.tagId !== undefined) {
    const validatedTagId = body.tagId as number | null;
    if (validatedTagId !== null && !(Number.isInteger(validatedTagId) && validatedTagId > 0)) {
      return fail(404, "Tag not found");
    }
    if (validatedTagId !== null) {
      const ownedTag = await db
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.id, validatedTagId), eq(tags.userId, userId)));
      if (ownedTag.length === 0) {
        return fail(404, "Tag not found");
      }
    }
    newTagId = validatedTagId;
    groupUpdate.tagId = validatedTagId;
  }

  const [updated] = await db
    .update(additionalEntryGroups)
    .set(groupUpdate)
    .where(eq(additionalEntryGroups.id, group.id))
    .returning();

  if (body.monthId !== undefined) {
    await db
      .update(additionalEntries)
      .set({ monthId: targetMonth.id })
      .where(eq(additionalEntries.groupId, group.id));
  }

  if (newTagId !== undefined) {
    await db
      .update(additionalEntries)
      .set({ tagId: newTagId })
      .where(eq(additionalEntries.groupId, group.id));
  }

  if (affectsCarryOver) {
    const yearNumber = await getYearNumberForYearId(month.yearId, db);
    if (yearNumber !== null) {
      await propagateYearCarryOver(userId, yearNumber, db);
    }
  }

  return succeed(updated);
}

/** Deletes an expense group (DB cascade removes child entries) and returns the deleted group row. */
export async function deleteAdditionalEntryGroup(
  userId: string,
  monthId: number,
  groupId: number,
  db: FinancialTransaction,
): Promise<MutationResult<AdditionalEntryGroupRow>> {
  const month = await getOwnedMonth(userId, monthId, db);
  if (!month) return fail(404, "Month not found");

  const group = await getOwnedGroup(userId, monthId, groupId, db);
  if (!group) return fail(404, "Group not found");

  if (group.isCompleted) {
    return fail(409, COMPLETED_LOCK_ERROR);
  }

  await db
    .delete(additionalEntryGroups)
    .where(eq(additionalEntryGroups.id, group.id));

  const yearNumber = await getYearNumberForYearId(month.yearId, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }

  return succeed(group);
}

/**
 * Atomically creates a new editable expense group and batch-inserts all confirmed
 * statement entries inside the caller's financial transaction, propagating yearly
 * carry-over once for the whole batch.
 */
export async function importStatementExpenseGroup(
  userId: string,
  monthId: number,
  body: unknown,
  db: FinancialTransaction,
): Promise<MutationResult<ImportedStatementGroupResult>> {
  const parsed = parseStatementImportPayload(body);
  if (!parsed.ok) {
    return fail(400, parsed.error);
  }

  if (!Number.isInteger(monthId) || monthId <= 0) {
    return fail(400, "Invalid monthId");
  }

  const month = await getOwnedMonth(userId, monthId, db);
  if (!month) {
    return fail(404, "Month not found");
  }

  const { label, tagId, entries } = parsed.value;

  if (tagId !== null) {
    const ownedTag = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.id, tagId), eq(tags.userId, userId)));
    if (ownedTag.length === 0) {
      return fail(404, "Tag not found");
    }
  }

  const [group] = await db
    .insert(additionalEntryGroups)
    .values({
      monthId: month.id,
      label,
      tagId,
      isCompleted: false,
    })
    .returning();

  const insertedEntries = await db
    .insert(additionalEntries)
    .values(
      entries.map((entry) => ({
        monthId: month.id,
        groupId: group.id,
        type: "expense" as const,
        label: entry.label,
        amount: String(entry.amount),
        isRecurring: false,
        isInvestment: false,
        isCompleted: false,
        tagId,
      }))
    )
    .returning();

  const yearNumber = await getYearNumberForYearId(month.yearId, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }

  return succeed({ group, entries: insertedEntries });
}

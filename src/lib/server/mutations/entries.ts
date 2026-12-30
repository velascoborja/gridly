import { and, eq } from "drizzle-orm";
import type { FinancialTransaction } from "@/db/financial-transaction";
import { additionalEntries, additionalEntryGroups, tags } from "@/db/schema";
import { ENTRY_AMOUNT_ERROR, isValidEntryAmount } from "@/lib/additional-entries";
import { COMPLETED_LOCK_ERROR, isCompletionOnlyRequest } from "@/lib/additional-entry-completion";
import {
  GROUPED_ENTRY_MONTH_ERROR,
  GROUPED_ENTRY_TAG_ERROR,
  validateGroupedEntryState,
} from "@/lib/additional-entry-grouping";
import { getOwnedEntry, getOwnedMonth } from "@/lib/server/ownership";
import { getYearNumberForYearId, propagateYearCarryOver } from "@/lib/server/year-carry-over";
import { fail, succeed, type MutationResult } from "./result";

export type AdditionalEntryRow = typeof additionalEntries.$inferSelect;

/** Fields as received from a client (JSON body or MCP tool). Validation happens here. */
export type AdditionalEntryInput = Record<string, unknown>;

export const INVESTMENT_REQUIRES_UNGROUPED_EXPENSE = "investment_requires_ungrouped_expense";

export async function createAdditionalEntry(
  userId: string,
  monthId: number,
  body: AdditionalEntryInput,
  db: FinancialTransaction,
): Promise<MutationResult<AdditionalEntryRow>> {
  const { type, label, amount, groupId, isRecurring, tagId, isInvestment = false } = body;

  if (!type || !label || amount === undefined) {
    return fail(400, "type, label, and amount are required");
  }
  if (type !== "income" && type !== "expense") {
    return fail(400, "type must be 'income' or 'expense'");
  }
  if (typeof label !== "string") {
    return fail(400, "label must be a string");
  }
  if (!isValidEntryAmount(amount)) {
    return fail(400, ENTRY_AMOUNT_ERROR);
  }
  if (typeof isInvestment !== "boolean") {
    return fail(400, "isInvestment must be a boolean");
  }
  if (isInvestment && (type !== "expense" || groupId != null)) {
    return fail(400, INVESTMENT_REQUIRES_UNGROUPED_EXPENSE);
  }

  const ownedMonth = await getOwnedMonth(userId, monthId, db);
  if (!ownedMonth) {
    return fail(404, "Month not found");
  }

  let entryTagId: number | null = null;

  if (groupId != null) {
    if (!(typeof groupId === "number" && Number.isInteger(groupId) && groupId > 0)) {
      return fail(400, "Invalid groupId");
    }
    const group = await db.query.additionalEntryGroups.findFirst({
      where: and(
        eq(additionalEntryGroups.id, groupId),
        eq(additionalEntryGroups.monthId, ownedMonth.id)
      ),
    });
    if (!group) {
      return fail(404, "Group not found");
    }
    if (group.isCompleted) {
      return fail(409, COMPLETED_LOCK_ERROR);
    }
    const groupingError = validateGroupedEntryState({
      type,
      isRecurring: isRecurring === true,
      entryMonthId: ownedMonth.id,
      groupMonthId: group.monthId,
    });
    if (groupingError) {
      return fail(400, groupingError);
    }
    entryTagId = group.tagId ?? null;
  } else if (tagId !== undefined && tagId !== null) {
    if (!(typeof tagId === "number" && Number.isInteger(tagId) && tagId > 0)) {
      return fail(404, "Tag not found");
    }
    const ownedTag = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.id, tagId), eq(tags.userId, userId)));
    if (ownedTag.length === 0) {
      return fail(404, "Tag not found");
    }
    entryTagId = tagId;
  }

  const [entry] = await db.insert(additionalEntries).values({
    monthId: ownedMonth.id,
    type,
    label,
    amount: String(amount),
    groupId: groupId == null ? null : (groupId as number),
    isRecurring: groupId == null && isRecurring === true,
    isInvestment,
    isCompleted: false,
    tagId: entryTagId,
  }).returning();

  const yearNumber = await getYearNumberForYearId(ownedMonth.yearId, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }

  return succeed(entry);
}

export async function updateAdditionalEntry(
  userId: string,
  monthId: number,
  entryId: number,
  body: AdditionalEntryInput,
  db: FinancialTransaction,
): Promise<MutationResult<AdditionalEntryRow>> {
  const month = await getOwnedMonth(userId, monthId, db);

  const updates: Partial<typeof additionalEntries.$inferInsert> = {};
  if (body.label !== undefined) {
    if (typeof body.label !== "string") {
      return fail(400, "label must be a string");
    }
    updates.label = body.label;
  }
  if (body.amount !== undefined) {
    if (!isValidEntryAmount(body.amount)) {
      return fail(400, ENTRY_AMOUNT_ERROR);
    }
    updates.amount = String(body.amount);
  }

  const entry = await getOwnedEntry(userId, entryId, db);
  if (!month || !entry || entry.monthId !== month.id) return fail(404, "Entry not found");

  let affectsCarryOver =
    body.amount !== undefined && Number(body.amount) !== Number(entry.amount);

  const sourceGroup = entry.groupId == null
    ? null
    : await db.query.additionalEntryGroups.findFirst({
        where: eq(additionalEntryGroups.id, entry.groupId),
      });

  if (sourceGroup?.isCompleted || !isCompletionOnlyRequest(body, entry.isCompleted)) {
    return fail(409, COMPLETED_LOCK_ERROR);
  }

  if (body.isCompleted !== undefined) {
    if (typeof body.isCompleted !== "boolean") {
      return fail(400, "isCompleted must be a boolean");
    }
    updates.isCompleted = body.isCompleted;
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
    updates.monthId = targetMonth.id;
    if (targetMonth.id !== entry.monthId) {
      affectsCarryOver = true;
    }
  }

  let targetGroup = sourceGroup;
  if (body.groupId !== undefined) {
    if (body.groupId === null) {
      updates.groupId = null;
      targetGroup = null;
    } else {
      const groupId = parseInt(String(body.groupId), 10);
      if (Number.isNaN(groupId)) {
        return fail(400, "Invalid groupId");
      }
      const group = await db.query.additionalEntryGroups.findFirst({
        where: and(
          eq(additionalEntryGroups.id, groupId),
          eq(additionalEntryGroups.monthId, targetMonth.id)
        ),
      });
      if (!group) {
        return fail(404, "Group not found");
      }
      if (group.isCompleted) {
        return fail(409, COMPLETED_LOCK_ERROR);
      }
      targetGroup = group;
      updates.groupId = groupId;
      updates.isRecurring = false;
      updates.tagId = group.tagId ?? null;
    }
  } else if (sourceGroup && targetMonth.id !== month.id) {
    return fail(400, GROUPED_ENTRY_MONTH_ERROR);
  }

  if (body.isRecurring !== undefined) {
    if (typeof body.isRecurring !== "boolean") {
      return fail(400, "isRecurring must be a boolean");
    }
    updates.isRecurring = body.isRecurring === true;
  }

  if (body.isInvestment !== undefined) {
    if (typeof body.isInvestment !== "boolean") {
      return fail(400, "isInvestment must be a boolean");
    }
    updates.isInvestment = body.isInvestment;
  }
  if ((updates.isInvestment ?? entry.isInvestment) && (entry.type !== "expense" || targetGroup)) {
    return fail(400, INVESTMENT_REQUIRES_UNGROUPED_EXPENSE);
  }

  if (targetGroup) {
    const groupingError = validateGroupedEntryState({
      type: entry.type,
      isRecurring: body.isRecurring === undefined
        ? (body.groupId !== undefined ? false : entry.isRecurring)
        : body.isRecurring === true,
      entryMonthId: targetMonth.id,
      groupMonthId: targetGroup.monthId,
    });
    if (groupingError) {
      return fail(400, groupingError);
    }
  }

  if (body.tagId !== undefined && body.groupId === undefined) {
    if (targetGroup) {
      return fail(400, GROUPED_ENTRY_TAG_ERROR);
    }
    const newTagId = body.tagId as number | null;
    if (newTagId !== null && !(Number.isInteger(newTagId) && newTagId > 0)) {
      return fail(404, "Tag not found");
    }
    if (newTagId !== null) {
      const ownedTag = await db
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.id, newTagId), eq(tags.userId, userId)));
      if (ownedTag.length === 0) {
        return fail(404, "Tag not found");
      }
    }
    updates.tagId = newTagId;
  }

  const [updated] = await db
    .update(additionalEntries)
    .set(updates)
    .where(eq(additionalEntries.id, entry.id))
    .returning();

  if (affectsCarryOver) {
    const yearNumber = await getYearNumberForYearId(month.yearId, db);
    if (yearNumber !== null) {
      await propagateYearCarryOver(userId, yearNumber, db);
    }
  }

  return succeed(updated);
}

/** Deletes an entry and returns the row as it was before deletion. */
export async function deleteAdditionalEntry(
  userId: string,
  monthId: number,
  entryId: number,
  db: FinancialTransaction,
): Promise<MutationResult<AdditionalEntryRow>> {
  const month = await getOwnedMonth(userId, monthId, db);
  const entry = await getOwnedEntry(userId, entryId, db);
  if (!month || !entry || entry.monthId !== month.id) return fail(404, "Entry not found");

  const sourceGroup = entry.groupId == null
    ? null
    : await db.query.additionalEntryGroups.findFirst({
        where: eq(additionalEntryGroups.id, entry.groupId),
      });
  if (entry.isCompleted || sourceGroup?.isCompleted) {
    return fail(409, COMPLETED_LOCK_ERROR);
  }

  await db.delete(additionalEntries).where(eq(additionalEntries.id, entry.id));
  const yearNumber = await getYearNumberForYearId(month.yearId, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }
  return succeed(entry);
}

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb } from "@/db";
import { withFinancialTransaction, type DatabaseExecutor } from "@/db/financial-transaction";
import { additionalEntryGroups, tags } from "@/db/schema";
import { round2 } from "@/lib/calculations";
import {
  describeBalancesAfterWrite,
  describeMonthTotals,
  describeMutationError,
  findByName,
  monthEntries,
} from "@/lib/mcp-tool-data";
import { TAG_COLOR_KEYS } from "@/lib/tags";
import type { YearData } from "@/lib/types";
import { json, monthSchema, toolError, yearSchema } from "./mcp-shared";
import {
  createAdditionalEntry,
  deleteAdditionalEntry,
  updateAdditionalEntry,
} from "./mutations/entries";
import { updateMonthFields } from "./mutations/months";
import { updateMonthlyRecurringExpense } from "./mutations/recurring";
import { fail, succeed, type MutationResult } from "./mutations/result";
import { createTag } from "./mutations/tags";
import { getOwnedEntry, getOwnedMonth, getOwnedMonthByNumber, getOwnedRecurringExpense } from "./ownership";
import { getYearNumberForYearId } from "./year-carry-over";
import { getYearData } from "./year-data";

// Adds a record; calling it twice adds it twice.
const ADDITIVE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
// Overwrites existing values; repeating the same call changes nothing more.
const OVERWRITE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;
const REMOVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false } as const;

const MAX_AMOUNT = 1_000_000_000;

const entryIdSchema = z.number().int().positive();
const labelSchema = z.string().trim().min(1).max(200);
const entryAmountSchema = z
  .number()
  .positive()
  .max(MAX_AMOUNT)
  .describe("Amount in euros, positive. The entry type decides whether it adds or subtracts.");
const monthAmountSchema = z.number().min(0).max(MAX_AMOUNT);
const tagNameSchema = z.string().trim().min(1).max(100);

const MONTH_FIELD_DESCRIPTIONS = {
  payslip: "Net salary received this month",
  additionalPayslip: "Extra pay (usually June and December)",
  interests: "Interests earned this month",
  homeExpense: "Fixed home expense",
  personalExpense: "Personal spending budget",
  personalRemaining: "Unspent part of the personal budget, from 0 to personalExpense; it counts as income",
  investment: "Fixed monthly investment",
} as const;

type MonthField = keyof typeof MONTH_FIELD_DESCRIPTIONS;
const MONTH_FIELDS = Object.keys(MONTH_FIELD_DESCRIPTIONS) as MonthField[];

function padMonth(month: number) {
  return String(month).padStart(2, "0");
}

/** Drops undefined values: the shared mutations treat a present key as a requested change. */
function definedFields(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function toToolResult<T>(result: MutationResult<T>) {
  if (!result.ok) return toolError(describeMutationError(result.error));
  return json(result.value);
}

async function resolveTagId(
  userId: string,
  tagName: string | null | undefined,
  db: DatabaseExecutor,
): Promise<MutationResult<number | null | undefined>> {
  if (tagName === undefined || tagName === null) return succeed(tagName);
  const rows = await db.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.userId, userId));
  const matches = findByName(rows, tagName, (row) => row.name);
  if (matches.length === 0) {
    return fail(404, `No tag named "${tagName}". Use list_tags to see the tags, or create_tag to add one.`);
  }
  if (matches.length > 1) {
    return fail(409, `Several tags are named "${tagName}". Rename one in Gridly before using it here.`);
  }
  return succeed(matches[0].id);
}

async function resolveGroupId(
  monthId: number,
  groupName: string | undefined,
  db: DatabaseExecutor,
): Promise<MutationResult<number | undefined>> {
  if (groupName === undefined) return succeed(undefined);
  const rows = await db
    .select({ id: additionalEntryGroups.id, label: additionalEntryGroups.label })
    .from(additionalEntryGroups)
    .where(eq(additionalEntryGroups.monthId, monthId));
  const matches = findByName(rows, groupName, (row) => row.label);
  if (matches.length === 0) {
    return fail(404, `No group named "${groupName}" in this month. Use get_month to see its groups.`);
  }
  if (matches.length > 1) {
    return fail(409, `Several groups in this month are named "${groupName}".`);
  }
  return succeed(matches[0].id);
}

function findEntry(yearData: YearData, monthNumber: number, kind: "additional" | "recurring", id: number) {
  const month = yearData.months.find((m) => m.month === monthNumber);
  if (!month) return null;
  return monthEntries(yearData.config.year, month).find((entry) => entry.kind === kind && entry.id === id) ?? null;
}

export function registerGridlyWriteTools(server: McpServer, userId: string) {
  server.registerTool(
    "add_entry",
    {
      title: "Add entry",
      description:
        "Add an additional income or expense to a month. Optionally tag it, put it in an existing group of that month (it then takes the group's tag), mark an ungrouped expense as an investment, or mark it as recurring. Returns the new entry and the month's balances.",
      inputSchema: {
        year: yearSchema,
        month: monthSchema,
        type: z.enum(["income", "expense"]),
        label: labelSchema,
        amount: entryAmountSchema,
        tag: tagNameSchema.optional().describe("Existing tag name, case and accent insensitive"),
        group: z.string().trim().min(1).max(200).optional().describe("Name of an existing expense group in that month"),
        isInvestment: z.boolean().optional().describe("Only for ungrouped expenses"),
        isRecurring: z.boolean().optional().describe("Marks the entry as one that repeats every month"),
      },
      annotations: ADDITIVE,
    },
    async ({ year, month, type, label, amount, tag, group, isInvestment, isRecurring }) => {
      if (tag !== undefined && group !== undefined) {
        return toolError("An entry inside a group takes the group's tag. Send either tag or group, not both.");
      }
      const result = await withFinancialTransaction(userId, async (db) => {
        const monthRow = await getOwnedMonthByNumber(userId, year, month, db);
        if (!monthRow) {
          return fail(404, `No Gridly month ${year}-${padMonth(month)}. Use list_years to see the available years.`);
        }
        const tagId = await resolveTagId(userId, tag, db);
        if (!tagId.ok) return tagId;
        const groupId = await resolveGroupId(monthRow.id, group, db);
        if (!groupId.ok) return groupId;

        const created = await createAdditionalEntry(userId, monthRow.id, definedFields({
          type,
          label,
          amount: round2(amount),
          tagId: tagId.value,
          groupId: groupId.value,
          isInvestment,
          isRecurring,
        }), db);
        if (!created.ok) return created;

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        return succeed({
          entry: findEntry(yearData, month, "additional", created.value.id),
          ...describeBalancesAfterWrite(yearData, [month]),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "update_entry",
    {
      title: "Update entry",
      description:
        "Change an additional income or expense by id (from list_entries or get_month): label, amount, tag, investment or recurring flag, completion, or move it to another month of the same year. Completed entries are locked: reopen one with only isCompleted: false before changing anything else. Returns the entry and the affected months' balances.",
      inputSchema: {
        entryId: entryIdSchema.describe("Id of an entry with kind \"additional\""),
        label: labelSchema.optional(),
        amount: entryAmountSchema.optional(),
        tag: tagNameSchema.nullable().optional().describe("Existing tag name, or null to remove the tag"),
        isInvestment: z.boolean().optional(),
        isRecurring: z.boolean().optional(),
        isCompleted: z.boolean().optional(),
        month: monthSchema.optional().describe("Move the entry to this month of the same year"),
      },
      annotations: OVERWRITE,
    },
    async ({ entryId, label, amount, tag, isInvestment, isRecurring, isCompleted, month }) => {
      const result = await withFinancialTransaction(userId, async (db) => {
        const entry = await getOwnedEntry(userId, entryId, db);
        if (!entry) {
          return fail(404, `No additional entry with id ${entryId}. Use list_entries to find ids; recurring expenses use update_recurring_expense.`);
        }
        const sourceMonth = await getOwnedMonth(userId, entry.monthId, db);
        const year = sourceMonth ? await getYearNumberForYearId(sourceMonth.yearId, db) : null;
        if (!sourceMonth || year === null) return fail(404, `No additional entry with id ${entryId}.`);

        const tagId = await resolveTagId(userId, tag, db);
        if (!tagId.ok) return tagId;

        let targetMonthId: number | undefined;
        if (month !== undefined) {
          const targetMonth = await getOwnedMonthByNumber(userId, year, month, db);
          if (!targetMonth) return fail(404, `No Gridly month ${year}-${padMonth(month)}.`);
          targetMonthId = targetMonth.id;
        }

        const body = definedFields({
          label,
          amount: amount === undefined ? undefined : round2(amount),
          tagId: tagId.value,
          isInvestment,
          isRecurring,
          isCompleted,
          monthId: targetMonthId,
        });
        if (Object.keys(body).length === 0) return fail(400, "Nothing to update: send at least one field to change.");

        const updated = await updateAdditionalEntry(userId, entry.monthId, entry.id, body, db);
        if (!updated.ok) return updated;

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        const finalMonth = month ?? sourceMonth.month;
        return succeed({
          entry: findEntry(yearData, finalMonth, "additional", entry.id),
          ...describeBalancesAfterWrite(yearData, [...new Set([sourceMonth.month, finalMonth])]),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "delete_entry",
    {
      title: "Delete entry",
      description:
        "Permanently delete an additional income or expense by id. Completed entries, and entries in a completed group, can't be deleted. Returns what was deleted and the month's new balances.",
      inputSchema: {
        entryId: entryIdSchema.describe("Id of an entry with kind \"additional\""),
      },
      annotations: REMOVE,
    },
    async ({ entryId }) => {
      const result = await withFinancialTransaction(userId, async (db) => {
        const entry = await getOwnedEntry(userId, entryId, db);
        if (!entry) {
          return fail(404, `No additional entry with id ${entryId}. Use list_entries to find ids.`);
        }
        const month = await getOwnedMonth(userId, entry.monthId, db);
        const year = month ? await getYearNumberForYearId(month.yearId, db) : null;
        if (!month || year === null) return fail(404, `No additional entry with id ${entryId}.`);

        const deleted = await deleteAdditionalEntry(userId, entry.monthId, entry.id, db);
        if (!deleted.ok) return deleted;

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        return succeed({
          deleted: {
            id: deleted.value.id,
            year,
            month: month.month,
            type: deleted.value.type,
            label: deleted.value.label,
            amount: round2(Number(deleted.value.amount)),
          },
          ...describeBalancesAfterWrite(yearData, [month.month]),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "update_month",
    {
      title: "Update month",
      description:
        "Set a month's fixed amounts: payslip, extra pay, interests, home expense, personal budget, unspent personal budget or fixed investment. A value set here overrides the estimate from the year's configuration, as an edit in the app does. Returns the month and the year's final balance.",
      inputSchema: {
        year: yearSchema,
        month: monthSchema,
        ...Object.fromEntries(
          MONTH_FIELDS.map((field) => [field, monthAmountSchema.optional().describe(MONTH_FIELD_DESCRIPTIONS[field])])
        ) as Record<MonthField, z.ZodOptional<typeof monthAmountSchema>>,
      },
      annotations: OVERWRITE,
    },
    async ({ year, month, ...fields }) => {
      const values = definedFields(
        Object.fromEntries(MONTH_FIELDS.map((field) => {
          const value = (fields as Partial<Record<MonthField, number>>)[field];
          return [field, value === undefined ? undefined : round2(value)];
        }))
      );
      if (Object.keys(values).length === 0) {
        return toolError(`Nothing to update: send at least one of ${MONTH_FIELDS.join(", ")}.`);
      }
      const result = await withFinancialTransaction(userId, async (db) => {
        const monthRow = await getOwnedMonthByNumber(userId, year, month, db);
        if (!monthRow) {
          return fail(404, `No Gridly month ${year}-${padMonth(month)}. Use list_years to see the available years.`);
        }
        const updated = await updateMonthFields(userId, monthRow.id, values, db);
        if (!updated.ok) return updated;

        const yearData = await getYearData(userId, year, db);
        const monthData = yearData?.months.find((m) => m.month === month);
        if (!yearData || !monthData) return fail(404, `No data for ${year}-${padMonth(month)}.`);
        return succeed({
          month: describeMonthTotals(year, monthData),
          yearFinalBalance: describeBalancesAfterWrite(yearData, []).yearFinalBalance,
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "update_recurring_expense",
    {
      title: "Update recurring expense",
      description:
        "Change one month's copy of a recurring expense by id (an entry with kind \"recurring\"): label, amount or tag. Label and amount change only that month. A tag change on an expense created from the year's recurring template applies to the template and every month. Returns the expense and the month's balances.",
      inputSchema: {
        entryId: entryIdSchema.describe("Id of an entry with kind \"recurring\""),
        label: labelSchema.optional(),
        amount: monthAmountSchema.optional().describe("Amount in euros, zero or positive"),
        tag: tagNameSchema.nullable().optional().describe("Existing tag name, or null to remove the tag"),
      },
      annotations: OVERWRITE,
    },
    async ({ entryId, label, amount, tag }) => {
      const result = await withFinancialTransaction(userId, async (db) => {
        const entry = await getOwnedRecurringExpense(userId, entryId, db);
        if (!entry) {
          return fail(404, `No recurring expense with id ${entryId}. Use list_entries to find ids; additional entries use update_entry.`);
        }
        const month = await getOwnedMonth(userId, entry.monthId, db);
        const year = month ? await getYearNumberForYearId(month.yearId, db) : null;
        if (!month || year === null) return fail(404, `No recurring expense with id ${entryId}.`);

        const tagId = await resolveTagId(userId, tag, db);
        if (!tagId.ok) return tagId;

        const body = definedFields({
          label,
          amount: amount === undefined ? undefined : round2(amount),
          tagId: tagId.value,
        });
        if (Object.keys(body).length === 0) return fail(400, "Nothing to update: send label, amount or tag.");

        const updated = await updateMonthlyRecurringExpense(userId, entry.monthId, entry.id, body, db);
        if (!updated.ok) return updated;

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        return succeed({
          recurringExpense: findEntry(yearData, month.month, "recurring", entry.id),
          tagAppliedToWholeSeries: tag !== undefined && entry.yearRecurringExpenseId !== null,
          ...describeBalancesAfterWrite(yearData, [month.month]),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "create_tag",
    {
      title: "Create tag",
      description: "Create a tag that can then be assigned to expenses. Tag names are unique, ignoring case and accents.",
      inputSchema: {
        name: z.string().trim().min(1).max(50),
        color: z.enum(TAG_COLOR_KEYS as [string, ...string[]]).describe("Palette color key"),
      },
      annotations: ADDITIVE,
    },
    async ({ name, color }) => {
      const existing = await defaultDb
        .select({ id: tags.id, name: tags.name })
        .from(tags)
        .where(eq(tags.userId, userId));
      const duplicate = findByName(existing, name, (row) => row.name)[0];
      if (duplicate) {
        return toolError(`A tag named "${duplicate.name}" already exists (id ${duplicate.id}).`);
      }
      return toToolResult(await createTag(userId, { name, color }));
    }
  );
}

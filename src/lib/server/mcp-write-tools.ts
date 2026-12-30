import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb } from "@/db";
import { withFinancialTransaction, type DatabaseExecutor } from "@/db/financial-transaction";
import { additionalEntryGroups, tags, yearRecurringExpenses } from "@/db/schema";
import { round2 } from "@/lib/calculations";
import {
  describeBalancesAfterWrite,
  describeHistoricalYear,
  describeMonthTotals,
  describeMutationError,
  describeRecurringTemplates,
  findByName,
  monthEntries,
  monthGroups,
  summarizeYear,
} from "@/lib/mcp-tool-data";
import { TAG_COLOR_KEYS } from "@/lib/tags";
import type { YearData } from "@/lib/types";
import {
  createHistoricalYearForUser,
  deleteHistoricalYearForUser,
  getHistoricalYearByYearForUser,
  updateHistoricalYearForUser,
} from "./historical-years";
import { json, monthSchema, toolError, yearSchema } from "./mcp-shared";
import {
  createAdditionalEntry,
  deleteAdditionalEntry,
  updateAdditionalEntry,
} from "./mutations/entries";
import { updateAdditionalEntryGroup } from "./mutations/entry-groups";
import { updateMonthFields } from "./mutations/months";
import { updateMonthlyRecurringExpense } from "./mutations/recurring";
import { fail, succeed, type MutationResult } from "./mutations/result";
import { createTag } from "./mutations/tags";
import { replaceYearRecurringExpenses, updateYearConfig, type RecurringTemplateInput } from "./mutations/years";
import {
  getOwnedEntry,
  getOwnedGroupById,
  getOwnedMonth,
  getOwnedMonthByNumber,
  getOwnedRecurringExpense,
  getOwnedYear,
} from "./ownership";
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
const signedAmountSchema = z.number().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const savingsRateSchema = z
  .number()
  .min(0)
  .max(1)
  .nullable()
  .describe("Savings rate as a fraction from 0 to 1 (0.25 means 25%), or null when unavailable");
const tagNameSchema = z.string().trim().min(1).max(100);
const applyFromMonthSchema = monthSchema.describe(
  "First month (1-12) the change is applied to; that month and every later one through December are overwritten, earlier months keep their values",
);

const YEAR_CONFIG_DESCRIPTIONS = {
  estimatedSalary: "Expected monthly net salary; becomes each month's payslip",
  estimatedExtraPayment: "Amount of each extra pay (June and December) when hasExtraPayments is true",
  monthlyHomeExpense: "Fixed monthly home expense",
  monthlyPersonalBudget: "Monthly personal spending budget",
  monthlyInvestment: "Fixed monthly investment",
} as const;

type YearConfigAmountField = keyof typeof YEAR_CONFIG_DESCRIPTIONS;
const YEAR_CONFIG_AMOUNT_FIELDS = Object.keys(YEAR_CONFIG_DESCRIPTIONS) as YearConfigAmountField[];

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
  if (!result.ok) {
    const conflictMonths = result.details?.months;
    const suffix = Array.isArray(conflictMonths) && conflictMonths.length > 0
      ? ` Affected months: ${conflictMonths.join(", ")}.`
      : "";
    return toolError(describeMutationError(result.error) + suffix);
  }
  return json(result.value);
}

function monthsFrom(applyFromMonth: number) {
  return Array.from({ length: 13 - applyFromMonth }, (_, index) => applyFromMonth + index);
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

function findGroup(yearData: YearData, monthNumber: number, id: number) {
  const month = yearData.months.find((m) => m.month === monthNumber);
  if (!month) return null;
  return monthGroups(yearData.config.year, month).find((group) => group.id === id) ?? null;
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
        "Change an additional income or expense by id (from list_entries or get_month): label, amount, tag (ungrouped expenses only; grouped entries inherit their group's tag, edited via update_expense_group), investment or recurring flag, completion, or move it to another month of the same year. Completed entries are locked: reopen one with only isCompleted: false before changing anything else. Returns the entry and the affected months' balances.",
      inputSchema: {
        entryId: entryIdSchema.describe("Id of an entry with kind \"additional\""),
        label: labelSchema.optional(),
        amount: entryAmountSchema.optional(),
        tag: tagNameSchema.nullable().optional().describe("Existing tag name, or null to remove the tag (ungrouped expenses only)"),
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
    "update_expense_group",
    {
      title: "Update expense group",
      description:
        "Change an expense group by id (from get_month groups or a grouped entry's groupId): rename it, assign or clear its tag (which automatically updates all entries in the group), mark it completed or reopen it, or move the entire group and its entries to another month of the same year. Completed groups are locked: reopen one with only isCompleted: false before changing anything else. Returns the group and the affected months' balances.",
      inputSchema: {
        groupId: entryIdSchema.describe("Id of an expense group (from get_month groups or a grouped entry's groupId)"),
        label: labelSchema.optional(),
        tag: tagNameSchema.nullable().optional().describe("Existing tag name, or null to remove the tag from the group and all its entries"),
        isCompleted: z.boolean().optional(),
        month: monthSchema.optional().describe("Move the group and all its entries to this month of the same year"),
      },
      annotations: OVERWRITE,
    },
    async ({ groupId, label, tag, isCompleted, month }) => {
      const result = await withFinancialTransaction(userId, async (db) => {
        const group = await getOwnedGroupById(userId, groupId, db);
        if (!group) {
          return fail(404, `No expense group with id ${groupId}. Use get_month to see a month's groups and their ids.`);
        }
        const sourceMonth = await getOwnedMonth(userId, group.monthId, db);
        const year = sourceMonth ? await getYearNumberForYearId(sourceMonth.yearId, db) : null;
        if (!sourceMonth || year === null) {
          return fail(404, `No expense group with id ${groupId}. Use get_month to see a month's groups and their ids.`);
        }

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
          tagId: tagId.value,
          isCompleted,
          monthId: targetMonthId,
        });
        if (Object.keys(body).length === 0) {
          return fail(400, "Nothing to update: send label, tag, isCompleted or month.");
        }

        const updated = await updateAdditionalEntryGroup(userId, group.monthId, group.id, body, db);
        if (!updated.ok) return updated;

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        const finalMonth = month ?? sourceMonth.month;
        return succeed({
          group: findGroup(yearData, finalMonth, group.id),
          tagAppliedToAllEntries: tag !== undefined,
          ...describeBalancesAfterWrite(yearData, [...new Set([sourceMonth.month, finalMonth])]),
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
  server.registerTool(
    "update_year_config",
    {
      title: "Update year configuration",
      description:
        "Change a year's configuration (salary, extra pay, home expense, personal budget, investment, interest rate) and apply it to every month from applyFromMonth through December, as the annual settings dialog in the app does. Use it instead of update_month for changes that affect several months. It overwrites payslip, extra pay, home expense, personal budget and investment in those months, clears their manual overrides and lets interests follow the annual rate again; additional entries, recurring expenses and the unspent personal budget are kept. Earlier months don't change. Returns the new configuration and the balances of the affected months.",
      inputSchema: {
        year: yearSchema,
        applyFromMonth: applyFromMonthSchema,
        ...Object.fromEntries(
          YEAR_CONFIG_AMOUNT_FIELDS.map((field) => [field, monthAmountSchema.optional().describe(YEAR_CONFIG_DESCRIPTIONS[field])])
        ) as Record<YearConfigAmountField, z.ZodOptional<typeof monthAmountSchema>>,
        hasExtraPayments: z.boolean().optional().describe("Whether June and December include an extra pay"),
        interestRate: z.number().min(0).max(1).optional().describe("Annual interest rate as a fraction: 0.02 means 2%"),
        startingBalance: z
          .number()
          .min(-MAX_AMOUNT)
          .max(MAX_AMOUNT)
          .optional()
          .describe("Only for the earliest Gridly year; later years take it from the previous year's final balance"),
      },
      annotations: OVERWRITE,
    },
    async ({ year, applyFromMonth, hasExtraPayments, interestRate, startingBalance, ...amounts }) => {
      const values = definedFields({
        ...Object.fromEntries(YEAR_CONFIG_AMOUNT_FIELDS.map((field) => {
          const value = (amounts as Partial<Record<YearConfigAmountField, number>>)[field];
          return [field, value === undefined ? undefined : round2(value)];
        })),
        hasExtraPayments,
        interestRate,
        startingBalance: startingBalance === undefined ? undefined : round2(startingBalance),
      });
      if (Object.keys(values).length === 0) {
        return toolError(
          `Nothing to update: send at least one of ${[...YEAR_CONFIG_AMOUNT_FIELDS, "hasExtraPayments", "interestRate", "startingBalance"].join(", ")}.`,
        );
      }
      const result = await withFinancialTransaction(userId, async (db) => {
        const updated = await updateYearConfig(userId, year, { ...values, applyFromMonth }, db);
        if (!updated.ok) {
          return updated.status === 404
            ? fail(404, `No Gridly year ${year}. Use list_years to see the available years.`)
            : updated;
        }

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        return succeed({
          year,
          applyFromMonth,
          config: summarizeYear(yearData).config,
          ...describeBalancesAfterWrite(yearData, monthsFrom(applyFromMonth)),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "update_recurring_templates",
    {
      title: "Update recurring templates",
      description:
        "Add, change or remove the year's recurring expense templates (the fixed expenses copied into every month, listed as recurringTemplates by get_year_summary), then recreate the monthly copies from applyFromMonth through December. Templates you don't mention are kept. Monthly copies in that range are replaced, so per-month edits to recurring expenses there are lost; earlier months don't change. Returns the resulting templates and the balances of the affected months.",
      inputSchema: {
        year: yearSchema,
        applyFromMonth: applyFromMonthSchema,
        add: z
          .array(z.object({ label: labelSchema, amount: monthAmountSchema.describe("Monthly amount in euros, zero or positive") }))
          .max(50)
          .optional()
          .describe("New templates, added after the existing ones"),
        update: z
          .array(z.object({
            id: entryIdSchema.describe("Template id from get_year_summary recurringTemplates"),
            label: labelSchema.optional(),
            amount: monthAmountSchema.optional(),
          }))
          .max(50)
          .optional(),
        remove: z.array(entryIdSchema).max(50).optional().describe("Ids of templates to delete"),
      },
      annotations: REMOVE,
    },
    async ({ year, applyFromMonth, add = [], update = [], remove = [] }) => {
      if (add.length + update.length + remove.length === 0) {
        return toolError("Nothing to update: send add, update or remove.");
      }
      const result = await withFinancialTransaction(userId, async (db) => {
        const yearRow = await getOwnedYear(userId, year, db);
        if (!yearRow) return fail(404, `No Gridly year ${year}. Use list_years to see the available years.`);

        const current = await db
          .select({ id: yearRecurringExpenses.id, label: yearRecurringExpenses.label, amount: yearRecurringExpenses.amount })
          .from(yearRecurringExpenses)
          .where(eq(yearRecurringExpenses.yearId, yearRow.id))
          .orderBy(asc(yearRecurringExpenses.sortOrder), asc(yearRecurringExpenses.id));
        const currentIds = new Set(current.map((template) => template.id));
        const unknownIds = [...update.map((change) => change.id), ...remove].filter((id) => !currentIds.has(id));
        if (unknownIds.length > 0) {
          return fail(404, `No recurring template with id ${unknownIds.join(", ")} in ${year}. Use get_year_summary to see recurringTemplates.`);
        }
        const removed = new Set(remove);
        const changes = new Map(update.map((change) => [change.id, change]));
        if (update.some((change) => removed.has(change.id))) {
          return fail(400, "A template can't be updated and removed in the same call.");
        }

        const templates: RecurringTemplateInput[] = [
          ...current
            .filter((template) => !removed.has(template.id))
            .map((template) => {
              const change = changes.get(template.id);
              return {
                id: template.id,
                label: change?.label ?? template.label,
                amount: change?.amount === undefined ? Number(template.amount) : round2(change.amount),
              };
            }),
          ...add.map((template) => ({ id: null, label: template.label, amount: round2(template.amount) })),
        ];

        const replaced = await replaceYearRecurringExpenses(userId, year, templates, applyFromMonth, db);
        if (!replaced.ok) return replaced;

        const yearData = await getYearData(userId, year, db);
        if (!yearData) return fail(404, `No Gridly year ${year}.`);
        return succeed({
          year,
          applyFromMonth,
          recurringTemplates: describeRecurringTemplates(yearData),
          ...describeBalancesAfterWrite(yearData, monthsFrom(applyFromMonth)),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "create_historical_year",
    {
      title: "Create historical year",
      description:
        "Create a summary-only historical year import for the Evolution dashboard (for years tracked outside Gridly before your earliest full Gridly year). Does not create months, recurring expenses, or carry-over links. Returns the created historical year.",
      inputSchema: {
        year: yearSchema,
        startingBalance: signedAmountSchema.describe("Starting balance at the beginning of the year in euros"),
        finalBalance: signedAmountSchema.describe(
          "Final balance at the end of the year in euros (savedAmount is derived as finalBalance - startingBalance)",
        ),
        investedAmount: monthAmountSchema.describe("Total amount invested during the year in euros, zero or positive"),
        interestsEarned: monthAmountSchema
          .optional()
          .describe("Interests earned on savings during the year in euros, zero or positive (defaults to 0)"),
        savingsRate: savingsRateSchema.optional(),
      },
      annotations: ADDITIVE,
    },
    async ({ year, startingBalance, finalBalance, investedAmount, interestsEarned, savingsRate }) => {
      const result = await withFinancialTransaction(userId, async (db) => {
        const created = await createHistoricalYearForUser(
          userId,
          {
            year,
            startingBalance: round2(startingBalance),
            finalBalance: round2(finalBalance),
            investedAmount: round2(investedAmount),
            interestsEarned: interestsEarned === undefined ? 0 : round2(interestsEarned),
            savingsRate: savingsRate ?? null,
          },
          db,
        );
        if (!created.ok) return fail(created.status, created.error);
        return succeed({
          historicalYear: describeHistoricalYear(created.historicalYear),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "update_historical_year",
    {
      title: "Update historical year",
      description:
        "Update an existing summary-only historical year (listed as historicalYears by list_years or source \"historical\" in get_evolution). Send only the fields you want to change. Editing a historical year only changes Evolution history and does not trigger carry-over to full Gridly years. Returns the updated historical year.",
      inputSchema: {
        year: yearSchema.describe("Existing historical calendar year to update"),
        newYear: yearSchema
          .optional()
          .describe("Move this historical import to another eligible calendar year before your earliest full Gridly year"),
        startingBalance: signedAmountSchema.optional().describe("Starting balance at the beginning of the year in euros"),
        finalBalance: signedAmountSchema.optional().describe("Final balance at the end of the year in euros"),
        investedAmount: monthAmountSchema.optional().describe("Total amount invested during the year in euros, zero or positive"),
        interestsEarned: monthAmountSchema.optional().describe("Interests earned on savings during the year in euros, zero or positive"),
        savingsRate: savingsRateSchema.optional(),
      },
      annotations: OVERWRITE,
    },
    async ({ year, newYear, startingBalance, finalBalance, investedAmount, interestsEarned, savingsRate }) => {
      if (
        newYear === undefined &&
        startingBalance === undefined &&
        finalBalance === undefined &&
        investedAmount === undefined &&
        interestsEarned === undefined &&
        savingsRate === undefined
      ) {
        return toolError(
          "Nothing to update: send at least one of newYear, startingBalance, finalBalance, investedAmount, interestsEarned, savingsRate.",
        );
      }
      const result = await withFinancialTransaction(userId, async (db) => {
        const existing = await getHistoricalYearByYearForUser(userId, year, db);
        if (!existing) {
          return fail(404, `No historical year ${year}. Use list_years to see the available historical years.`);
        }
        const updated = await updateHistoricalYearForUser(
          userId,
          existing.id,
          {
            year: newYear ?? existing.year,
            startingBalance: startingBalance === undefined ? existing.startingBalance : round2(startingBalance),
            finalBalance: finalBalance === undefined ? existing.finalBalance : round2(finalBalance),
            investedAmount: investedAmount === undefined ? existing.investedAmount : round2(investedAmount),
            interestsEarned: interestsEarned === undefined ? existing.interestsEarned : round2(interestsEarned),
            savingsRate: savingsRate === undefined ? existing.savingsRate : savingsRate,
          },
          db,
        );
        if (!updated.ok) return fail(updated.status, updated.error);
        return succeed({
          historicalYear: describeHistoricalYear(updated.historicalYear),
        });
      });
      return toToolResult(result);
    }
  );

  server.registerTool(
    "delete_historical_year",
    {
      title: "Delete historical year",
      description:
        "Permanently delete a summary-only historical year from the Evolution dashboard by calendar year. Does not affect full Gridly years or carry-over. Returns the deleted historical year.",
      inputSchema: {
        year: yearSchema.describe("Historical calendar year to delete"),
      },
      annotations: REMOVE,
    },
    async ({ year }) => {
      const result = await withFinancialTransaction(userId, async (db) => {
        const existing = await getHistoricalYearByYearForUser(userId, year, db);
        if (!existing) {
          return fail(404, `No historical year ${year}. Use list_years to see the available historical years.`);
        }
        const deleted = await deleteHistoricalYearForUser(userId, existing.id, db);
        if (!deleted.ok) return fail(deleted.status, deleted.error);
        return succeed({
          deleted: describeHistoricalYear(existing),
        });
      });
      return toToolResult(result);
    }
  );
}

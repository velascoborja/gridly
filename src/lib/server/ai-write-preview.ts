import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tags } from "@/db/schema";
import { COMPLETED_LOCK_ERROR, isCompletionOnlyRequest } from "@/lib/additional-entry-completion";
import {
  GROUPED_ENTRY_MONTH_ERROR,
  GROUPED_ENTRY_TAG_ERROR,
  validateGroupedEntryState,
} from "@/lib/additional-entry-grouping";
import type {
  WriteActionFieldChange,
  WriteActionPreview,
  WriteActionTemplateChanges,
  WriteMcpToolName,
} from "@/lib/ai-chat";
import { applyYearConfigToMonth, computeMonthChain, round2 } from "@/lib/calculations";
import {
  deriveHistoricalSavedAmount,
  parseHistoricalYearPayload,
  validateHistoricalYearEligibility,
} from "@/lib/historical-years";
import { describeMutationError, findByName } from "@/lib/mcp-tool-data";
import {
  isPersonalRemainingValid,
  PERSONAL_REMAINING_OUT_OF_RANGE,
  personalRemainingConflicts,
} from "@/lib/personal-remaining";
import { TAG_COLOR_KEYS } from "@/lib/tags";
import type { AdditionalEntry, HistoricalYear, MonthData, Tag, YearConfig, YearData } from "@/lib/types";
import { getHistoricalYearByYearForUser, getHistoricalYearsForUser } from "./historical-years";
import { monthSchema, yearSchema } from "./mcp-shared";
import { INVESTMENT_REQUIRES_UNGROUPED_EXPENSE } from "./mutations/entries";
import { STARTING_BALANCE_EARLIEST_YEAR_ERROR } from "./mutations/years";
import {
  getOwnedEntry,
  getOwnedGroupById,
  getOwnedMonth,
  getOwnedMonthByNumber,
  getOwnedRecurringExpense,
} from "./ownership";
import { getYearNumberForYearId } from "./year-carry-over";
import { getYearData, getYearsForUser } from "./year-data";

const MAX_AMOUNT = 1_000_000_000;

const entryIdSchema = z.number().int().positive();
const labelSchema = z.string().trim().min(1).max(200);
const entryAmountSchema = z.number().positive().max(MAX_AMOUNT);
const monthAmountSchema = z.number().min(0).max(MAX_AMOUNT);
const signedAmountSchema = z.number().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const savingsRateSchema = z.number().min(0).max(1).nullable();
const tagNameSchema = z.string().trim().min(1).max(100);
const applyFromMonthSchema = monthSchema;

const MONTH_FIELDS = [
  "payslip",
  "additionalPayslip",
  "interests",
  "homeExpense",
  "personalExpense",
  "personalRemaining",
  "investment",
] as const;

type MonthField = (typeof MONTH_FIELDS)[number];

const YEAR_CONFIG_AMOUNT_FIELDS = [
  "estimatedSalary",
  "estimatedExtraPayment",
  "monthlyHomeExpense",
  "monthlyPersonalBudget",
  "monthlyInvestment",
] as const;

type YearConfigAmountField = (typeof YEAR_CONFIG_AMOUNT_FIELDS)[number];

const addEntryInputSchema = z.object({
  year: yearSchema,
  month: monthSchema,
  type: z.enum(["income", "expense"]),
  label: labelSchema,
  amount: entryAmountSchema,
  tag: tagNameSchema.optional(),
  group: z.string().trim().min(1).max(200).optional(),
  isInvestment: z.boolean().optional(),
  isRecurring: z.boolean().optional(),
});

const updateEntryInputSchema = z.object({
  entryId: entryIdSchema,
  label: labelSchema.optional(),
  amount: entryAmountSchema.optional(),
  tag: tagNameSchema.nullable().optional(),
  isInvestment: z.boolean().optional(),
  isRecurring: z.boolean().optional(),
  isCompleted: z.boolean().optional(),
  month: monthSchema.optional(),
});

const deleteEntryInputSchema = z.object({
  entryId: entryIdSchema,
});

const updateExpenseGroupInputSchema = z.object({
  groupId: entryIdSchema,
  label: labelSchema.optional(),
  tag: tagNameSchema.nullable().optional(),
  isCompleted: z.boolean().optional(),
  month: monthSchema.optional(),
});

const updateMonthInputSchema = z.object({
  year: yearSchema,
  month: monthSchema,
  payslip: monthAmountSchema.optional(),
  additionalPayslip: monthAmountSchema.optional(),
  interests: monthAmountSchema.optional(),
  homeExpense: monthAmountSchema.optional(),
  personalExpense: monthAmountSchema.optional(),
  personalRemaining: monthAmountSchema.optional(),
  investment: monthAmountSchema.optional(),
});

const updateRecurringExpenseInputSchema = z.object({
  entryId: entryIdSchema,
  label: labelSchema.optional(),
  amount: monthAmountSchema.optional(),
  tag: tagNameSchema.nullable().optional(),
});

const updateYearConfigInputSchema = z.object({
  year: yearSchema,
  applyFromMonth: applyFromMonthSchema,
  estimatedSalary: monthAmountSchema.optional(),
  estimatedExtraPayment: monthAmountSchema.optional(),
  monthlyHomeExpense: monthAmountSchema.optional(),
  monthlyPersonalBudget: monthAmountSchema.optional(),
  monthlyInvestment: monthAmountSchema.optional(),
  hasExtraPayments: z.boolean().optional(),
  interestRate: z.number().min(0).max(1).optional(),
  startingBalance: z.number().min(-MAX_AMOUNT).max(MAX_AMOUNT).optional(),
});

const updateRecurringTemplatesInputSchema = z.object({
  year: yearSchema,
  applyFromMonth: applyFromMonthSchema,
  add: z
    .array(z.object({ label: labelSchema, amount: monthAmountSchema }))
    .max(50)
    .optional(),
  update: z
    .array(
      z.object({
        id: entryIdSchema,
        label: labelSchema.optional(),
        amount: monthAmountSchema.optional(),
      }),
    )
    .max(50)
    .optional(),
  remove: z.array(entryIdSchema).max(50).optional(),
});

const createTagInputSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.string().trim().min(1),
});

const createHistoricalYearInputSchema = z.object({
  year: yearSchema,
  startingBalance: signedAmountSchema,
  finalBalance: signedAmountSchema,
  investedAmount: monthAmountSchema,
  interestsEarned: monthAmountSchema.optional(),
  savingsRate: savingsRateSchema.optional(),
});

const updateHistoricalYearInputSchema = z.object({
  year: yearSchema,
  newYear: yearSchema.optional(),
  startingBalance: signedAmountSchema.optional(),
  finalBalance: signedAmountSchema.optional(),
  investedAmount: monthAmountSchema.optional(),
  interestsEarned: monthAmountSchema.optional(),
  savingsRate: savingsRateSchema.optional(),
});

const deleteHistoricalYearInputSchema = z.object({
  year: yearSchema,
});

function padMonth(month: number): string {
  return String(month).padStart(2, "0");
}

function invalidPreview(
  toolName: WriteMcpToolName,
  validationError: string,
  summary: WriteActionPreview["summary"] = {},
): WriteActionPreview {
  return {
    toolName,
    valid: false,
    validationError,
    summary,
  };
}

function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid tool parameters.";
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

function definedFields(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function toSummaryTag(tag: Tag | null | undefined): { name: string; color: string } | null {
  return tag ? { name: tag.name, color: tag.color } : null;
}

function getYearFinalBalance(months: MonthData[], fallbackStartingBalance: number): number {
  const last = months.at(-1);
  return round2(last ? last.endingBalance : fallbackStartingBalance);
}

function buildSingleMonthImpact(
  year: number,
  monthNumber: number,
  beforeMonths: MonthData[],
  afterMonths: MonthData[],
  beforeStartingBalance: number,
  afterStartingBalance = beforeStartingBalance,
): NonNullable<WriteActionPreview["impact"]> {
  const beforeMonth = beforeMonths.find((m) => m.month === monthNumber);
  const afterMonth = afterMonths.find((m) => m.month === monthNumber);

  return {
    scope: "month",
    year,
    month: monthNumber,
    savingsBefore: round2(beforeMonth?.savings ?? 0),
    savingsAfter: round2(afterMonth?.savings ?? 0),
    endingBalanceBefore: round2(beforeMonth?.endingBalance ?? beforeStartingBalance),
    endingBalanceAfter: round2(afterMonth?.endingBalance ?? afterStartingBalance),
    yearFinalBalanceBefore: getYearFinalBalance(beforeMonths, beforeStartingBalance),
    yearFinalBalanceAfter: getYearFinalBalance(afterMonths, afterStartingBalance),
  };
}

function cloneMonthData(month: MonthData): MonthData {
  return {
    ...month,
    recurringExpenses: month.recurringExpenses.map((r) => ({ ...r })),
    additionalExpenses: month.additionalExpenses.map((e) => ({ ...e })),
    additionalExpenseGroups: month.additionalExpenseGroups.map((g) => ({
      ...g,
      entries: g.entries.map((e) => ({ ...e })),
    })),
    additionalIncomes: month.additionalIncomes.map((e) => ({ ...e })),
  };
}

function findAdditionalEntryInMonth(
  month: MonthData,
  entryId: number,
): { entry: AdditionalEntry; groupId: number | null; groupLabel: string | null; groupTag: Tag | null } | null {
  const income = month.additionalIncomes.find((e) => e.id === entryId);
  if (income) return { entry: income, groupId: null, groupLabel: null, groupTag: null };

  const expense = month.additionalExpenses.find((e) => e.id === entryId);
  if (expense) return { entry: expense, groupId: null, groupLabel: null, groupTag: null };

  for (const group of month.additionalExpenseGroups) {
    const grouped = group.entries.find((e) => e.id === entryId);
    if (grouped) {
      return {
        entry: grouped,
        groupId: group.id,
        groupLabel: group.label,
        groupTag: group.tag,
      };
    }
  }

  return null;
}

type TagLookupResult =
  | { ok: true; value: Tag | null | undefined }
  | { ok: false; error: string };

async function resolveUserTag(
  userId: string,
  tagName: string | null | undefined,
): Promise<TagLookupResult> {
  if (tagName === undefined || tagName === null) {
    return { ok: true, value: tagName };
  }
  const rows = await db
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(tags)
    .where(eq(tags.userId, userId));
  const matches = findByName(rows, tagName, (row) => row.name);
  if (matches.length === 0) {
    return {
      ok: false,
      error: `No tag named "${tagName}". Use list_tags to see the tags, or create_tag to add one.`,
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      error: `Several tags are named "${tagName}". Rename one in Gridly before using it here.`,
    };
  }
  return { ok: true, value: matches[0] };
}

// ---------------------------------------------------------------------------
// Pure in-memory simulation helpers (exported for unit testing)
// ---------------------------------------------------------------------------

export interface SimulateAddEntryParams {
  month: number;
  type: "income" | "expense";
  label: string;
  amount: number;
  resolvedTag?: Tag | null;
  groupName?: string;
  isInvestment?: boolean;
  isRecurring?: boolean;
}

export function simulateAddEntry(
  yearData: YearData,
  params: SimulateAddEntryParams,
): WriteActionPreview {
  const { year } = yearData.config;
  const { month, type, label, resolvedTag, groupName } = params;
  const amount = round2(params.amount);
  const isInvestment = params.isInvestment === true;
  const isRecurring = params.isRecurring === true;

  if (resolvedTag && groupName !== undefined) {
    return invalidPreview(
      "add_entry",
      "An entry inside a group takes the group's tag. Send either tag or group, not both.",
    );
  }

  const beforeMonth = yearData.months.find((m) => m.month === month);
  if (!beforeMonth) {
    return invalidPreview(
      "add_entry",
      `No Gridly month ${year}-${padMonth(month)}. Use list_years to see the available years.`,
    );
  }

  let resolvedGroup: MonthData["additionalExpenseGroups"][number] | undefined;
  if (groupName !== undefined) {
    const matches = findByName(beforeMonth.additionalExpenseGroups, groupName, (g) => g.label);
    if (matches.length === 0) {
      return invalidPreview(
        "add_entry",
        `No group named "${groupName}" in this month. Use get_month to see its groups.`,
      );
    }
    if (matches.length > 1) {
      return invalidPreview("add_entry", `Several groups in this month are named "${groupName}".`);
    }
    resolvedGroup = matches[0];
  }

  if (isInvestment && (type !== "expense" || resolvedGroup !== undefined)) {
    return invalidPreview("add_entry", describeMutationError(INVESTMENT_REQUIRES_UNGROUPED_EXPENSE));
  }

  if (resolvedGroup) {
    if (resolvedGroup.isCompleted) {
      return invalidPreview("add_entry", describeMutationError(COMPLETED_LOCK_ERROR));
    }
    const groupingError = validateGroupedEntryState({
      type,
      isRecurring,
      entryMonthId: beforeMonth.id,
      groupMonthId: resolvedGroup.monthId,
    });
    if (groupingError) {
      return invalidPreview("add_entry", describeMutationError(groupingError));
    }
  }

  const effectiveTag: Tag | null = resolvedGroup ? resolvedGroup.tag : (resolvedTag ?? null);
  const effectiveRecurring = resolvedGroup === undefined && isRecurring;

  const syntheticEntry: AdditionalEntry = {
    id: -1,
    monthId: beforeMonth.id,
    type,
    label,
    amount,
    isRecurring: effectiveRecurring,
    isInvestment,
    isCompleted: false,
    tagId: effectiveTag?.id ?? null,
    tag: effectiveTag,
  };

  const simulatedMonths = yearData.months.map((m) => {
    const cloned = cloneMonthData(m);
    if (cloned.month !== month) return cloned;
    if (type === "income") {
      cloned.additionalIncomes.push(syntheticEntry);
    } else if (resolvedGroup) {
      const targetGroup = cloned.additionalExpenseGroups.find((g) => g.id === resolvedGroup.id);
      targetGroup?.entries.push(syntheticEntry);
    } else {
      cloned.additionalExpenses.push(syntheticEntry);
    }
    return cloned;
  });

  const afterMonths = computeMonthChain(
    simulatedMonths,
    yearData.config.startingBalance,
    yearData.config.interestRate,
  );

  return {
    toolName: "add_entry",
    valid: true,
    summary: {
      year,
      month,
      label,
      entryType: type,
      amount,
      tag: toSummaryTag(effectiveTag),
      group: resolvedGroup ? resolvedGroup.label : null,
      isInvestment,
      isRecurring: effectiveRecurring,
    },
    impact: buildSingleMonthImpact(
      year,
      month,
      yearData.months,
      afterMonths,
      yearData.config.startingBalance,
    ),
  };
}

export interface SimulateUpdateEntryParams {
  entryId: number;
  sourceMonthNumber: number;
  label?: string;
  amount?: number;
  /** `undefined` = unchanged, `null` = remove tag, `Tag` = set tag */
  resolvedTag?: Tag | null;
  isInvestment?: boolean;
  isRecurring?: boolean;
  isCompleted?: boolean;
  targetMonthNumber?: number;
}

export function simulateUpdateEntry(
  yearData: YearData,
  params: SimulateUpdateEntryParams,
): WriteActionPreview {
  const { year } = yearData.config;
  const {
    entryId,
    sourceMonthNumber,
    label,
    amount,
    resolvedTag,
    isInvestment,
    isRecurring,
    isCompleted,
    targetMonthNumber,
  } = params;

  const sourceMonth = yearData.months.find((m) => m.month === sourceMonthNumber);
  if (!sourceMonth) {
    return invalidPreview("update_entry", `No additional entry with id ${entryId}.`);
  }

  const located = findAdditionalEntryInMonth(sourceMonth, entryId);
  if (!located) {
    return invalidPreview("update_entry", `No additional entry with id ${entryId}.`);
  }

  const { entry, groupId, groupLabel, groupTag } = located;
  const sourceGroup =
    groupId === null
      ? null
      : (sourceMonth.additionalExpenseGroups.find((g) => g.id === groupId) ?? null);

  const finalMonthNumber = targetMonthNumber ?? sourceMonthNumber;
  const targetMonth = yearData.months.find((m) => m.month === finalMonthNumber);
  if (!targetMonth) {
    return invalidPreview(
      "update_entry",
      `No Gridly month ${year}-${padMonth(finalMonthNumber)}.`,
    );
  }

  const roundedAmount = amount === undefined ? undefined : round2(amount);
  const body = definedFields({
    label,
    amount: roundedAmount,
    tagId: resolvedTag === undefined ? undefined : (resolvedTag?.id ?? null),
    isInvestment,
    isRecurring,
    isCompleted,
    monthId: targetMonthNumber === undefined ? undefined : targetMonth.id,
  });

  if (Object.keys(body).length === 0) {
    return invalidPreview(
      "update_entry",
      "Nothing to update: send at least one field to change.",
    );
  }

  if (sourceGroup?.isCompleted || !isCompletionOnlyRequest(body, entry.isCompleted)) {
    return invalidPreview("update_entry", describeMutationError(COMPLETED_LOCK_ERROR));
  }

  const movedMonth = finalMonthNumber !== sourceMonthNumber;
  if (sourceGroup && movedMonth) {
    return invalidPreview("update_entry", describeMutationError(GROUPED_ENTRY_MONTH_ERROR));
  }

  const nextIsInvestment = isInvestment ?? entry.isInvestment;
  if (nextIsInvestment && (entry.type !== "expense" || sourceGroup !== null)) {
    return invalidPreview(
      "update_entry",
      describeMutationError(INVESTMENT_REQUIRES_UNGROUPED_EXPENSE),
    );
  }

  const nextIsRecurring = isRecurring ?? entry.isRecurring;
  if (sourceGroup) {
    const groupingError = validateGroupedEntryState({
      type: entry.type,
      isRecurring: nextIsRecurring,
      entryMonthId: targetMonth.id,
      groupMonthId: sourceGroup.monthId,
    });
    if (groupingError) {
      return invalidPreview("update_entry", describeMutationError(groupingError));
    }
  }

  if (sourceGroup && resolvedTag !== undefined) {
    return invalidPreview("update_entry", describeMutationError(GROUPED_ENTRY_TAG_ERROR));
  }

  const prevAmount = round2(entry.amount);
  const nextAmount = roundedAmount ?? prevAmount;
  const nextLabel = label ?? entry.label;
  const nextIsCompleted = isCompleted ?? entry.isCompleted;
  const currentTag = sourceGroup ? (groupTag ?? null) : (entry.tag ?? null);
  const nextTag = resolvedTag === undefined ? currentTag : resolvedTag;

  const allProvidedChanges: WriteActionFieldChange[] = [];
  if (label !== undefined) {
    allProvidedChanges.push({ field: "label", before: entry.label, after: nextLabel });
  }
  if (roundedAmount !== undefined) {
    allProvidedChanges.push({ field: "amount", before: prevAmount, after: nextAmount });
  }
  if (resolvedTag !== undefined) {
    allProvidedChanges.push({
      field: "tag",
      before: currentTag?.name ?? null,
      after: nextTag?.name ?? null,
    });
  }
  if (isInvestment !== undefined) {
    allProvidedChanges.push({
      field: "isInvestment",
      before: entry.isInvestment,
      after: nextIsInvestment,
    });
  }
  if (isRecurring !== undefined) {
    allProvidedChanges.push({
      field: "isRecurring",
      before: entry.isRecurring,
      after: nextIsRecurring,
    });
  }
  if (isCompleted !== undefined) {
    allProvidedChanges.push({
      field: "isCompleted",
      before: entry.isCompleted,
      after: nextIsCompleted,
    });
  }
  if (targetMonthNumber !== undefined) {
    allProvidedChanges.push({
      field: "month",
      before: sourceMonthNumber,
      after: finalMonthNumber,
    });
  }

  const changedOnly = allProvidedChanges.filter((c) => c.before !== c.after);
  const fieldsChanged = changedOnly.length > 0 ? changedOnly : allProvidedChanges;

  const updatedEntry: AdditionalEntry = {
    ...entry,
    monthId: targetMonth.id,
    label: nextLabel,
    amount: nextAmount,
    isInvestment: nextIsInvestment,
    isRecurring: nextIsRecurring,
    isCompleted: nextIsCompleted,
    tagId: nextTag?.id ?? null,
    tag: nextTag,
  };

  const simulatedMonths = yearData.months.map((m) => {
    const cloned = cloneMonthData(m);
    if (cloned.month === sourceMonthNumber) {
      if (entry.type === "income") {
        cloned.additionalIncomes = cloned.additionalIncomes.filter((e) => e.id !== entryId);
      } else if (sourceGroup) {
        const g = cloned.additionalExpenseGroups.find((grp) => grp.id === sourceGroup.id);
        if (g) g.entries = g.entries.filter((e) => e.id !== entryId);
      } else {
        cloned.additionalExpenses = cloned.additionalExpenses.filter((e) => e.id !== entryId);
      }
    }
    if (cloned.month === finalMonthNumber) {
      if (entry.type === "income") {
        cloned.additionalIncomes.push(updatedEntry);
      } else if (sourceGroup) {
        const g = cloned.additionalExpenseGroups.find((grp) => grp.id === sourceGroup.id);
        g?.entries.push(updatedEntry);
      } else {
        cloned.additionalExpenses.push(updatedEntry);
      }
    }
    return cloned;
  });

  const afterMonths = computeMonthChain(
    simulatedMonths,
    yearData.config.startingBalance,
    yearData.config.interestRate,
  );

  const impact: NonNullable<WriteActionPreview["impact"]> = movedMonth
    ? {
        scope: "months",
        year,
        affectedMonthCount: 2,
        yearFinalBalanceBefore: getYearFinalBalance(
          yearData.months,
          yearData.config.startingBalance,
        ),
        yearFinalBalanceAfter: getYearFinalBalance(afterMonths, yearData.config.startingBalance),
      }
    : buildSingleMonthImpact(
        year,
        sourceMonthNumber,
        yearData.months,
        afterMonths,
        yearData.config.startingBalance,
      );

  return {
    toolName: "update_entry",
    valid: true,
    summary: {
      year,
      month: finalMonthNumber,
      ...(movedMonth ? { fromMonth: sourceMonthNumber, toMonth: finalMonthNumber } : {}),
      label: nextLabel,
      entryType: entry.type,
      previousAmount: prevAmount,
      amount: nextAmount,
      tag: toSummaryTag(nextTag),
      group: groupLabel,
      isInvestment: nextIsInvestment,
      isRecurring: nextIsRecurring,
      fieldsChanged,
    },
    impact,
  };
}

export interface SimulateUpdateExpenseGroupParams {
  groupId: number;
  sourceMonthNumber: number;
  label?: string;
  resolvedTag?: Tag | null;
  isCompleted?: boolean;
  targetMonthNumber?: number;
}

export function simulateUpdateExpenseGroup(
  yearData: YearData,
  params: SimulateUpdateExpenseGroupParams,
): WriteActionPreview {
  const { year } = yearData.config;
  const { groupId, sourceMonthNumber, label, resolvedTag, isCompleted, targetMonthNumber } = params;

  const sourceMonth = yearData.months.find((m) => m.month === sourceMonthNumber);
  const group = sourceMonth?.additionalExpenseGroups.find((g) => g.id === groupId);
  if (!sourceMonth || !group) {
    return invalidPreview(
      "update_expense_group",
      `No expense group with id ${groupId}. Use get_month to see a month's groups and their ids.`,
    );
  }

  const finalMonthNumber = targetMonthNumber ?? sourceMonthNumber;
  const targetMonth = yearData.months.find((m) => m.month === finalMonthNumber);
  if (!targetMonth) {
    return invalidPreview(
      "update_expense_group",
      `No Gridly month ${year}-${padMonth(finalMonthNumber)}.`,
    );
  }

  const body = definedFields({
    label,
    tagId: resolvedTag === undefined ? undefined : (resolvedTag?.id ?? null),
    isCompleted,
    monthId: targetMonthNumber === undefined ? undefined : targetMonth.id,
  });
  if (Object.keys(body).length === 0) {
    return invalidPreview(
      "update_expense_group",
      "Nothing to update: send label, tag, isCompleted or month.",
    );
  }

  if (!isCompletionOnlyRequest(body, group.isCompleted)) {
    return invalidPreview("update_expense_group", describeMutationError(COMPLETED_LOCK_ERROR));
  }

  const nextLabel = label ?? group.label;
  const nextIsCompleted = isCompleted ?? group.isCompleted;
  const currentTag = group.tag ?? null;
  const nextTag = resolvedTag === undefined ? currentTag : resolvedTag;
  const movedMonth = finalMonthNumber !== sourceMonthNumber;
  const groupTotal = round2(group.entries.reduce((sum, e) => sum + e.amount, 0));

  const allProvidedChanges: WriteActionFieldChange[] = [];
  if (label !== undefined) {
    allProvidedChanges.push({ field: "label", before: group.label, after: nextLabel });
  }
  if (resolvedTag !== undefined) {
    allProvidedChanges.push({
      field: "tag",
      before: currentTag?.name ?? null,
      after: nextTag?.name ?? null,
    });
  }
  if (isCompleted !== undefined) {
    allProvidedChanges.push({
      field: "isCompleted",
      before: group.isCompleted,
      after: nextIsCompleted,
    });
  }
  if (targetMonthNumber !== undefined) {
    allProvidedChanges.push({
      field: "month",
      before: sourceMonthNumber,
      after: finalMonthNumber,
    });
  }

  const changedOnly = allProvidedChanges.filter((c) => c.before !== c.after);
  const fieldsChanged = changedOnly.length > 0 ? changedOnly : allProvidedChanges;

  let impact: NonNullable<WriteActionPreview["impact"]> = { scope: "none" };
  if (movedMonth && group.entries.length > 0) {
    const movedGroup = {
      ...group,
      monthId: targetMonth.id,
      label: nextLabel,
      isCompleted: nextIsCompleted,
      tagId: nextTag?.id ?? null,
      tag: nextTag,
      entries: group.entries.map((entry) => ({
        ...entry,
        monthId: targetMonth.id,
        tagId: nextTag?.id ?? null,
        tag: nextTag,
      })),
    };
    const simulatedMonths = yearData.months.map((m) => {
      const cloned = cloneMonthData(m);
      if (cloned.month === sourceMonthNumber) {
        cloned.additionalExpenseGroups = cloned.additionalExpenseGroups.filter(
          (g) => g.id !== groupId,
        );
      }
      if (cloned.month === finalMonthNumber) {
        cloned.additionalExpenseGroups.push(movedGroup);
      }
      return cloned;
    });
    const afterMonths = computeMonthChain(
      simulatedMonths,
      yearData.config.startingBalance,
      yearData.config.interestRate,
    );
    impact = {
      scope: "months",
      year,
      affectedMonthCount: 2,
      yearFinalBalanceBefore: getYearFinalBalance(
        yearData.months,
        yearData.config.startingBalance,
      ),
      yearFinalBalanceAfter: getYearFinalBalance(afterMonths, yearData.config.startingBalance),
    };
  }

  return {
    toolName: "update_expense_group",
    valid: true,
    summary: {
      year,
      month: finalMonthNumber,
      ...(movedMonth ? { fromMonth: sourceMonthNumber, toMonth: finalMonthNumber } : {}),
      label: nextLabel,
      entryType: "expense",
      ...(group.entries.length > 0 ? { amount: groupTotal } : {}),
      tag: toSummaryTag(nextTag),
      tagAppliedToGroupEntries: resolvedTag !== undefined && group.entries.length > 0,
      fieldsChanged,
    },
    impact,
  };
}

export function simulateDeleteEntry(
  yearData: YearData,
  entryId: number,
  monthNumber: number,
): WriteActionPreview {
  const { year } = yearData.config;
  const beforeMonth = yearData.months.find((m) => m.month === monthNumber);
  if (!beforeMonth) {
    return invalidPreview("delete_entry", `No additional entry with id ${entryId}.`);
  }

  const located = findAdditionalEntryInMonth(beforeMonth, entryId);
  if (!located) {
    return invalidPreview("delete_entry", `No additional entry with id ${entryId}.`);
  }

  const { entry, groupId, groupLabel, groupTag } = located;
  const sourceGroup =
    groupId === null
      ? null
      : (beforeMonth.additionalExpenseGroups.find((g) => g.id === groupId) ?? null);

  if (entry.isCompleted || sourceGroup?.isCompleted) {
    return invalidPreview("delete_entry", describeMutationError(COMPLETED_LOCK_ERROR));
  }

  const simulatedMonths = yearData.months.map((m) => {
    const cloned = cloneMonthData(m);
    if (cloned.month !== monthNumber) return cloned;
    if (entry.type === "income") {
      cloned.additionalIncomes = cloned.additionalIncomes.filter((e) => e.id !== entryId);
    } else if (sourceGroup) {
      const g = cloned.additionalExpenseGroups.find((grp) => grp.id === sourceGroup.id);
      if (g) g.entries = g.entries.filter((e) => e.id !== entryId);
    } else {
      cloned.additionalExpenses = cloned.additionalExpenses.filter((e) => e.id !== entryId);
    }
    return cloned;
  });

  const afterMonths = computeMonthChain(
    simulatedMonths,
    yearData.config.startingBalance,
    yearData.config.interestRate,
  );

  const effectiveTag = entry.tag ?? groupTag ?? null;

  return {
    toolName: "delete_entry",
    valid: true,
    summary: {
      year,
      month: monthNumber,
      label: entry.label,
      entryType: entry.type,
      amount: round2(entry.amount),
      tag: toSummaryTag(effectiveTag),
      group: groupLabel,
      isInvestment: entry.isInvestment,
      isRecurring: entry.isRecurring,
    },
    impact: buildSingleMonthImpact(
      year,
      monthNumber,
      yearData.months,
      afterMonths,
      yearData.config.startingBalance,
    ),
  };
}

export function simulateUpdateMonth(
  yearData: YearData,
  monthNumber: number,
  fields: Partial<Record<MonthField, number>>,
): WriteActionPreview {
  const { year } = yearData.config;
  const roundedValues: Partial<Record<MonthField, number>> = {};
  for (const field of MONTH_FIELDS) {
    const val = fields[field];
    if (val !== undefined) {
      roundedValues[field] = round2(val);
    }
  }

  if (Object.keys(roundedValues).length === 0) {
    return invalidPreview(
      "update_month",
      `Nothing to update: send at least one of ${MONTH_FIELDS.join(", ")}.`,
    );
  }

  const beforeMonth = yearData.months.find((m) => m.month === monthNumber);
  if (!beforeMonth) {
    return invalidPreview(
      "update_month",
      `No Gridly month ${year}-${padMonth(monthNumber)}. Use list_years to see the available years.`,
    );
  }

  const nextPersonalExpense =
    roundedValues.personalExpense !== undefined
      ? roundedValues.personalExpense
      : beforeMonth.personalExpense;
  const nextPersonalRemaining =
    roundedValues.personalRemaining !== undefined
      ? roundedValues.personalRemaining
      : beforeMonth.personalRemaining;

  if (
    (roundedValues.personalExpense !== undefined || roundedValues.personalRemaining !== undefined) &&
    !isPersonalRemainingValid(nextPersonalExpense, nextPersonalRemaining)
  ) {
    return invalidPreview(
      "update_month",
      `${describeMutationError(PERSONAL_REMAINING_OUT_OF_RANGE)} Affected months: ${monthNumber}.`,
    );
  }

  const allProvidedChanges: WriteActionFieldChange[] = [];
  for (const field of MONTH_FIELDS) {
    const nextVal = roundedValues[field];
    if (nextVal !== undefined) {
      allProvidedChanges.push({
        field,
        before: round2(beforeMonth[field]),
        after: nextVal,
      });
    }
  }
  const changedOnly = allProvidedChanges.filter((c) => c.before !== c.after);
  const fieldsChanged = changedOnly.length > 0 ? changedOnly : allProvidedChanges;

  const simulatedMonths = yearData.months.map((m) => {
    const cloned = cloneMonthData(m);
    if (cloned.month !== monthNumber) return cloned;

    if (roundedValues.payslip !== undefined) {
      cloned.payslip = roundedValues.payslip;
      cloned.payslipManualOverride = true;
    }
    if (roundedValues.additionalPayslip !== undefined) {
      cloned.additionalPayslip = roundedValues.additionalPayslip;
      cloned.additionalPayslipManualOverride = true;
    }
    if (roundedValues.interests !== undefined) {
      cloned.interests = roundedValues.interests;
      cloned.interestsManualOverride = true;
    }
    if (roundedValues.homeExpense !== undefined) {
      cloned.homeExpense = roundedValues.homeExpense;
      cloned.homeExpenseManualOverride = true;
    }
    if (roundedValues.personalExpense !== undefined) {
      cloned.personalExpense = roundedValues.personalExpense;
      cloned.personalExpenseManualOverride = true;
    }
    if (roundedValues.personalRemaining !== undefined) {
      cloned.personalRemaining = roundedValues.personalRemaining;
    }
    if (roundedValues.investment !== undefined) {
      cloned.investment = roundedValues.investment;
      cloned.investmentManualOverride = true;
    }
    return cloned;
  });

  const afterMonths = computeMonthChain(
    simulatedMonths,
    yearData.config.startingBalance,
    yearData.config.interestRate,
  );

  return {
    toolName: "update_month",
    valid: true,
    summary: {
      year,
      month: monthNumber,
      fieldsChanged,
    },
    impact: buildSingleMonthImpact(
      year,
      monthNumber,
      yearData.months,
      afterMonths,
      yearData.config.startingBalance,
    ),
  };
}

export interface SimulateUpdateRecurringExpenseParams {
  entryId: number;
  monthNumber: number;
  label?: string;
  amount?: number;
  /** `undefined` = unchanged, `null` = remove tag, `Tag` = set tag */
  resolvedTag?: Tag | null;
}

export function simulateUpdateRecurringExpense(
  yearData: YearData,
  params: SimulateUpdateRecurringExpenseParams,
): WriteActionPreview {
  const { year } = yearData.config;
  const { entryId, monthNumber, label, amount, resolvedTag } = params;

  if (label === undefined && amount === undefined && resolvedTag === undefined) {
    return invalidPreview(
      "update_recurring_expense",
      "Nothing to update: send label, amount or tag.",
    );
  }

  const beforeMonth = yearData.months.find((m) => m.month === monthNumber);
  const existing = beforeMonth?.recurringExpenses.find((r) => r.id === entryId);
  if (!beforeMonth || !existing) {
    return invalidPreview(
      "update_recurring_expense",
      `No recurring expense with id ${entryId}. Use list_entries to find ids; additional entries use update_entry.`,
    );
  }

  const prevAmount = round2(existing.amount);
  const nextAmount = amount !== undefined ? round2(amount) : prevAmount;
  const nextLabel = label ?? existing.label;
  const currentTag = existing.tag ?? null;
  const nextTag = resolvedTag === undefined ? currentTag : resolvedTag;
  const tagAppliedToWholeSeries =
    resolvedTag !== undefined && existing.yearRecurringExpenseId !== null;

  const allProvidedChanges: WriteActionFieldChange[] = [];
  if (label !== undefined) {
    allProvidedChanges.push({ field: "label", before: existing.label, after: nextLabel });
  }
  if (amount !== undefined) {
    allProvidedChanges.push({ field: "amount", before: prevAmount, after: nextAmount });
  }
  if (resolvedTag !== undefined) {
    allProvidedChanges.push({
      field: "tag",
      before: currentTag?.name ?? null,
      after: nextTag?.name ?? null,
    });
  }
  const changedOnly = allProvidedChanges.filter((c) => c.before !== c.after);
  const fieldsChanged = changedOnly.length > 0 ? changedOnly : allProvidedChanges;

  const simulatedMonths = yearData.months.map((m) => {
    const cloned = cloneMonthData(m);
    if (cloned.month !== monthNumber) return cloned;
    cloned.recurringExpenses = cloned.recurringExpenses.map((r) =>
      r.id === entryId
        ? {
            ...r,
            label: nextLabel,
            amount: nextAmount,
            tagId: nextTag?.id ?? null,
            tag: nextTag,
          }
        : r,
    );
    return cloned;
  });

  const afterMonths = computeMonthChain(
    simulatedMonths,
    yearData.config.startingBalance,
    yearData.config.interestRate,
  );

  return {
    toolName: "update_recurring_expense",
    valid: true,
    summary: {
      year,
      month: monthNumber,
      label: nextLabel,
      entryType: "expense",
      previousAmount: prevAmount,
      amount: nextAmount,
      tag: toSummaryTag(nextTag),
      isRecurring: true,
      tagAppliedToWholeSeries,
      fieldsChanged,
    },
    impact: buildSingleMonthImpact(
      year,
      monthNumber,
      yearData.months,
      afterMonths,
      yearData.config.startingBalance,
    ),
  };
}

export interface SimulateUpdateYearConfigParams {
  applyFromMonth: number;
  estimatedSalary?: number;
  estimatedExtraPayment?: number;
  monthlyHomeExpense?: number;
  monthlyPersonalBudget?: number;
  monthlyInvestment?: number;
  hasExtraPayments?: boolean;
  interestRate?: number;
  startingBalance?: number;
}

export function simulateUpdateYearConfig(
  yearData: YearData,
  userYears: number[],
  params: SimulateUpdateYearConfigParams,
): WriteActionPreview {
  const { year } = yearData.config;
  const { applyFromMonth } = params;

  const providedAmountFields: Partial<Record<YearConfigAmountField, number>> = {};
  for (const field of YEAR_CONFIG_AMOUNT_FIELDS) {
    const value = params[field];
    if (value !== undefined) {
      providedAmountFields[field] = round2(value);
    }
  }
  const providedStartingBalance =
    params.startingBalance !== undefined ? round2(params.startingBalance) : undefined;

  const hasAnyUpdate =
    Object.keys(providedAmountFields).length > 0 ||
    params.hasExtraPayments !== undefined ||
    params.interestRate !== undefined ||
    providedStartingBalance !== undefined;

  if (!hasAnyUpdate) {
    return invalidPreview(
      "update_year_config",
      `Nothing to update: send at least one of ${[...YEAR_CONFIG_AMOUNT_FIELDS, "hasExtraPayments", "interestRate", "startingBalance"].join(", ")}.`,
    );
  }

  if (providedStartingBalance !== undefined) {
    const earliestYear = userYears[0];
    if (earliestYear !== year) {
      return invalidPreview(
        "update_year_config",
        describeMutationError(STARTING_BALANCE_EARLIEST_YEAR_ERROR),
      );
    }
  }

  const nextConfig: YearConfig = {
    ...yearData.config,
    startingBalance: providedStartingBalance ?? yearData.config.startingBalance,
    estimatedSalary: providedAmountFields.estimatedSalary ?? yearData.config.estimatedSalary,
    hasExtraPayments: params.hasExtraPayments ?? yearData.config.hasExtraPayments,
    estimatedExtraPayment:
      providedAmountFields.estimatedExtraPayment ?? yearData.config.estimatedExtraPayment,
    monthlyHomeExpense:
      providedAmountFields.monthlyHomeExpense ?? yearData.config.monthlyHomeExpense,
    monthlyPersonalBudget:
      providedAmountFields.monthlyPersonalBudget ?? yearData.config.monthlyPersonalBudget,
    monthlyInvestment: providedAmountFields.monthlyInvestment ?? yearData.config.monthlyInvestment,
    interestRate: params.interestRate ?? yearData.config.interestRate,
  };

  const conflicts = personalRemainingConflicts(
    yearData.months.map((m) => ({ month: m.month, personalRemaining: m.personalRemaining })),
    nextConfig.monthlyPersonalBudget,
    applyFromMonth,
  );
  if (
    conflicts.length > 0 ||
    !Number.isFinite(nextConfig.monthlyPersonalBudget) ||
    nextConfig.monthlyPersonalBudget < 0
  ) {
    const suffix = conflicts.length > 0 ? ` Affected months: ${conflicts.join(", ")}.` : "";
    return invalidPreview(
      "update_year_config",
      `${describeMutationError(PERSONAL_REMAINING_OUT_OF_RANGE)}${suffix}`,
    );
  }

  const allProvidedChanges: WriteActionFieldChange[] = [];
  if (providedStartingBalance !== undefined) {
    allProvidedChanges.push({
      field: "startingBalance",
      before: round2(yearData.config.startingBalance),
      after: providedStartingBalance,
    });
  }
  for (const field of YEAR_CONFIG_AMOUNT_FIELDS) {
    const nextVal = providedAmountFields[field];
    if (nextVal !== undefined) {
      allProvidedChanges.push({
        field,
        before: round2(yearData.config[field]),
        after: nextVal,
      });
    }
  }
  if (params.hasExtraPayments !== undefined) {
    allProvidedChanges.push({
      field: "hasExtraPayments",
      before: yearData.config.hasExtraPayments,
      after: params.hasExtraPayments,
    });
  }
  if (params.interestRate !== undefined) {
    allProvidedChanges.push({
      field: "interestRate",
      before: yearData.config.interestRate,
      after: params.interestRate,
    });
  }

  const changedOnly = allProvidedChanges.filter((c) => c.before !== c.after);
  const fieldsChanged = changedOnly.length > 0 ? changedOnly : allProvidedChanges;

  const simulatedMonths = yearData.months.map((m) =>
    applyYearConfigToMonth(cloneMonthData(m), nextConfig, applyFromMonth),
  );
  const afterMonths = computeMonthChain(
    simulatedMonths,
    nextConfig.startingBalance,
    nextConfig.interestRate,
  );

  return {
    toolName: "update_year_config",
    valid: true,
    summary: {
      year,
      fromMonth: applyFromMonth,
      toMonth: 12,
      fieldsChanged,
    },
    impact: {
      scope: "months",
      year,
      affectedMonthCount: 13 - applyFromMonth,
      yearFinalBalanceBefore: getYearFinalBalance(
        yearData.months,
        yearData.config.startingBalance,
      ),
      yearFinalBalanceAfter: getYearFinalBalance(afterMonths, nextConfig.startingBalance),
    },
    warnings: ["overwritesManualMonthEdits"],
  };
}

export interface SimulateUpdateRecurringTemplatesParams {
  applyFromMonth: number;
  add?: Array<{ label: string; amount: number }>;
  update?: Array<{ id: number; label?: string; amount?: number }>;
  remove?: number[];
}

export function simulateUpdateRecurringTemplates(
  yearData: YearData,
  params: SimulateUpdateRecurringTemplatesParams,
): WriteActionPreview {
  const { year } = yearData.config;
  const { applyFromMonth, add = [], update = [], remove = [] } = params;

  if (add.length + update.length + remove.length === 0) {
    return invalidPreview(
      "update_recurring_templates",
      "Nothing to update: send add, update or remove.",
    );
  }

  const current = yearData.recurringExpenses;
  const currentIds = new Set(current.map((t) => t.id));
  const unknownIds = [...update.map((c) => c.id), ...remove].filter((id) => !currentIds.has(id));
  if (unknownIds.length > 0) {
    return invalidPreview(
      "update_recurring_templates",
      `No recurring template with id ${unknownIds.join(", ")} in ${year}. Use get_year_summary to see recurringTemplates.`,
    );
  }

  const removedSet = new Set(remove);
  if (update.some((c) => removedSet.has(c.id))) {
    return invalidPreview(
      "update_recurring_templates",
      "A template can't be updated and removed in the same call.",
    );
  }

  const changesById = new Map(update.map((c) => [c.id, c]));

  const tagByTemplateId = new Map<number, Tag | null>();
  for (const m of yearData.months) {
    for (const copy of m.recurringExpenses) {
      if (copy.yearRecurringExpenseId !== null && !tagByTemplateId.has(copy.yearRecurringExpenseId)) {
        tagByTemplateId.set(copy.yearRecurringExpenseId, copy.tag);
      }
    }
  }

  const templateChanges: WriteActionTemplateChanges = {
    added: add.map((t) => ({ label: t.label, amount: round2(t.amount) })),
    updated: [],
    removed: current
      .filter((t) => removedSet.has(t.id))
      .map((t) => ({ label: t.label, amount: round2(t.amount) })),
  };

  const survivingTemplates = current
    .filter((t) => !removedSet.has(t.id))
    .map((t, index) => {
      const change = changesById.get(t.id);
      const nextLabel = change?.label ?? t.label;
      const prevAmount = round2(t.amount);
      const nextAmount = change?.amount !== undefined ? round2(change.amount) : prevAmount;

      if (change) {
        const labelChanged = nextLabel !== t.label;
        const amountChanged = nextAmount !== prevAmount;
        templateChanges.updated.push({
          label: nextLabel,
          ...(labelChanged ? { beforeLabel: t.label } : {}),
          ...(amountChanged || !labelChanged
            ? { beforeAmount: prevAmount, afterAmount: nextAmount }
            : {}),
        });
      }

      return {
        id: t.id,
        label: nextLabel,
        amount: nextAmount,
        sortOrder: index,
        tagId: t.tagId,
        tag: tagByTemplateId.get(t.id) ?? null,
      };
    });

  const nextTemplates = [
    ...survivingTemplates,
    ...add.map((t, index) => ({
      id: -(index + 1),
      label: t.label,
      amount: round2(t.amount),
      sortOrder: survivingTemplates.length + index,
      tagId: null,
      tag: null,
    })),
  ];

  const simulatedMonths = yearData.months.map((m) => {
    const cloned = cloneMonthData(m);
    if (cloned.month < applyFromMonth) return cloned;

    cloned.recurringExpenses = nextTemplates.map((t, idx) => ({
      id: -(cloned.month * 1000 + idx + 1),
      monthId: cloned.id,
      yearRecurringExpenseId: t.id > 0 ? t.id : null,
      label: t.label,
      amount: t.amount,
      sortOrder: t.sortOrder,
      tagId: t.tagId,
      tag: t.tag,
    }));
    return cloned;
  });

  const afterMonths = computeMonthChain(
    simulatedMonths,
    yearData.config.startingBalance,
    yearData.config.interestRate,
  );

  return {
    toolName: "update_recurring_templates",
    valid: true,
    summary: {
      year,
      fromMonth: applyFromMonth,
      toMonth: 12,
      templateChanges,
    },
    impact: {
      scope: "months",
      year,
      affectedMonthCount: 13 - applyFromMonth,
      yearFinalBalanceBefore: getYearFinalBalance(
        yearData.months,
        yearData.config.startingBalance,
      ),
      yearFinalBalanceAfter: getYearFinalBalance(afterMonths, yearData.config.startingBalance),
    },
    warnings: ["recreatesMonthlyRecurringCopies"],
  };
}

export interface SimulateCreateHistoricalYearParams {
  gridlyYears: number[];
  historicalYears: number[];
  year: number;
  startingBalance: number;
  finalBalance: number;
  investedAmount: number;
  interestsEarned?: number;
  savingsRate?: number | null;
}

export function simulateCreateHistoricalYear(
  params: SimulateCreateHistoricalYearParams,
): WriteActionPreview {
  const payload = parseHistoricalYearPayload({
    year: params.year,
    startingBalance: round2(params.startingBalance),
    finalBalance: round2(params.finalBalance),
    investedAmount: round2(params.investedAmount),
    interestsEarned: params.interestsEarned === undefined ? 0 : round2(params.interestsEarned),
    savingsRate: params.savingsRate ?? null,
  });
  if ("error" in payload) {
    return invalidPreview("create_historical_year", describeMutationError(payload.error), {
      year: params.year,
    });
  }

  const eligibilityError = validateHistoricalYearEligibility({
    year: payload.year,
    gridlyYears: params.gridlyYears,
    historicalYears: params.historicalYears,
  });
  if (eligibilityError) {
    return invalidPreview("create_historical_year", describeMutationError(eligibilityError), {
      year: payload.year,
    });
  }

  const savedAmount = round2(deriveHistoricalSavedAmount(payload));
  return {
    toolName: "create_historical_year",
    valid: true,
    summary: {
      year: payload.year,
      historicalSummary: {
        startingBalance: round2(payload.startingBalance),
        finalBalance: round2(payload.finalBalance),
        savedAmount,
        investedAmount: round2(payload.investedAmount),
        interestsEarned: round2(payload.interestsEarned),
        savingsRate: payload.savingsRate === null ? null : Number(payload.savingsRate.toFixed(4)),
      },
    },
    impact: {
      scope: "historical",
      year: payload.year,
      savingsAfter: savedAmount,
    },
  };
}

export interface SimulateUpdateHistoricalYearParams {
  gridlyYears: number[];
  historicalYears: number[];
  existing: Pick<
    HistoricalYear,
    "year" | "startingBalance" | "finalBalance" | "investedAmount" | "interestsEarned" | "savingsRate"
  >;
  newYear?: number;
  startingBalance?: number;
  finalBalance?: number;
  investedAmount?: number;
  interestsEarned?: number;
  savingsRate?: number | null;
}

export function simulateUpdateHistoricalYear(
  params: SimulateUpdateHistoricalYearParams,
): WriteActionPreview {
  const {
    gridlyYears,
    historicalYears,
    existing,
    newYear,
    startingBalance,
    finalBalance,
    investedAmount,
    interestsEarned,
    savingsRate,
  } = params;

  if (
    newYear === undefined &&
    startingBalance === undefined &&
    finalBalance === undefined &&
    investedAmount === undefined &&
    interestsEarned === undefined &&
    savingsRate === undefined
  ) {
    return invalidPreview(
      "update_historical_year",
      "Nothing to update: send at least one of newYear, startingBalance, finalBalance, investedAmount, interestsEarned, savingsRate.",
      { year: existing.year },
    );
  }

  const nextYear = newYear ?? existing.year;
  const nextStartingBalance =
    startingBalance === undefined ? round2(existing.startingBalance) : round2(startingBalance);
  const nextFinalBalance =
    finalBalance === undefined ? round2(existing.finalBalance) : round2(finalBalance);
  const nextInvestedAmount =
    investedAmount === undefined ? round2(existing.investedAmount) : round2(investedAmount);
  const nextInterestsEarned =
    interestsEarned === undefined ? round2(existing.interestsEarned) : round2(interestsEarned);
  const nextSavingsRate =
    savingsRate === undefined
      ? existing.savingsRate
      : savingsRate === null
        ? null
        : Number(savingsRate.toFixed(4));

  const payload = parseHistoricalYearPayload({
    year: nextYear,
    startingBalance: nextStartingBalance,
    finalBalance: nextFinalBalance,
    investedAmount: nextInvestedAmount,
    interestsEarned: nextInterestsEarned,
    savingsRate: nextSavingsRate,
  });
  if ("error" in payload) {
    return invalidPreview("update_historical_year", describeMutationError(payload.error), {
      year: existing.year,
    });
  }

  const eligibilityError = validateHistoricalYearEligibility({
    year: payload.year,
    gridlyYears,
    historicalYears,
    currentHistoricalYear: existing.year,
  });
  if (eligibilityError) {
    return invalidPreview("update_historical_year", describeMutationError(eligibilityError), {
      year: existing.year,
    });
  }

  const allProvidedChanges: WriteActionFieldChange[] = [];
  if (newYear !== undefined) {
    allProvidedChanges.push({ field: "year", before: existing.year, after: nextYear });
  }
  if (startingBalance !== undefined) {
    allProvidedChanges.push({
      field: "startingBalance",
      before: round2(existing.startingBalance),
      after: nextStartingBalance,
    });
  }
  if (finalBalance !== undefined) {
    allProvidedChanges.push({
      field: "finalBalance",
      before: round2(existing.finalBalance),
      after: nextFinalBalance,
    });
  }
  if (investedAmount !== undefined) {
    allProvidedChanges.push({
      field: "investedAmount",
      before: round2(existing.investedAmount),
      after: nextInvestedAmount,
    });
  }
  if (interestsEarned !== undefined) {
    allProvidedChanges.push({
      field: "interestsEarned",
      before: round2(existing.interestsEarned),
      after: nextInterestsEarned,
    });
  }
  if (savingsRate !== undefined) {
    allProvidedChanges.push({
      field: "savingsRate",
      before: existing.savingsRate,
      after: nextSavingsRate,
    });
  }

  const changedOnly = allProvidedChanges.filter((c) => c.before !== c.after);
  const fieldsChanged = changedOnly.length > 0 ? changedOnly : allProvidedChanges;

  const savedBefore = round2(deriveHistoricalSavedAmount(existing));
  const savedAfter = round2(deriveHistoricalSavedAmount(payload));

  return {
    toolName: "update_historical_year",
    valid: true,
    summary: {
      year: nextYear,
      fieldsChanged,
    },
    impact:
      savedBefore !== savedAfter
        ? {
            scope: "historical",
            year: nextYear,
            savingsBefore: savedBefore,
            savingsAfter: savedAfter,
          }
        : { scope: "none" },
  };
}

export function simulateDeleteHistoricalYear(
  existing: Pick<
    HistoricalYear,
    "year" | "startingBalance" | "finalBalance" | "investedAmount" | "interestsEarned" | "savingsRate"
  >,
): WriteActionPreview {
  const savedAmount = round2(deriveHistoricalSavedAmount(existing));
  return {
    toolName: "delete_historical_year",
    valid: true,
    summary: {
      year: existing.year,
      historicalSummary: {
        startingBalance: round2(existing.startingBalance),
        finalBalance: round2(existing.finalBalance),
        savedAmount,
        investedAmount: round2(existing.investedAmount),
        interestsEarned: round2(existing.interestsEarned),
        savingsRate: existing.savingsRate === null ? null : Number(existing.savingsRate.toFixed(4)),
      },
    },
    impact: {
      scope: "none",
    },
  };
}

// ---------------------------------------------------------------------------
// Main read-only preview entrypoint
// ---------------------------------------------------------------------------

export async function computeWriteActionPreview(
  userId: string,
  toolName: WriteMcpToolName,
  rawInput: unknown,
): Promise<WriteActionPreview> {
  switch (toolName) {
    case "add_entry": {
      const parsed = addEntryInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { year, month, type, label, amount, tag, group, isInvestment, isRecurring } =
        parsed.data;

      if (tag !== undefined && group !== undefined) {
        return invalidPreview(
          toolName,
          "An entry inside a group takes the group's tag. Send either tag or group, not both.",
        );
      }

      const yearData = await getYearData(userId, year);
      if (!yearData || !yearData.months.some((m) => m.month === month)) {
        return invalidPreview(
          toolName,
          `No Gridly month ${year}-${padMonth(month)}. Use list_years to see the available years.`,
        );
      }

      const resolvedTag = await resolveUserTag(userId, tag);
      if (!resolvedTag.ok) {
        return invalidPreview(toolName, resolvedTag.error);
      }

      return simulateAddEntry(yearData, {
        month,
        type,
        label,
        amount,
        resolvedTag: resolvedTag.value ?? null,
        groupName: group,
        isInvestment,
        isRecurring,
      });
    }

    case "update_entry": {
      const parsed = updateEntryInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { entryId, label, amount, tag, isInvestment, isRecurring, isCompleted, month } =
        parsed.data;

      const entry = await getOwnedEntry(userId, entryId);
      if (!entry) {
        return invalidPreview(
          toolName,
          `No additional entry with id ${entryId}. Use list_entries to find ids; recurring expenses use update_recurring_expense.`,
        );
      }

      const sourceMonth = await getOwnedMonth(userId, entry.monthId);
      const year = sourceMonth ? await getYearNumberForYearId(sourceMonth.yearId) : null;
      if (!sourceMonth || year === null) {
        return invalidPreview(toolName, `No additional entry with id ${entryId}.`);
      }

      const resolvedTag = await resolveUserTag(userId, tag);
      if (!resolvedTag.ok) {
        return invalidPreview(toolName, resolvedTag.error);
      }

      if (month !== undefined) {
        const targetMonth = await getOwnedMonthByNumber(userId, year, month);
        if (!targetMonth) {
          return invalidPreview(toolName, `No Gridly month ${year}-${padMonth(month)}.`);
        }
      }

      const yearData = await getYearData(userId, year);
      if (!yearData) {
        return invalidPreview(toolName, `No Gridly year ${year}.`);
      }

      return simulateUpdateEntry(yearData, {
        entryId,
        sourceMonthNumber: sourceMonth.month,
        label,
        amount,
        resolvedTag: resolvedTag.value,
        isInvestment,
        isRecurring,
        isCompleted,
        targetMonthNumber: month,
      });
    }

    case "update_expense_group": {
      const parsed = updateExpenseGroupInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { groupId, label, tag, isCompleted, month } = parsed.data;

      const group = await getOwnedGroupById(userId, groupId);
      if (!group) {
        return invalidPreview(
          toolName,
          `No expense group with id ${groupId}. Use get_month to see a month's groups and their ids.`,
        );
      }

      const sourceMonth = await getOwnedMonth(userId, group.monthId);
      const year = sourceMonth ? await getYearNumberForYearId(sourceMonth.yearId) : null;
      if (!sourceMonth || year === null) {
        return invalidPreview(
          toolName,
          `No expense group with id ${groupId}. Use get_month to see a month's groups and their ids.`,
        );
      }

      const resolvedTag = await resolveUserTag(userId, tag);
      if (!resolvedTag.ok) {
        return invalidPreview(toolName, resolvedTag.error);
      }

      if (month !== undefined) {
        const targetMonth = await getOwnedMonthByNumber(userId, year, month);
        if (!targetMonth) {
          return invalidPreview(toolName, `No Gridly month ${year}-${padMonth(month)}.`);
        }
      }

      const yearData = await getYearData(userId, year);
      if (!yearData) {
        return invalidPreview(toolName, `No Gridly year ${year}.`);
      }

      return simulateUpdateExpenseGroup(yearData, {
        groupId,
        sourceMonthNumber: sourceMonth.month,
        label,
        resolvedTag: resolvedTag.value,
        isCompleted,
        targetMonthNumber: month,
      });
    }

    case "delete_entry": {
      const parsed = deleteEntryInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { entryId } = parsed.data;

      const entry = await getOwnedEntry(userId, entryId);
      if (!entry) {
        return invalidPreview(
          toolName,
          `No additional entry with id ${entryId}. Use list_entries to find ids.`,
        );
      }

      const sourceMonth = await getOwnedMonth(userId, entry.monthId);
      const year = sourceMonth ? await getYearNumberForYearId(sourceMonth.yearId) : null;
      if (!sourceMonth || year === null) {
        return invalidPreview(toolName, `No additional entry with id ${entryId}.`);
      }

      const yearData = await getYearData(userId, year);
      if (!yearData) {
        return invalidPreview(toolName, `No Gridly year ${year}.`);
      }

      return simulateDeleteEntry(yearData, entryId, sourceMonth.month);
    }

    case "update_month": {
      const parsed = updateMonthInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { year, month, ...fields } = parsed.data;

      const hasAnyField = MONTH_FIELDS.some((f) => fields[f] !== undefined);
      if (!hasAnyField) {
        return invalidPreview(
          toolName,
          `Nothing to update: send at least one of ${MONTH_FIELDS.join(", ")}.`,
        );
      }

      const yearData = await getYearData(userId, year);
      if (!yearData || !yearData.months.some((m) => m.month === month)) {
        return invalidPreview(
          toolName,
          `No Gridly month ${year}-${padMonth(month)}. Use list_years to see the available years.`,
        );
      }

      return simulateUpdateMonth(yearData, month, fields);
    }

    case "update_recurring_expense": {
      const parsed = updateRecurringExpenseInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { entryId, label, amount, tag } = parsed.data;

      const entry = await getOwnedRecurringExpense(userId, entryId);
      if (!entry) {
        return invalidPreview(
          toolName,
          `No recurring expense with id ${entryId}. Use list_entries to find ids; additional entries use update_entry.`,
        );
      }

      const monthRow = await getOwnedMonth(userId, entry.monthId);
      const year = monthRow ? await getYearNumberForYearId(monthRow.yearId) : null;
      if (!monthRow || year === null) {
        return invalidPreview(toolName, `No recurring expense with id ${entryId}.`);
      }

      const resolvedTag = await resolveUserTag(userId, tag);
      if (!resolvedTag.ok) {
        return invalidPreview(toolName, resolvedTag.error);
      }

      const yearData = await getYearData(userId, year);
      if (!yearData) {
        return invalidPreview(toolName, `No Gridly year ${year}.`);
      }

      return simulateUpdateRecurringExpense(yearData, {
        entryId,
        monthNumber: monthRow.month,
        label,
        amount,
        resolvedTag: resolvedTag.value,
      });
    }

    case "update_year_config": {
      const parsed = updateYearConfigInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { year, ...rest } = parsed.data;

      const [yearData, userYears] = await Promise.all([
        getYearData(userId, year),
        getYearsForUser(userId),
      ]);
      if (!yearData) {
        return invalidPreview(
          toolName,
          `No Gridly year ${year}. Use list_years to see the available years.`,
        );
      }

      return simulateUpdateYearConfig(yearData, userYears, rest);
    }

    case "update_recurring_templates": {
      const parsed = updateRecurringTemplatesInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { year, applyFromMonth, add, update, remove } = parsed.data;

      if ((add?.length ?? 0) + (update?.length ?? 0) + (remove?.length ?? 0) === 0) {
        return invalidPreview(toolName, "Nothing to update: send add, update or remove.");
      }

      const yearData = await getYearData(userId, year);
      if (!yearData) {
        return invalidPreview(
          toolName,
          `No Gridly year ${year}. Use list_years to see the available years.`,
        );
      }

      return simulateUpdateRecurringTemplates(yearData, {
        applyFromMonth,
        add,
        update,
        remove,
      });
    }

    case "create_tag": {
      const parsed = createTagInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }
      const { name, color } = parsed.data;

      if (!TAG_COLOR_KEYS.includes(color)) {
        return invalidPreview(
          toolName,
          `color must be a valid palette key (${TAG_COLOR_KEYS.join(", ")}).`,
          { tagName: name, tagColor: color },
        );
      }

      const existing = await db
        .select({ id: tags.id, name: tags.name })
        .from(tags)
        .where(eq(tags.userId, userId));
      const duplicate = findByName(existing, name, (row) => row.name)[0];
      if (duplicate) {
        return invalidPreview(
          toolName,
          `A tag named "${duplicate.name}" already exists (id ${duplicate.id}).`,
          { tagName: name, tagColor: color },
        );
      }

      return {
        toolName,
        valid: true,
        summary: {
          tagName: name,
          tagColor: color,
        },
        impact: {
          scope: "none",
        },
      };
    }

    case "create_historical_year": {
      const parsed = createHistoricalYearInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }

      const [gridlyYears, historicalRows] = await Promise.all([
        getYearsForUser(userId),
        getHistoricalYearsForUser(userId),
      ]);

      return simulateCreateHistoricalYear({
        gridlyYears,
        historicalYears: historicalRows.map((row) => row.year),
        ...parsed.data,
      });
    }

    case "update_historical_year": {
      const parsed = updateHistoricalYearInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }

      const { year, ...changes } = parsed.data;
      const [gridlyYears, historicalRows] = await Promise.all([
        getYearsForUser(userId),
        getHistoricalYearsForUser(userId),
      ]);
      const existing = historicalRows.find((row) => row.year === year);
      if (!existing) {
        return invalidPreview(
          toolName,
          `No historical year ${year}. Use list_years to see the available historical years.`,
          { year },
        );
      }

      return simulateUpdateHistoricalYear({
        gridlyYears,
        historicalYears: historicalRows.map((row) => row.year),
        existing,
        ...changes,
      });
    }

    case "delete_historical_year": {
      const parsed = deleteHistoricalYearInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return invalidPreview(toolName, formatZodError(parsed.error));
      }

      const existing = await getHistoricalYearByYearForUser(userId, parsed.data.year);
      if (!existing) {
        return invalidPreview(
          toolName,
          `No historical year ${parsed.data.year}. Use list_years to see the available historical years.`,
          { year: parsed.data.year },
        );
      }

      return simulateDeleteHistoricalYear(existing);
    }
  }
}

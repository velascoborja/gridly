import type { DatabaseExecutor } from "@/db/financial-transaction";
import { and, eq } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import { additionalEntries, additionalEntryGroups, monthlyRecurringExpenses, months, years } from "@/db/schema";

export function statusForAuth(isAuthenticated: boolean) {
  return isAuthenticated ? 200 : 401;
}

export async function getOwnedYear(userId: string, year: number, db: DatabaseExecutor = defaultDb) {
  return db.query.years.findFirst({
    where: and(eq(years.userId, userId), eq(years.year, year)),
  });
}

export async function getOwnedMonth(userId: string, monthId: number, db: DatabaseExecutor = defaultDb) {
  const row = await db
    .select({ month: months })
    .from(months)
    .innerJoin(years, eq(months.yearId, years.id))
    .where(and(eq(months.id, monthId), eq(years.userId, userId)));

  return row[0]?.month ?? null;
}

export async function getOwnedMonthByNumber(
  userId: string,
  year: number,
  month: number,
  db: DatabaseExecutor = defaultDb,
) {
  const row = await db
    .select({ month: months })
    .from(months)
    .innerJoin(years, eq(months.yearId, years.id))
    .where(and(eq(years.userId, userId), eq(years.year, year), eq(months.month, month)));

  return row[0]?.month ?? null;
}

export async function getOwnedEntry(userId: string, entryId: number, db: DatabaseExecutor = defaultDb) {
  const row = await db
    .select({ entry: additionalEntries })
    .from(additionalEntries)
    .innerJoin(months, eq(additionalEntries.monthId, months.id))
    .innerJoin(years, eq(months.yearId, years.id))
    .where(and(eq(additionalEntries.id, entryId), eq(years.userId, userId)));

  return row[0]?.entry ?? null;
}

export async function getOwnedRecurringExpense(userId: string, entryId: number, db: DatabaseExecutor = defaultDb) {
  const row = await db
    .select({ entry: monthlyRecurringExpenses })
    .from(monthlyRecurringExpenses)
    .innerJoin(months, eq(monthlyRecurringExpenses.monthId, months.id))
    .innerJoin(years, eq(months.yearId, years.id))
    .where(and(eq(monthlyRecurringExpenses.id, entryId), eq(years.userId, userId)));

  return row[0]?.entry ?? null;
}

export async function getOwnedGroup(userId: string, monthId: number, groupId: number, db: DatabaseExecutor = defaultDb) {
  const month = await getOwnedMonth(userId, monthId, db);
  if (!month) return null;
  const group = await db.query.additionalEntryGroups.findFirst({
    where: and(
      eq(additionalEntryGroups.id, groupId),
      eq(additionalEntryGroups.monthId, month.id)
    ),
  });
  return group ?? null;
}

export async function getOwnedGroupById(userId: string, groupId: number, db: DatabaseExecutor = defaultDb) {
  const row = await db
    .select({ group: additionalEntryGroups })
    .from(additionalEntryGroups)
    .innerJoin(months, eq(additionalEntryGroups.monthId, months.id))
    .innerJoin(years, eq(months.yearId, years.id))
    .where(and(eq(additionalEntryGroups.id, groupId), eq(years.userId, userId)));

  return row[0]?.group ?? null;
}

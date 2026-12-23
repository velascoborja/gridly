import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getOwnedYear } from "@/lib/server/ownership";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { year: yearStr } = await params;
  if (!/^\d+$/.test(yearStr)) {
    return NextResponse.json({ error: "Invalid year" }, { status: 400 });
  }

  const yearNum = Number.parseInt(yearStr, 10);
  const currentCalendarYear = new Date().getFullYear();
  if (!Number.isInteger(yearNum) || yearNum >= currentCalendarYear) {
    return NextResponse.json({ error: "Year is not eligible for Wrapped" }, { status: 400 });
  }

  const ownedYear = await getOwnedYear(user.id, yearNum);
  if (!ownedYear) {
    return NextResponse.json({ error: "Year not found" }, { status: 404 });
  }

  await db
    .update(users)
    .set({
      lastWrappedYearSeen: sql`GREATEST(COALESCE(${users.lastWrappedYearSeen}, 0), ${yearNum})`,
    })
    .where(eq(users.id, user.id));

  return NextResponse.json({ success: true, lastWrappedYearSeen: yearNum });
}

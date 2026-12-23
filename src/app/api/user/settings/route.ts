import { NextResponse } from "next/server";
import { getSessionUser, requireStepUp } from "@/lib/server/session";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { language } = await request.json();
    if (!["en", "es"].includes(language)) {
      return NextResponse.json({ error: "Invalid language" }, { status: 400 });
    }

    await db.update(users).set({ language }).where(eq(users.id, user.id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update settings:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE() {
  const stepUp = await requireStepUp();
  if (!stepUp.ok) {
    return stepUp.response;
  }

  try {
    await db.delete(users).where(eq(users.id, stepUp.user.id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete account:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

import { db } from "@/db";
import { tags } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/server/session";
import { createTag } from "@/lib/server/mutations/tags";
import { mutationResponse } from "@/lib/server/mutations/result";

export async function GET() {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(tags)
    .where(eq(tags.userId, user.id));

  return Response.json(rows.map((t) => ({ id: t.id, name: t.name, color: t.color })));
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  return mutationResponse(await createTag(user.id, body), 201);
}

import { db as defaultDb } from "@/db";
import type { DatabaseExecutor } from "@/db/financial-transaction";
import { tags } from "@/db/schema";
import { TAG_COLOR_KEYS } from "@/lib/tags";
import { fail, succeed, type MutationResult } from "./result";

export interface TagSummary {
  id: number;
  name: string;
  color: string;
}

export async function createTag(
  userId: string,
  body: Record<string, unknown>,
  db: DatabaseExecutor = defaultDb,
): Promise<MutationResult<TagSummary>> {
  const { name, color } = body;

  if (!name || typeof name !== "string" || !name.trim()) {
    return fail(400, "name is required");
  }
  if (!color || typeof color !== "string" || !TAG_COLOR_KEYS.includes(color)) {
    return fail(400, "color must be a valid palette key");
  }

  const [tag] = await db
    .insert(tags)
    .values({ userId, name: name.trim(), color })
    .returning();

  return succeed({ id: tag.id, name: tag.name, color: tag.color });
}

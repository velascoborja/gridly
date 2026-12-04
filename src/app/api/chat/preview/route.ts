import { z } from "zod";
import { isWriteMcpTool } from "@/lib/ai-chat";
import { computeWriteActionPreview } from "@/lib/server/ai-write-preview";
import { isAiAssistantEnabled } from "@/lib/server/ai-usage";
import { getSessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const previewBodySchema = z.object({
  toolName: z.string().min(1).max(100),
  input: z.unknown(),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (!isAiAssistantEnabled()) {
    return Response.json({ error: "Assistant unavailable" }, { status: 503, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE });
  }

  const parsed = previewBodySchema.safeParse(body);
  if (!parsed.success || !isWriteMcpTool(parsed.data.toolName)) {
    return Response.json({ error: "Invalid preview request" }, { status: 400, headers: NO_STORE });
  }

  try {
    const preview = await computeWriteActionPreview(user.id, parsed.data.toolName, parsed.data.input);
    return Response.json(preview, { headers: NO_STORE });
  } catch (error) {
    console.error("Failed to compute AI write preview:", error);
    return Response.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

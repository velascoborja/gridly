import { getSessionUser } from "@/lib/server/session";
import { getUserMonthlyAiUsage } from "@/lib/server/ai-usage";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const usage = await getUserMonthlyAiUsage(user.id);
    return Response.json(usage, { headers: NO_STORE });
  } catch (error) {
    console.error("Failed to fetch AI monthly usage:", error);
    return Response.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}

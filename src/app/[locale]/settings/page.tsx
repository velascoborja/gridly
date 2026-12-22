import { AppShell } from "@/components/layout/app-shell";
import { SettingsForm } from "@/components/settings/settings-form";
import { parseSettingsSection } from "@/lib/settings-sections";
import { requireSessionUser } from "@/lib/server/session";
import { getYearsForUser } from "@/lib/server/year-data";
import { pickDefaultYear } from "@/lib/server/year-navigation";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const user = await requireSessionUser();
  const [years, resolvedSearchParams] = await Promise.all([
    getYearsForUser(user.id),
    searchParams,
  ]);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const defaultYear = pickDefaultYear(years, currentYear);
  const initialSection = parseSettingsSection(resolvedSearchParams.section);

  return (
    <AppShell
      currentYear={defaultYear}
      currentMonth={currentMonth}
      view="settings"
      years={years.length > 0 ? years : [defaultYear]}
      user={user}
    >
      <div className="mx-auto max-w-4xl py-6">
        <SettingsForm userId={user.id} initialSection={initialSection} />
      </div>
    </AppShell>
  );
}

import { notFound } from "next/navigation";
import { redirect } from "@/i18n/routing";
import { YearWrappedClient } from "@/components/wrapped/wrapped-story-shell";
import { getAnnualKpiComparisonContextForUser } from "@/lib/server/annual-comparisons";
import { requireSessionUser } from "@/lib/server/session";
import { getYearData } from "@/lib/server/year-data";
import { computeYearWrapped } from "@/lib/wrapped";
import { buildYearSummaryHref } from "@/lib/year-routes";

export default async function YearWrappedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; year: string }>;
  searchParams: Promise<{ auto?: string | string[] }>;
}) {
  const { locale, year: yearStr } = await params;
  if (!/^\d+$/.test(yearStr)) notFound();
  const year = Number.parseInt(yearStr, 10);
  if (Number.isNaN(year)) notFound();

  const user = await requireSessionUser();
  const [yearData, comparisonContext] = await Promise.all([
    getYearData(user.id, year),
    getAnnualKpiComparisonContextForUser(user.id, year),
  ]);

  if (!yearData) notFound();

  const now = new Date();
  const calendarYear = now.getFullYear();
  const calendarMonth = now.getMonth() + 1;

  if (year >= calendarYear) {
    redirect({ href: buildYearSummaryHref(undefined, year), locale });
  }

  const { auto } = await searchParams;
  const isAutoEntry = Array.isArray(auto) ? auto.includes("1") : auto === "1";
  const { years, comparison } = comparisonContext;
  const wrapped = computeYearWrapped(yearData, comparison);

  return (
    <YearWrappedClient
      data={wrapped}
      currentYear={calendarYear}
      currentMonth={calendarMonth}
      hasCurrentYear={years.includes(calendarYear)}
      isAutoEntry={isAutoEntry}
    />
  );
}

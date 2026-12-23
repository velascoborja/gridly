"use client";

import { useLocale, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { additionalMonthlyInvestment } from "@/lib/calculations";
import { formatCurrency, formatMonthName } from "@/lib/utils";
import type { MonthData } from "@/lib/types";

interface Props {
  months: MonthData[];
  year: number;
}

interface InvestmentBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  segment: "programmed" | "additional";
  payload?: {
    programada?: number;
    adicional?: number;
    isCurrentMonth?: boolean;
  };
}

interface CurrentMonthAxisTickProps {
  x?: string | number;
  y?: string | number;
  payload?: {
    value?: string;
  };
  currentMonthName?: string;
}

function InvestmentBarShape({ x, y, width, height, fill, segment, payload }: InvestmentBarShapeProps) {
  if (x === undefined || y === undefined || width === undefined || height === undefined) return null;

  const normalizedY = height < 0 ? y + height : y;
  const normalizedHeight = Math.abs(height);
  if (normalizedHeight === 0) return null;

  const programada = payload?.programada ?? 0;
  const adicional = payload?.adicional ?? 0;
  const hasSameSignAdditional =
    adicional !== 0 && ((programada >= 0 && adicional > 0) || (programada < 0 && adicional < 0));
  const roundOuterEdge = segment === "additional" || !hasSameSignAdditional;
  const radius = roundOuterEdge ? 3 : 0;
  const barFill = fill ?? (segment === "additional" ? "var(--color-chart-2)" : "var(--color-primary)");

  if (!payload?.isCurrentMonth) {
    return <rect x={x} y={normalizedY} width={width} height={normalizedHeight} rx={radius} ry={radius} fill={barFill} />;
  }

  return (
    <g>
      <rect
        x={x - 3}
        y={normalizedY - 3}
        width={width + 6}
        height={normalizedHeight + 6}
        rx={radius + 2}
        ry={radius + 2}
        fill="var(--color-primary)"
        opacity={0.18}
      />
      <rect
        x={x}
        y={normalizedY}
        width={width}
        height={normalizedHeight}
        rx={radius}
        ry={radius}
        fill={barFill}
        stroke="var(--color-primary)"
        strokeWidth={1.5}
      />
    </g>
  );
}

function CurrentMonthAxisTick({ x, y, payload, currentMonthName }: CurrentMonthAxisTickProps) {
  if (x === undefined || y === undefined || !payload?.value) return null;

  const isCurrentMonth = payload.value === currentMonthName;

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill={isCurrentMonth ? "var(--color-primary)" : "currentColor"}
        fontSize={11}
        fontWeight={isCurrentMonth ? 600 : 400}
      >
        {payload.value}
      </text>
      {isCurrentMonth ? <circle cx={0} cy={20} r={2.5} fill="var(--color-primary)" /> : null}
    </g>
  );
}

export function isCurrentInvestmentChartMonth(year: number, month: number, now = new Date()) {
  return year === now.getFullYear() && month === now.getMonth() + 1;
}

export function InvestmentChart({ months, year }: Props) {
  const t = useTranslations("Annual.charts");
  const locale = useLocale();
  const now = new Date();

  const data = months.map((m) => {
    const programada = m.investment;
    const adicional = additionalMonthlyInvestment(m);
    return {
      name: formatMonthName(m.month, locale, "short"),
      programada,
      adicional,
      total: programada + adicional,
      isCurrentMonth: isCurrentInvestmentChartMonth(year, m.month, now),
    };
  });

  const hasInvestment = data.some((d) => d.total !== 0);
  const hasAdditionalInvestment = data.some((d) => d.adicional !== 0);
  const currentMonthName = data.find((d) => d.isCurrentMonth)?.name;
  const formatAxisValue = (v: number) => {
    if (v === 0) return "0";
    if (Math.abs(v) < 1000) return v.toLocaleString(locale, { maximumFractionDigits: 0 });
    return `${(v / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })}k`;
  };

  return (
    <Card className="border-border/70 bg-card/90 shadow-sm">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle>{t("investmentTitle")}</CardTitle>
        <p className="text-sm leading-5 text-muted-foreground">{t("investmentDescription")}</p>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
          {!hasInvestment ? (
            <div className="flex h-[240px] items-center justify-center px-4 text-center text-sm text-muted-foreground">
              {t("investmentEmptyState")}
            </div>
          ) : (
            <div className="h-[240px] min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <BarChart data={data} stackOffset="sign" margin={{ top: 10, right: 8, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/80" />
                  <XAxis
                    dataKey="name"
                    height={34}
                    tick={(props) => <CurrentMonthAxisTick {...props} currentMonthName={currentMonthName} />}
                  />
                  <YAxis
                    tickFormatter={formatAxisValue}
                    tick={{ fontSize: 11 }}
                    width={40}
                  />
                  <Tooltip
                    formatter={(v) => formatCurrency(Number(v), locale)}
                    labelFormatter={(label, payload) => {
                      const entry = payload?.[0]?.payload as
                        | { isCurrentMonth?: boolean; programada?: number; adicional?: number; total?: number }
                        | undefined;
                      const parts = [String(label)];
                      if (entry?.isCurrentMonth) parts.push(t("currentMonthLabel"));
                      if (entry && entry.programada !== 0 && entry.adicional !== 0 && entry.total !== undefined) {
                        parts.push(t("investmentTotalTooltip", { amount: formatCurrency(entry.total, locale) }));
                      }
                      return parts.join(" · ");
                    }}
                    labelClassName="font-medium"
                  />
                  {hasAdditionalInvestment ? <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} /> : null}
                  <Bar
                    stackId="investment"
                    name={t("programmedInvestmentLabel")}
                    dataKey="programada"
                    fill="var(--color-primary)"
                    shape={<InvestmentBarShape segment="programmed" />}
                  />
                  {hasAdditionalInvestment ? (
                    <Bar
                      stackId="investment"
                      name={t("additionalInvestmentLabel")}
                      dataKey="adicional"
                      fill="var(--color-chart-2)"
                      shape={<InvestmentBarShape segment="additional" />}
                    />
                  ) : null}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

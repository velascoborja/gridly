"use client";

import { useTranslations, useLocale } from "next-intl";
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import { calculateSavingsRate, formatSavingsRate } from "@/lib/annual-savings-rate";
import { calculateInvestmentRate } from "@/lib/annual-investment-rate";
import { totalMonthlyInvestment } from "@/lib/calculations";
import { alignedZeroScales } from "@/lib/dual-axis-ticks";
import type { MonthData } from "@/lib/types";

interface Props {
  months: MonthData[];
  year: number;
  className?: string;
}

interface SavingsBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: {
    ahorro?: number;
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
  negativeMonthNames: ReadonlySet<string>;
}

function SavingsBarShape({ x, y, width, height, fill, payload }: SavingsBarShapeProps) {
  if (x === undefined || y === undefined || width === undefined || height === undefined) return null;

  const radius = 3;
  const barFill = payload?.ahorro !== undefined
    ? payload.ahorro < 0
      ? "var(--color-destructive)"
      : "hsl(142 76% 36%)"
    : fill ?? "var(--color-primary)";
  const normalizedY = height < 0 ? y + height : y;
  const normalizedHeight = Math.abs(height);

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
        opacity={0.1}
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
        strokeWidth={2}
      />
    </g>
  );
}

function CurrentMonthAxisTick({ x, y, payload, currentMonthName, negativeMonthNames }: CurrentMonthAxisTickProps) {
  if (x === undefined || y === undefined || !payload?.value) return null;

  const isCurrentMonth = payload.value === currentMonthName;
  const isNegativeMonth = negativeMonthNames.has(payload.value);

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill={isNegativeMonth ? "var(--color-destructive)" : isCurrentMonth ? "var(--color-primary)" : "currentColor"}
        fontSize={11}
        fontWeight={isCurrentMonth ? 600 : 400}
      >
        {payload.value}
      </text>
      {isCurrentMonth ? <circle cx={0} cy={20} r={2.5} fill="var(--color-primary)" /> : null}
    </g>
  );
}

export function isCurrentSavingsChartMonth(year: number, month: number, now = new Date()) {
  return year === now.getFullYear() && month === now.getMonth() + 1;
}

export function SavingsChart({ months, year, className }: Props) {
  const t = useTranslations("Annual.charts");
  const locale = useLocale();
  const now = new Date();

  const data = months.map((m) => ({
    name: formatMonthName(m.month, locale, "short"),
    ahorro: m.savings,
    savingsRate: calculateSavingsRate(m.savings, m.totalIncome),
    investmentRate: calculateInvestmentRate(totalMonthlyInvestment(m), m.totalIncome),
    isCurrentMonth: isCurrentSavingsChartMonth(year, m.month, now),
  }));
  const currentMonthName = data.find((m) => m.isCurrentMonth)?.name;
  const negativeMonthNames = new Set(data.filter((m) => m.ahorro < 0).map((m) => m.name));
  const axes = alignedZeroScales(
    data.map((m) => m.ahorro),
    data.flatMap((m) => [m.savingsRate, m.investmentRate]),
    { left: 500, right: 0.1 },
  );
  const formatThousands = (v: number) =>
    v === 0 ? "0" : `${(v / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })}k`;

  return (
    <Card className={cn("border-border/70 bg-card/90 shadow-sm", className)}>
      <CardHeader className="space-y-1 pb-2">
        <CardTitle>{t("savingsTitle")}</CardTitle>
        <p className="text-sm leading-5 text-muted-foreground">{t("savingsDescription")}</p>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
          <div className="h-[240px] min-w-0 overflow-hidden sm:h-[270px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <ComposedChart data={data} margin={{ top: 6, right: 8, bottom: 4, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/80" />
                <XAxis
                  dataKey="name"
                  height={34}
                  tick={(props) => (
                    <CurrentMonthAxisTick
                      {...props}
                      currentMonthName={currentMonthName}
                      negativeMonthNames={negativeMonthNames}
                    />
                  )}
                />
                <YAxis
                  yAxisId="left"
                  domain={axes.left.domain}
                  ticks={axes.left.ticks}
                  tickFormatter={formatThousands}
                  tick={{ fontSize: 11 }}
                  width={40}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={axes.right.domain}
                  ticks={axes.right.ticks}
                  tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
                  tick={{ fontSize: 11 }}
                  width={36}
                />
                <Tooltip
                  formatter={(v, _name, item) =>
                    item.dataKey === "savingsRate" || item.dataKey === "investmentRate"
                      ? formatSavingsRate(Number(v), locale)
                      : formatCurrency(Number(v), locale)
                  }
                  labelFormatter={(label, payload) => {
                    const entry = payload?.[0]?.payload as { isCurrentMonth?: boolean } | undefined;
                    return entry?.isCurrentMonth ? `${label} · ${t("currentMonthLabel")}` : label;
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar
                  yAxisId="left"
                  name={t("savingsLabel")}
                  dataKey="ahorro"
                  fill="hsl(142 76% 36%)"
                  maxBarSize={32}
                  radius={[3, 3, 0, 0]}
                  shape={<SavingsBarShape />}
                />
                <Line
                  yAxisId="right"
                  name={t("savingsRateLabel")}
                  type="monotone"
                  dataKey="savingsRate"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  stroke="var(--color-chart-3)"
                  connectNulls={false}
                />
                <Line
                  yAxisId="right"
                  name={t("investmentRateLabel")}
                  type="monotone"
                  dataKey="investmentRate"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  stroke="var(--color-chart-2)"
                  strokeDasharray="5 3"
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

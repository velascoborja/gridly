import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { MonthTemporalContext } from "@/lib/fixed-expense-plan";

interface Props {
  children: ReactNode;
  temporalContext?: MonthTemporalContext;
}

export function FixedPlanPanel({ children, temporalContext = "current" }: Props) {
  return (
    <section
      data-temporal-context={temporalContext}
      className={cn(
        "overflow-hidden rounded-lg border text-sm text-card-foreground",
        temporalContext === "past"
          ? "border-month-past/20 bg-month-past/[0.04]"
          : temporalContext === "future"
            ? "border-dashed border-month-future/35 bg-month-future/[0.03]"
            : "border-primary/20 bg-linear-to-br from-primary/10 via-primary/5 to-primary/[0.02]"
      )}
    >
      <div
        className={cn(
          "grid divide-y md:grid-cols-2 md:divide-x md:divide-y-0",
          temporalContext === "past"
            ? "divide-month-past/15"
            : temporalContext === "future"
              ? "divide-month-future/15"
              : "divide-primary/15"
        )}
      >
        {children}
      </div>
    </section>
  );
}

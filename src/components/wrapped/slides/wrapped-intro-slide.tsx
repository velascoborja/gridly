"use client";

import type { CSSProperties } from "react";
import { ArrowRight, CalendarDays, Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { YearWrappedData } from "@/lib/wrapped";
import { useCountUp } from "../use-count-up";

interface Props {
  data: YearWrappedData;
  onStart: () => void;
}

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

export function WrappedIntroSlide({ data, onStart }: Props) {
  const t = useTranslations("Wrapped.intro");
  const animatedMonths = Math.round(useCountUp(data.activeMonthsCount, 650));
  const animatedEntries = Math.round(useCountUp(data.totalAdditionalEntriesCount, 760));

  return (
    <div className="flex flex-col items-start justify-center gap-7 py-2 sm:gap-8">
      <div
        style={delay(40)}
        className="animate-wrapped-stagger inline-flex items-center gap-2 rounded-full border border-hero-border bg-hero-control/10 px-3.5 py-1.5 text-xs font-medium text-hero-accent"
      >
        <CalendarDays className="size-3.5" aria-hidden="true" />
        <span>{t("badge", { year: data.year })}</span>
      </div>

      <div className="space-y-4">
        <p
          style={delay(110)}
          className="animate-wrapped-stagger text-6xl font-light leading-none tracking-[-0.04em] text-hero-foreground finance-number sm:text-8xl"
        >
          {data.year}
        </p>
        <h1
          style={delay(190)}
          className="animate-wrapped-stagger max-w-lg text-3xl font-light leading-tight tracking-[-0.04em] text-hero-foreground sm:text-4xl"
        >
          {t("title")}
        </h1>
        <p
          style={delay(260)}
          className="animate-wrapped-stagger max-w-md text-sm leading-6 text-hero-muted-foreground sm:text-base"
        >
          {t("subtitle")}
        </p>
      </div>

      <div
        style={delay(340)}
        className="animate-wrapped-stagger grid w-full grid-cols-2 gap-3"
      >
        <div className="surface-wrapped-card rounded-lg p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-hero-muted-foreground">
            <CalendarDays className="size-3.5 text-hero-accent" aria-hidden="true" />
            <span>{t("activeMonthsLabel")}</span>
          </div>
          <p className="mt-2 text-3xl font-light tracking-[-0.04em] text-hero-foreground finance-number">
            {animatedMonths}
            <span className="text-base text-hero-muted-foreground"> / 12</span>
          </p>
        </div>

        <div className="surface-wrapped-card rounded-lg p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-hero-muted-foreground">
            <Layers className="size-3.5 text-hero-positive" aria-hidden="true" />
            <span>{t("movementsLabel")}</span>
          </div>
          <p className="mt-2 text-3xl font-light tracking-[-0.04em] text-hero-foreground finance-number">
            {animatedEntries}
          </p>
        </div>
      </div>

      <div style={delay(430)} className="animate-wrapped-stagger w-full sm:w-auto">
        <Button
          size="lg"
          onClick={onStart}
          className="h-11 w-full gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground shadow-hero-current hover:bg-primary/90 sm:w-auto"
        >
          <span>{t("startButton")}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

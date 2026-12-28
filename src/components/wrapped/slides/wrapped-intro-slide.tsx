"use client";

import type { CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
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
  const animatedMonths = Math.round(useCountUp(data.activeMonthsCount, 520));
  const animatedEntries = Math.round(useCountUp(data.totalAdditionalEntriesCount, 620));

  return (
    <div className="flex flex-col items-start justify-center gap-8 py-2">
      <div className="w-full space-y-5">
        <p
          style={delay(0)}
          className="animate-wrapped-stagger text-[clamp(4.5rem,18vw,8.25rem)] font-light leading-[0.88] tracking-[-0.045em] text-hero-foreground finance-number"
        >
          {data.year}
        </p>

        <div className="h-px w-full bg-hero-border" />

        <div style={delay(90)} className="animate-wrapped-stagger space-y-3">
          <h1 className="max-w-lg text-3xl font-light leading-[1.08] tracking-[-0.035em] text-hero-foreground sm:text-4xl">
            {t("title")}
          </h1>
          <p className="max-w-[48ch] text-sm leading-6 text-hero-muted-foreground sm:text-base">
            {t("subtitle")}
          </p>
        </div>
      </div>

      {/* Editorial open ledger row separated by hairlines (zero glass boxes) */}
      <div
        style={delay(160)}
        className="animate-wrapped-stagger grid w-full grid-cols-2 divide-x divide-hero-border border-y border-hero-border py-5"
      >
        <div className="pr-4 sm:pr-6">
          <p className="text-xs font-medium text-hero-muted-foreground">
            {t("activeMonthsLabel")}
          </p>
          <p className="mt-1.5 text-3xl font-light tracking-[-0.035em] text-hero-foreground finance-number sm:text-4xl">
            {animatedMonths}
            <span className="text-base text-hero-muted-foreground"> / 12</span>
          </p>
        </div>

        <div className="pl-4 sm:pl-6">
          <p className="text-xs font-medium text-hero-muted-foreground">
            {t("movementsLabel")}
          </p>
          <p className="mt-1.5 text-3xl font-light tracking-[-0.035em] text-hero-foreground finance-number sm:text-4xl">
            {animatedEntries}
          </p>
        </div>
      </div>

      <div style={delay(220)} className="animate-wrapped-stagger w-full sm:w-auto">
        <Button
          size="lg"
          onClick={onStart}
          className="h-11 w-full gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground hover:bg-primary/90 sm:w-auto"
        >
          <span>{t("startButton")}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

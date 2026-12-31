import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { BotMessageSquare, CheckCircle2, FileUp, Info, Send, Terminal } from "lucide-react";
import { Link } from "@/i18n/routing";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getDemoHref } from "@/lib/demo/demo-year";
import {
  getLandingAiWritePreview,
  getLandingEvolutionPreview,
  getLandingReconciliationPreview,
  getLandingYearPreview,
} from "@/lib/landing-preview-data";
import { cn } from "@/lib/utils";
import { LandingAiChannels } from "./landing-ai-channels";
import { LandingAnnualEvolution } from "./landing-annual-evolution";
import { LandingHeroPreview } from "./landing-hero-preview";
import { LandingMonthlySection } from "./landing-monthly-section";

interface PublicHeroProps {
  accountDeleted?: boolean;
  authError?: boolean;
}

function LanguageSwitch({ currentLocale, ariaLabel }: { currentLocale: string; ariaLabel: string }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-md border border-border bg-card p-0.5 text-xs"
    >
      <Link
        href="/"
        locale="es"
        aria-current={currentLocale === "es" ? "page" : undefined}
        className={cn(
          "rounded-sm px-2 py-1 font-medium transition-colors",
          currentLocale === "es"
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        ES
      </Link>
      <Link
        href="/"
        locale="en"
        aria-current={currentLocale === "en" ? "page" : undefined}
        className={cn(
          "rounded-sm px-2 py-1 font-medium transition-colors",
          currentLocale === "en"
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        EN
      </Link>
    </div>
  );
}

export function PublicHero({ accountDeleted = false, authError = false }: PublicHeroProps) {
  const t = useTranslations("Landing");
  const locale = useLocale();
  const demoHref = getDemoHref();

  const yearPreview = getLandingYearPreview();
  const aiPreview = getLandingAiWritePreview(yearPreview);
  const reconciliationPreview = getLandingReconciliationPreview(yearPreview);
  const evolutionPreview = getLandingEvolutionPreview(yearPreview);

  const heroChannels = [
    {
      key: "web",
      icon: BotMessageSquare,
      label: t("heroChannels.web"),
      meta: t("heroChannels.webMeta"),
    },
    {
      key: "statements",
      icon: FileUp,
      label: t("heroChannels.statements"),
      meta: t("heroChannels.statementsMeta"),
    },
    {
      key: "telegram",
      icon: Send,
      label: t("heroChannels.telegram"),
      meta: t("heroChannels.telegramMeta"),
    },
    {
      key: "mcp",
      icon: Terminal,
      label: t("heroChannels.mcp"),
      meta: t("heroChannels.mcpMeta"),
    },
  ];

  const trustItems = [
    { key: "noBank", title: t("trust.noBank.title"), description: t("trust.noBank.description") },
    { key: "security", title: t("trust.security.title"), description: t("trust.security.description") },
    { key: "speed", title: t("trust.speed.title"), description: t("trust.speed.description") },
    { key: "ownership", title: t("trust.ownership.title"), description: t("trust.ownership.description") },
  ];

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 app-header-surface">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="group inline-flex shrink-0 items-center gap-2">
            <Image
              src="/gridly-wordmark.svg"
              alt="Gridly"
              width={216}
              height={64}
              className="h-9 w-[122px] sm:h-10 sm:w-[135px]"
              priority
            />
            {process.env.NODE_ENV === "development" && (
              <Badge variant="default" className="pointer-events-none">
                DEV
              </Badge>
            )}
          </Link>

          <nav aria-label={t("nav.ariaLabel")} className="hidden items-center gap-7 text-sm text-muted-foreground lg:flex">
            <a href="#ai-channels" className="font-medium text-foreground transition-colors hover:text-primary">
              {t("nav.ai")}
            </a>
            <a href="#monthly" className="transition-colors hover:text-foreground">
              {t("nav.monthly")}
            </a>
            <a href="#evolution" className="transition-colors hover:text-foreground">
              {t("nav.evolution")}
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitch currentLocale={locale} ariaLabel={t("nav.languageLabel")} />
            <Link
              href={demoHref}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 rounded-md border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
              )}
            >
              {t("demoCta")}
            </Link>
          </div>
        </div>
      </header>

      {(accountDeleted || authError) ? (
        <div className="mx-auto w-full max-w-7xl space-y-3 px-4 pt-5 sm:px-6 lg:px-8">
          {accountDeleted ? (
            <div className="flex max-w-2xl items-start gap-3 rounded-md border border-financial-positive/35 bg-financial-positive/10 px-4 py-3 text-financial-positive">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium">{t("accountDeletedTitle")}</p>
                <p className="text-sm leading-6 text-financial-positive/85">{t("accountDeletedDescription")}</p>
              </div>
            </div>
          ) : null}

          {authError ? (
            <div className="flex max-w-2xl items-start gap-3 rounded-md border border-primary/30 bg-card px-4 py-3 text-primary">
              <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">{t("authErrorTitle")}</p>
                <p className="text-sm leading-6 text-muted-foreground">{t("authErrorDescription")}</p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <main>
        {/* 1. Asymmetric Hero on clean architectural paper */}
        <section className="mx-auto w-full max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8 lg:pb-22 lg:pt-14">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(24rem,1.08fr)] lg:items-center lg:gap-12">
            <div className="min-w-0 space-y-6">
              <div className="max-w-xl space-y-4">
                <h1 className="text-4xl font-light leading-[1.06] tracking-[-0.04em] text-foreground sm:text-5xl">
                  {t("heroTitle")}
                </h1>
                <p className="max-w-[56ch] text-base font-normal leading-7 text-muted-foreground sm:text-lg">
                  {t("heroDescription")}
                </p>
              </div>

              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <GoogleSignInButton
                  className="w-full sm:w-auto"
                  buttonClassName="w-full justify-center sm:w-auto"
                />
                <Link
                  href={demoHref}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-10 w-full justify-center rounded-md border-border bg-card px-5 text-sm font-medium text-foreground hover:bg-muted sm:w-auto"
                  )}
                >
                  {t("heroDemoCta")}
                </Link>
              </div>

              {/* Connected AI channels strip right above the fold */}
              <div className="grid grid-cols-1 gap-2.5 border-t border-border/70 pt-5 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-3">
                {heroChannels.map((channel) => {
                  const Icon = channel.icon;
                  return (
                    <a
                      key={channel.key}
                      href="#ai-channels"
                      className="group flex items-start gap-2.5 rounded-md py-1 transition-colors hover:text-primary"
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-foreground transition-colors group-hover:text-primary">
                          {channel.label}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {channel.meta}
                        </span>
                      </span>
                    </a>
                  );
                })}
              </div>

              <p className="max-w-lg text-xs leading-5 text-muted-foreground">
                {t("heroNotes")}
              </p>
            </div>

            <LandingHeroPreview yearPreview={yearPreview} />
          </div>
        </section>

        {/* 2. Flagship Centerpiece: AI Assistant, Telegram Bot & Remote MCP — deep matte navy band */}
        <section
          id="ai-channels"
          className="scroll-mt-20 border-y border-hero-border bg-wrapped-bg py-16 text-hero-foreground sm:py-22 lg:py-26"
        >
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <LandingAiChannels aiPreview={aiPreview} />
          </div>
        </section>

        {/* 3. Monthly Workspace & End-of-Month Reconciliation — open ledger + card */}
        <section id="monthly" className="scroll-mt-20 mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <LandingMonthlySection
            yearPreview={yearPreview}
            reconciliation={reconciliationPreview}
          />
        </section>

        {/* 4. Annual Summary & Multi-Year Evolution — quiet tonal band */}
        <section id="evolution" className="scroll-mt-20 border-t border-border/70 bg-muted/30 py-16 sm:py-20 lg:py-24">
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <LandingAnnualEvolution
              yearPreview={yearPreview}
              evolutionPreview={evolutionPreview}
            />
          </div>
        </section>

        {/* 5. Trust Facts & Clean Architectural Closing Band */}
        <section className="mx-auto w-full max-w-7xl space-y-12 px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid gap-8 border-t border-border/70 pt-10 sm:grid-cols-2 lg:grid-cols-4">
            {trustItems.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <h3 className="text-sm font-medium text-foreground">{item.title}</h3>
                <p className="text-sm leading-6 text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-6 rounded-lg border border-border bg-card p-7 shadow-sm sm:p-10 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-light tracking-[-0.035em] text-foreground sm:text-3xl">
                {t("closing.title")}
              </h2>
              <p className="text-sm leading-6 text-muted-foreground sm:text-base">
                {t("closing.description")}
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <GoogleSignInButton
                className="w-full sm:w-auto"
                buttonClassName="w-full justify-center sm:w-auto"
              />
              <Link
                href={demoHref}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-10 w-full justify-center rounded-md border-border bg-background px-5 text-sm font-medium text-foreground hover:bg-muted sm:w-auto"
                )}
              >
                {t("demoCta")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 border-t border-border/70 px-4 py-8 text-xs text-muted-foreground sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-5">
          <span>{t("footer.copyright", { year: new Date().getFullYear() })}</span>
          <Link href="/privacy" className="transition-colors hover:text-foreground">
            {t("footer.privacy")}
          </Link>
          <Link href="/terms" className="transition-colors hover:text-foreground">
            {t("footer.terms")}
          </Link>
        </div>
        <LanguageSwitch currentLocale={locale} ariaLabel={t("nav.languageLabel")} />
      </footer>
    </div>
  );
}

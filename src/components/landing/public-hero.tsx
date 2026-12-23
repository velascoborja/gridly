import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { CheckCircle2, Info } from "lucide-react";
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
      className="inline-flex items-center rounded-md border border-border/70 bg-card/80 p-0.5 text-xs"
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

  const trustItems = [
    { key: "noBank", title: t("trust.noBank.title"), description: t("trust.noBank.description") },
    { key: "security", title: t("trust.security.title"), description: t("trust.security.description") },
    { key: "speed", title: t("trust.speed.title"), description: t("trust.speed.description") },
    { key: "ownership", title: t("trust.ownership.title"), description: t("trust.ownership.description") },
  ];

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[36rem] landing-atmosphere" />

      <header className="sticky top-0 z-40 app-header-surface">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="group inline-flex shrink-0 items-center gap-2">
            <Image
              src="/gridly-wordmark.svg"
              alt="Gridly"
              width={216}
              height={64}
              className="h-9 w-[122px] transition-transform duration-200 group-hover:-translate-y-0.5 sm:h-10 sm:w-[135px]"
              priority
            />
            {process.env.NODE_ENV === "development" && (
              <Badge variant="default" className="pointer-events-none">
                DEV
              </Badge>
            )}
          </Link>

          <nav aria-label={t("nav.ariaLabel")} className="hidden items-center gap-6 text-sm text-muted-foreground lg:flex">
            <a href="#ai-channels" className="transition-colors hover:text-foreground">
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
                "rounded-md border-primary/30 bg-card/90 px-3 text-primary hover:bg-primary/[0.06] hover:text-primary"
              )}
            >
              {t("demoCta")}
            </Link>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto w-full max-w-7xl space-y-3 px-4 pt-4 sm:px-6 lg:px-8">
        {accountDeleted ? (
          <div className="flex max-w-2xl items-start gap-3 rounded-md border border-financial-positive/40 bg-financial-positive/15 px-4 py-3 text-financial-positive shadow-sm">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
            <div className="space-y-1">
              <p className="text-sm font-medium">{t("accountDeletedTitle")}</p>
              <p className="text-sm leading-6 text-financial-positive/85">{t("accountDeletedDescription")}</p>
            </div>
          </div>
        ) : null}

        {authError ? (
          <div className="flex max-w-2xl items-start gap-3 rounded-md border border-primary/35 bg-card/90 px-4 py-3 text-primary shadow-sm">
            <Info className="mt-0.5 size-5 shrink-0" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">{t("authErrorTitle")}</p>
              <p className="text-sm leading-6 text-muted-foreground">{t("authErrorDescription")}</p>
            </div>
          </div>
        ) : null}
      </div>

      <main className="relative z-10 mx-auto w-full max-w-7xl space-y-20 px-4 pb-16 pt-8 sm:px-6 lg:space-y-28 lg:px-8 lg:pb-24 lg:pt-14">
        {/* 1. Asymmetric Hero */}
        <section className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(24rem,1.08fr)] lg:items-center">
          <div className="min-w-0 space-y-7">
            <div className="max-w-2xl space-y-5">
              <h1 className="text-4xl font-light leading-[1.04] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-6xl">
                {t("heroTitle")}
              </h1>
              <p className="max-w-xl text-base font-light leading-7 text-muted-foreground sm:text-lg">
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
                  "h-10 w-full justify-center rounded-md border-primary/30 bg-card/90 px-5 text-base font-normal text-primary shadow-sm hover:bg-primary/[0.05] hover:text-primary sm:w-auto"
                )}
              >
                {t("heroDemoCta")}
              </Link>
            </div>

            <p className="text-xs leading-5 text-muted-foreground">
              {t("heroNotes")}
            </p>
          </div>

          <LandingHeroPreview yearPreview={yearPreview} />
        </section>

        {/* 2. AI Assistant, Telegram & MCP */}
        <LandingAiChannels aiPreview={aiPreview} />

        {/* 3. Monthly Workspace & End-of-Month Reconciliation */}
        <LandingMonthlySection
          yearPreview={yearPreview}
          reconciliation={reconciliationPreview}
        />

        {/* 4. Annual Summary & Multi-Year Evolution */}
        <LandingAnnualEvolution
          yearPreview={yearPreview}
          evolutionPreview={evolutionPreview}
        />

        {/* 5. Privacy, Craftsmanship & Calm Closing CTA */}
        <section className="space-y-12">
          <div className="grid gap-8 border-y border-border/70 py-8 sm:grid-cols-2 lg:grid-cols-4">
            {trustItems.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <h3 className="text-sm font-medium text-foreground">{item.title}</h3>
                <p className="text-sm font-light leading-6 text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-6 rounded-lg border border-primary/20 bg-linear-to-b from-primary/[0.06] to-card p-6 shadow-sm sm:p-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-light tracking-[-0.04em] text-foreground sm:text-3xl">
                {t("closing.title")}
              </h2>
              <p className="text-sm font-light leading-6 text-muted-foreground sm:text-base">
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
                  "h-10 w-full justify-center rounded-md border-primary/30 bg-card/90 px-5 text-base font-normal text-primary shadow-sm hover:bg-primary/[0.05] hover:text-primary sm:w-auto"
                )}
              >
                {t("demoCta")}
              </Link>
            </div>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-8 text-xs font-light text-muted-foreground">
          <div className="flex flex-wrap items-center gap-4">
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
      </main>
    </div>
  );
}

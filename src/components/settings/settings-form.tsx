"use client";

import { useTranslations, useLocale } from "next-intl";
import { useRouter, usePathname, routing } from "@/i18n/routing";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  AlertCircle,
  Globe,
  HelpCircle,
  Plug,
  SlidersHorizontal,
  Tag,
  Trash2,
} from "lucide-react";
import { ShortcutsCard } from "./shortcuts-card";
import { TagManagerCard } from "./tag-manager-card";
import { HelpCard } from "./help-card";
import { AiAssistantUsageCard } from "./ai-assistant-usage-card";
import { McpTokensCard } from "./mcp-tokens-card";
import { SecurityPasskeysCard } from "./security-passkeys-card";
import { TelegramCard } from "./telegram-card";
import { PasskeyClientError, fetchWithStepUp } from "@/lib/client/passkey-client";
import {
  clearExpectedEntriesStorage,
  getUserExpectedEntriesNamespace,
} from "@/lib/expected-entries-storage";
import {
  DEFAULT_SETTINGS_SECTION,
  SETTINGS_SECTION_IDS,
  buildSettingsSectionUrl,
  parseSettingsSectionFromSearch,
  type SettingsSectionId,
} from "@/lib/settings-sections";
import { cn } from "@/lib/utils";

type DeleteConfirmationStep = "impact" | "typed";

const SETTINGS_SECTIONS = [
  { id: "general", labelKey: "sections.general", Icon: SlidersHorizontal },
  { id: "tags", labelKey: "sections.tags", Icon: Tag },
  { id: "integrations", labelKey: "sections.integrations", Icon: Plug },
  { id: "help", labelKey: "sections.help", Icon: HelpCircle },
] as const satisfies ReadonlyArray<{
  id: SettingsSectionId;
  labelKey: `sections.${SettingsSectionId}`;
  Icon: typeof SlidersHorizontal;
}>;

interface Props {
  userId: string;
  initialSection?: SettingsSectionId;
}

export function SettingsForm({
  userId,
  initialSection = DEFAULT_SETTINGS_SECTION,
}: Props) {
  const t = useTranslations("Settings");
  const common = useTranslations("Common");
  const locale = useLocale();
  const languageLabels: Record<string, string> = {
    es: t("spanish"),
    en: t("english"),
  };
  const router = useRouter();
  const pathname = usePathname();
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection);
  const tabRefs = useRef<Partial<Record<SettingsSectionId, HTMLButtonElement | null>>>({});
  const [isPending, startTransition] = useTransition();
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmationStep, setDeleteConfirmationStep] =
    useState<DeleteConfirmationStep>("impact");
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const requiredDeleteConfirmation = t("deleteAccountConfirmationPhrase");
  const canConfirmAccountDeletion = deleteConfirmationText.trim() === requiredDeleteConfirmation;

  useEffect(() => {
    function syncFromLocation() {
      setActiveSection(parseSettingsSectionFromSearch(window.location.search));
    }

    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
    };
  }, []);

  useEffect(() => {
    tabRefs.current[activeSection]?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [activeSection]);

  function selectSection(nextSection: SettingsSectionId) {
    if (nextSection === activeSection) return;
    setActiveSection(nextSection);

    const nextUrl = buildSettingsSectionUrl(
      window.location.pathname,
      window.location.search,
      nextSection
    );
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.pushState(null, "", nextUrl);
    }

    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % SETTINGS_SECTION_IDS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + SETTINGS_SECTION_IDS.length) % SETTINGS_SECTION_IDS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SETTINGS_SECTION_IDS.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    const nextSection = SETTINGS_SECTION_IDS[nextIndex];
    selectSection(nextSection);
    tabRefs.current[nextSection]?.focus();
  }

  function onLanguageChange(nextLocale: string | null) {
    if (!nextLocale) return;
    if (nextLocale === locale) return;

    startTransition(async () => {
      // 1. Update DB
      try {
        const res = await fetch("/api/user/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: nextLocale }),
        });

        if (!res.ok) {
          throw new Error(`Failed to update settings: ${res.statusText}`);
        }

        console.log("Language updated in DB successfully:", nextLocale);
      } catch (err) {
        console.error("Failed to update language in DB:", err);
      }

      // 2. Change locale in client (using next-intl router)
      router.replace(pathname, { locale: nextLocale as (typeof routing.locales)[number] });
    });
  }

  async function handleDeleteAccount() {
    setDeleteError("");
    setIsDeleting(true);

    try {
      const res = await fetchWithStepUp("/api/user/settings", {
        method: "DELETE",
      });

      if (!res.ok) {
        throw new Error(`Failed to delete account: ${res.statusText}`);
      }

      try {
        clearExpectedEntriesStorage(localStorage, getUserExpectedEntriesNamespace(userId));
      } catch {
        // Storage cleanup is best-effort after the account has been deleted.
      }
      window.location.assign(`/${locale}?accountDeleted=1`);
    } catch (err) {
      if (err instanceof PasskeyClientError && err.code === "cancelled") {
        setDeleteError(t("security.cancelled"));
      } else {
        console.error("Failed to delete account:", err);
        setDeleteError(t("deleteAccountError"));
      }
      setIsDeleting(false);
    }
  }

  function handleDeleteDialogOpenChange(open: boolean) {
    if (isDeleting) return;

    setDeleteDialogOpen(open);
    if (!open) {
      setDeleteConfirmationStep("impact");
      setDeleteConfirmationText("");
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-light tracking-[-0.04em] text-foreground md:text-4xl">
          {t("title")}
        </h1>
      </header>

      <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <nav
          aria-label={t("sections.navLabel")}
          className="min-w-0 lg:sticky lg:top-[calc(var(--app-sticky-header-height,0px)+1.5rem)]"
        >
          <div
            role="tablist"
            aria-label={t("sections.navLabel")}
            className="scrollbar-hide flex gap-1 overflow-x-auto rounded-lg border border-border/60 bg-muted/40 p-1 lg:flex-col lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0"
          >
            {SETTINGS_SECTIONS.map((section, index) => {
              const isActive = activeSection === section.id;
              const Icon = section.Icon;

              return (
                <button
                  key={section.id}
                  ref={(node) => {
                    tabRefs.current[section.id] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`settings-tab-${section.id}`}
                  aria-selected={isActive}
                  aria-controls={`settings-panel-${section.id}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => selectSection(section.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 lg:w-full lg:justify-start lg:gap-2.5",
                    isActive
                      ? "bg-background text-primary shadow-sm lg:bg-primary/10 lg:text-primary lg:shadow-none"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t(section.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div
          id={`settings-panel-${activeSection}`}
          role="tabpanel"
          aria-labelledby={`settings-tab-${activeSection}`}
          className="min-w-0 space-y-6"
        >
          {activeSection === "general" && (
            <>
              <Card className="border-border/70 bg-background/85 shadow-sm">
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Globe className="size-5 text-primary" aria-hidden="true" />
                    <CardTitle>{t("language")}</CardTitle>
                  </div>
                  <CardDescription>{t("languageDescription")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="max-w-xs">
                    <Select
                      value={locale}
                      onValueChange={onLanguageChange}
                      disabled={isPending}
                    >
                      <SelectTrigger className="h-10 rounded-md border-border/70 bg-background/90 shadow-sm transition-all focus:border-primary focus:ring-primary/20">
                        <SelectValue placeholder={t("language")}>
                          {(value) => languageLabels[String(value)] ?? t("language")}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="es">{t("spanish")}</SelectItem>
                        <SelectItem value="en">{t("english")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              <SecurityPasskeysCard />

              <Card className="border-destructive/20 bg-destructive/[0.02] shadow-sm">
                <CardHeader>
                  <div className="flex items-center gap-2 text-destructive">
                    <AlertCircle className="size-5" aria-hidden="true" />
                    <CardTitle>{t("dangerZone")}</CardTitle>
                  </div>
                  <CardDescription>{t("deleteAccountConfirm")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <AlertDialog open={deleteDialogOpen} onOpenChange={handleDeleteDialogOpenChange}>
                      <AlertDialogTrigger
                        render={
                          <Button
                            variant="destructive"
                            disabled={isDeleting}
                            className="gap-2 rounded-md shadow-sm"
                          >
                            <Trash2 className="size-4" />
                            {common("deleteAccount")}
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        {deleteConfirmationStep === "impact" ? (
                          <>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("deleteAccountTitle")}</AlertDialogTitle>
                              <AlertDialogDescription>
                                {t("deleteAccountDialogDescription")}
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel disabled={isDeleting}>
                                {common("cancel")}
                              </AlertDialogCancel>
                              <AlertDialogAction
                                variant="destructive"
                                onClick={() => setDeleteConfirmationStep("typed")}
                                disabled={isDeleting}
                                className="gap-2"
                              >
                                <AlertCircle className="size-4" />
                                {t("deleteAccountContinue")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </>
                        ) : (
                          <>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("deleteAccountSecondTitle")}</AlertDialogTitle>
                              <AlertDialogDescription>
                                {t("deleteAccountSecondDescription", {
                                  phrase: requiredDeleteConfirmation,
                                })}
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <div className="space-y-2">
                              <label
                                htmlFor="delete-account-confirmation"
                                className="text-sm font-medium text-foreground"
                              >
                                {t("deleteAccountConfirmationLabel")}
                              </label>
                              <Input
                                id="delete-account-confirmation"
                                value={deleteConfirmationText}
                                onChange={(event) => setDeleteConfirmationText(event.target.value)}
                                disabled={isDeleting}
                                autoComplete="off"
                                aria-describedby="delete-account-confirmation-hint"
                              />
                              <p
                                id="delete-account-confirmation-hint"
                                className="text-xs text-muted-foreground"
                              >
                                {t("deleteAccountConfirmationHint", {
                                  phrase: requiredDeleteConfirmation,
                                })}
                              </p>
                            </div>
                            <AlertDialogFooter>
                              <AlertDialogCancel disabled={isDeleting}>
                                {common("cancel")}
                              </AlertDialogCancel>
                              <AlertDialogAction
                                variant="destructive"
                                onClick={handleDeleteAccount}
                                disabled={isDeleting || !canConfirmAccountDeletion}
                                aria-busy={isDeleting}
                                className="gap-2"
                              >
                                <Trash2 className="size-4" />
                                {isDeleting ? t("deleteAccountDeleting") : common("deleteAccount")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </>
                        )}
                      </AlertDialogContent>
                    </AlertDialog>
                    {deleteError ? (
                      <p className="text-sm text-destructive" role="alert">
                        {deleteError}
                      </p>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {activeSection === "tags" && <TagManagerCard />}

          {activeSection === "integrations" && (
            <>
              <AiAssistantUsageCard />
              <TelegramCard />
              <McpTokensCard />
            </>
          )}

          {activeSection === "help" && (
            <>
              <HelpCard />
              <ShortcutsCard />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

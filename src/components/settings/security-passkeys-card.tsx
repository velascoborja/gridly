"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  AlertCircle,
  Fingerprint,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  APP_LOCK_TIMEOUT_OPTIONS,
  MAX_PASSKEYS_PER_USER,
  PASSKEY_NAME_MAX_LENGTH,
  type AppLockTimeoutMinutes,
} from "@/lib/app-lock";
import {
  PasskeyClientError,
  fetchWithStepUp,
  isPasskeySupported,
  lockAppAndRedirect,
  notifyAppLockChanged,
  registerPasskey,
  suggestDefaultPasskeyName,
} from "@/lib/client/passkey-client";

interface PasskeyItem {
  id: number;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

interface PasskeysPayload {
  passkeys: PasskeyItem[];
  appLockEnabled: boolean;
  appLockTimeoutMinutes: number;
}

function subscribeNoop() {
  return () => {};
}

export function SecurityPasskeysCard() {
  const t = useTranslations("Settings.security");
  const common = useTranslations("Common");
  const locale = useLocale();
  const webAuthnSupported = useSyncExternalStore(
    subscribeNoop,
    () => isPasskeySupported(),
    () => true
  );

  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [timeoutMinutes, setTimeoutMinutes] = useState<number>(15);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdatingLock, setIsUpdatingLock] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isLockingNow, setIsLockingNow] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<PasskeyItem | null>(null);
  const [passkeyName, setPasskeyName] = useState("");
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const formatDate = (value: string | null) => (value ? dateFormatter.format(new Date(value)) : "");

  const timeoutLabels: Record<number, string> = {
    0: t("timeoutManual"),
    5: t("timeoutMinutes", { minutes: 5 }),
    15: t("timeoutMinutes", { minutes: 15 }),
    30: t("timeoutMinutes", { minutes: 30 }),
    60: t("timeoutMinutes", { minutes: 60 }),
  };

  const loadState = useCallback(async () => {
    try {
      const response = await fetch("/api/user/passkeys", { cache: "no-store" });
      if (!response.ok) throw new Error(`Failed to load passkeys: ${response.status}`);
      const payload = (await response.json()) as PasskeysPayload;
      setPasskeys(payload.passkeys);
      setAppLockEnabled(payload.appLockEnabled);
      setTimeoutMinutes(payload.appLockTimeoutMinutes);
    } catch (loadError) {
      console.error("Failed to load passkeys:", loadError);
      setError(t("loadError"));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  function mapClientError(err: unknown, fallback: string): string {
    if (err instanceof PasskeyClientError) {
      if (err.code === "cancelled") return t("cancelled");
      if (err.code === "unsupported") return t("unsupported");
      if (err.code === "duplicate") return t("duplicateError");
      if (err.code === "limit") return t("limitError", { max: MAX_PASSKEYS_PER_USER });
    }
    return fallback;
  }

  async function updateAppLock(patch: { enabled?: boolean; timeoutMinutes?: AppLockTimeoutMinutes }) {
    setError("");
    setStatusMessage("");
    setIsUpdatingLock(true);

    try {
      const response = await fetchWithStepUp("/api/user/app-lock", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });

      if (!response.ok) {
        throw new Error(`Failed to update app lock: ${response.status}`);
      }

      const updated = (await response.json()) as {
        appLockEnabled: boolean;
        appLockTimeoutMinutes: number;
      };
      setAppLockEnabled(updated.appLockEnabled);
      setTimeoutMinutes(updated.appLockTimeoutMinutes);
      notifyAppLockChanged({
        enabled: updated.appLockEnabled,
        timeoutMinutes: updated.appLockTimeoutMinutes,
      });
    } catch (updateError) {
      if (!(updateError instanceof PasskeyClientError && updateError.code === "cancelled")) {
        console.error("Failed to update app lock:", updateError);
      }
      setError(mapClientError(updateError, t("updateError")));
    } finally {
      setIsUpdatingLock(false);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isRegistering || !webAuthnSupported) return;

    const finalName = passkeyName.trim() || suggestDefaultPasskeyName();
    setError("");
    setStatusMessage("");
    setIsRegistering(true);

    try {
      const created = await registerPasskey(finalName);
      const wasEmpty = passkeys.length === 0;
      setPasskeys((current) => [created, ...current]);
      setPasskeyName("");

      if (wasEmpty && !appLockEnabled) {
        const enableRes = await fetch("/api/user/app-lock", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: true }),
        });
        if (enableRes.ok) {
          const updated = (await enableRes.json()) as {
            appLockEnabled: boolean;
            appLockTimeoutMinutes: number;
          };
          setAppLockEnabled(updated.appLockEnabled);
          setTimeoutMinutes(updated.appLockTimeoutMinutes);
          notifyAppLockChanged({
            enabled: updated.appLockEnabled,
            timeoutMinutes: updated.appLockTimeoutMinutes,
          });
          setStatusMessage(t("firstPasskeyEnabled"));
        } else {
          setStatusMessage(t("passkeyAdded"));
        }
      } else {
        setStatusMessage(t("passkeyAdded"));
      }
    } catch (registerError) {
      if (!(registerError instanceof PasskeyClientError && registerError.code === "cancelled")) {
        console.error("Failed to register passkey:", registerError);
      }
      setError(mapClientError(registerError, t("registerError")));
    } finally {
      setIsRegistering(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteCandidate) return;

    setError("");
    setStatusMessage("");
    setDeletingId(deleteCandidate.id);

    try {
      const response = await fetchWithStepUp(`/api/user/passkeys/${deleteCandidate.id}`, {
        method: "DELETE",
      });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Failed to delete passkey: ${response.status}`);
      }

      const payload = response.ok
        ? ((await response.json()) as { appLockDisabled?: boolean })
        : {};

      setPasskeys((current) => current.filter((item) => item.id !== deleteCandidate.id));
      if (payload.appLockDisabled) {
        setAppLockEnabled(false);
        notifyAppLockChanged({ enabled: false, timeoutMinutes });
      }
      setDeleteCandidate(null);
    } catch (deleteError) {
      if (!(deleteError instanceof PasskeyClientError && deleteError.code === "cancelled")) {
        console.error("Failed to delete passkey:", deleteError);
      }
      setError(mapClientError(deleteError, t("deleteError")));
      setDeleteCandidate(null);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleLockNow() {
    if (!appLockEnabled || isLockingNow) return;
    setIsLockingNow(true);
    await lockAppAndRedirect(locale);
  }

  const isDeletingLastPasskey =
    deleteCandidate !== null && passkeys.length === 1 && appLockEnabled;
  const canAddMore = passkeys.length < MAX_PASSKEYS_PER_USER;

  return (
    <Card className="border-border/70 bg-background/85 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
          <CardTitle>{t("title")}</CardTitle>
        </div>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {error ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {statusMessage ? (
          <div
            className="rounded-lg border border-primary/20 bg-primary/[0.03] p-3 text-sm text-foreground"
            role="status"
          >
            {statusMessage}
          </div>
        ) : null}

        {!webAuthnSupported ? (
          <p className="text-sm text-muted-foreground">{t("unsupported")}</p>
        ) : null}

        {isLoading ? (
          <div className="space-y-5" aria-busy="true" role="status">
            <span className="sr-only">{t("loading")}</span>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3.5 w-64 max-w-full" />
              </div>
              <Skeleton className="h-8 w-28" />
            </div>
            <div className="space-y-3 border-t border-border/60 pt-5">
              <Skeleton className="h-4 w-32" />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Skeleton className="h-9 w-full sm:max-w-xs" />
                <Skeleton className="h-9 w-36 shrink-0" />
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-foreground">{t("appLockLabel")}</p>
                    <Badge variant={appLockEnabled ? "secondary" : "outline"}>
                      {appLockEnabled ? t("statusEnabled") : t("statusDisabled")}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {passkeys.length === 0 ? t("appLockNeedsPasskey") : t("appLockHelp")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {appLockEnabled ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleLockNow()}
                      disabled={isLockingNow || isUpdatingLock}
                      className="gap-1.5"
                    >
                      {isLockingNow ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Lock className="size-3.5" aria-hidden="true" />
                      )}
                      {t("lockNow")}
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant={appLockEnabled ? "outline" : "default"}
                    size="sm"
                    onClick={() => void updateAppLock({ enabled: !appLockEnabled })}
                    disabled={isUpdatingLock || (!appLockEnabled && passkeys.length === 0)}
                    aria-busy={isUpdatingLock}
                  >
                    {isUpdatingLock ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : null}
                    {appLockEnabled ? t("disableLock") : t("enableLock")}
                  </Button>
                </div>
              </div>

              {passkeys.length > 0 ? (
                <div className="space-y-1.5">
                  <label htmlFor="app-lock-timeout" className="block text-sm font-medium text-foreground">
                    {t("timeoutLabel")}
                  </label>
                  <div className="max-w-xs">
                    <Select
                      value={String(timeoutMinutes)}
                      onValueChange={(value) => {
                        if (!value) return;
                        const parsed = Number.parseInt(value, 10) as AppLockTimeoutMinutes;
                        if (parsed !== timeoutMinutes) {
                          void updateAppLock({ timeoutMinutes: parsed });
                        }
                      }}
                      disabled={isUpdatingLock}
                    >
                      <SelectTrigger
                        id="app-lock-timeout"
                        className="h-10 rounded-md border-border/70 bg-background/90 shadow-sm"
                      >
                        <SelectValue placeholder={t("timeoutLabel")}>
                          {(value) => timeoutLabels[Number(value)] ?? t("timeoutLabel")}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {APP_LOCK_TIMEOUT_OPTIONS.map((option) => (
                          <SelectItem key={option} value={String(option)}>
                            {timeoutLabels[option]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-3 border-t border-border/60 pt-5">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">{t("passkeysHeading")}</p>
                <p className="text-xs text-muted-foreground">{t("recoveryNote")}</p>
              </div>

              <form onSubmit={(event) => void handleRegister(event)} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  id="passkey-name-input"
                  value={passkeyName}
                  onChange={(event) => setPasskeyName(event.target.value)}
                  placeholder={t("namePlaceholder")}
                  maxLength={PASSKEY_NAME_MAX_LENGTH}
                  disabled={isRegistering || !webAuthnSupported || !canAddMore}
                  aria-label={t("nameLabel")}
                  autoComplete="off"
                  className="sm:max-w-xs"
                />
                <Button
                  type="submit"
                  variant={passkeys.length === 0 ? "default" : "outline"}
                  disabled={isRegistering || !webAuthnSupported || !canAddMore}
                  aria-busy={isRegistering}
                  className="shrink-0 gap-1.5"
                >
                  {isRegistering ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-4" aria-hidden="true" />
                  )}
                  {isRegistering ? t("addingPasskey") : t("addPasskey")}
                </Button>
              </form>

              {passkeys.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("emptyPasskeys")}</p>
              ) : (
                <ul className="divide-y divide-border/60 border-t border-border/60">
                  {passkeys.map((passkey) => (
                    <li key={passkey.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <Fingerprint className="size-4 shrink-0 text-primary" aria-hidden="true" />
                          <p className="truncate text-sm font-medium text-foreground">{passkey.name}</p>
                          {passkey.backedUp ? (
                            <Badge variant="outline">{t("syncedBadge")}</Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t("createdOn", { date: formatDate(passkey.createdAt) })}
                          {" · "}
                          {passkey.lastUsedAt
                            ? t("lastUsed", { date: formatDate(passkey.lastUsedAt) })
                            : t("neverUsed")}
                        </p>
                      </div>

                      <Button
                        type="button"
                        size="icon-sm"
                        variant="destructive"
                        onClick={() => setDeleteCandidate(passkey)}
                        disabled={deletingId !== null}
                        aria-label={t("deletePasskeyAria", { name: passkey.name })}
                      >
                        {deletingId === passkey.id ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>

      <AlertDialog
        open={deleteCandidate !== null}
        onOpenChange={(open) => !open && deletingId === null && setDeleteCandidate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("deleteConfirmTitle", { name: deleteCandidate?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isDeletingLastPasskey ? t("deleteLastConfirmDescription") : t("deleteConfirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingId !== null}>{common("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleDeleteConfirmed()}
              disabled={deletingId !== null}
              aria-busy={deletingId !== null}
              className="gap-2"
            >
              {deletingId !== null ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-3.5" aria-hidden="true" />
              )}
              {deletingId !== null ? t("deletingPasskey") : t("deletePasskey")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2, Send, Unplug } from "lucide-react";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface TelegramStatus {
  enabled: boolean;
  linked: boolean;
  linkedAt: string | null;
  lastUsedAt: string | null;
}

/** Links the user's Telegram account to the read-only assistant bot. Hidden when the bot isn't configured. */
export function TelegramCard() {
  const t = useTranslations("Settings.telegram");
  const locale = useLocale();
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");

  const loadStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/user/telegram");
      if (!response.ok) throw new Error(`Failed to fetch Telegram status: ${response.status}`);
      const payload = (await response.json()) as TelegramStatus;
      setStatus(payload);
      if (payload.linked) setPendingUrl(null);
    } catch (loadError) {
      console.error("Failed to load Telegram status:", loadError);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // While a link is pending, refresh when the user comes back from Telegram.
  useEffect(() => {
    if (!pendingUrl) return;
    const handleFocus = () => void loadStatus();
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [pendingUrl, loadStatus]);

  if (!status?.enabled) return null;

  const linkedDate = status.linkedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(status.linkedAt))
    : "";

  async function handleConnect() {
    setError("");
    setIsConnecting(true);
    try {
      const response = await fetch("/api/user/telegram", { method: "POST" });
      if (!response.ok) throw new Error(`Failed to create Telegram link: ${response.status}`);
      const { url } = (await response.json()) as { url: string };
      setPendingUrl(url);
      // Browsers may block this after the await; the "Open Telegram" link stays as a fallback.
      window.open(url, "_blank", "noopener");
    } catch (connectError) {
      console.error("Failed to connect Telegram:", connectError);
      setError(t("error"));
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleDisconnectConfirmed() {
    setError("");
    setIsDisconnecting(true);
    try {
      const response = await fetch("/api/user/telegram", { method: "DELETE" });
      if (!response.ok) throw new Error(`Failed to disconnect Telegram: ${response.status}`);
      setStatus((current) => (current ? { ...current, linked: false, linkedAt: null, lastUsedAt: null } : current));
      setPendingUrl(null);
      setConfirmOpen(false);
    } catch (disconnectError) {
      console.error("Failed to disconnect Telegram:", disconnectError);
      setError(t("error"));
      setConfirmOpen(false);
    } finally {
      setIsDisconnecting(false);
    }
  }

  return (
    <Card className="border-border/70 bg-background/85 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Send className="size-5 text-primary" aria-hidden="true" />
          <CardTitle>{t("title")}</CardTitle>
        </div>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {error ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {status.linked ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-foreground">{t("connectedSince", { date: linkedDate })}</p>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setConfirmOpen(true)}
              disabled={isDisconnecting}
              className="gap-1.5"
            >
              <Unplug className="size-3.5" aria-hidden="true" />
              {t("disconnect")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{t("privacy")}</p>
            {pendingUrl ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground" role="status">
                  {t("pending")}
                </p>
                <a
                  href={pendingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  {t("openAgain")}
                </a>
              </div>
            ) : (
              <Button
                type="button"
                onClick={() => void handleConnect()}
                disabled={isConnecting}
                aria-busy={isConnecting}
                className="gap-2"
              >
                {isConnecting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                {t("connect")}
              </Button>
            )}
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !open && !isDisconnecting && setConfirmOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("disconnectConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("disconnectConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDisconnecting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleDisconnectConfirmed()}
              disabled={isDisconnecting}
              aria-busy={isDisconnecting}
              className="gap-2"
            >
              {isDisconnecting ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Unplug className="size-3.5" aria-hidden="true" />
              )}
              {t("disconnect")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

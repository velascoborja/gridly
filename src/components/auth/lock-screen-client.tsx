"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { AlertCircle, Fingerprint, Loader2, Lock, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/lib/server/actions/auth";
import {
  clearExpectedEntriesStorage,
  getUserExpectedEntriesNamespace,
} from "@/lib/expected-entries-storage";
import { PasskeyClientError, verifyPasskey } from "@/lib/client/passkey-client";

interface LockScreenClientProps {
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  returnPath: string;
  locale: string;
}

export function LockScreenClient({
  userId,
  userName,
  userEmail,
  returnPath,
  locale,
}: LockScreenClientProps) {
  const t = useTranslations("AppLock");
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [error, setError] = useState("");
  const [isSigningOut, startSignOut] = useTransition();

  async function handleUnlock() {
    if (isUnlocking || isSigningOut) return;
    setError("");
    setIsUnlocking(true);

    try {
      await verifyPasskey("unlock");
      window.location.assign(returnPath);
    } catch (unlockError) {
      if (unlockError instanceof PasskeyClientError) {
        if (unlockError.code === "cancelled") {
          setError(t("cancelled"));
        } else if (unlockError.code === "unsupported") {
          setError(t("unsupported"));
        } else {
          setError(t("unlockError"));
        }
      } else {
        setError(t("unlockError"));
      }
      setIsUnlocking(false);
    }
  }

  function handleSignOutRecovery() {
    if (isUnlocking || isSigningOut) return;
    startSignOut(async () => {
      await signOut();
      try {
        clearExpectedEntriesStorage(localStorage, getUserExpectedEntriesNamespace(userId));
      } catch {
        // Storage cleanup is best-effort and must not block sign-out.
      }
      window.location.assign(`/${locale}`);
    });
  }

  return (
    <div className="app-atmosphere flex min-h-dvh flex-col items-center justify-center px-4 py-10 text-foreground">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex justify-center">
          <Image
            src="/gridly-wordmark.svg"
            alt="Gridly"
            width={162}
            height={48}
            className="h-auto w-32"
            priority
          />
        </div>

        <Card className="border-border/70 bg-card/95 shadow-sm">
          <CardHeader className="items-center text-center">
            <div className="mb-1 flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Lock className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>{t("title")}</CardTitle>
            <CardDescription>
              {userEmail ? t("descriptionWithEmail", { email: userEmail }) : userName ?? t("description")}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {error ? (
              <div
                className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive"
                role="alert"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <Button
              type="button"
              onClick={() => void handleUnlock()}
              disabled={isUnlocking || isSigningOut}
              aria-busy={isUnlocking}
              className="h-10 w-full gap-2"
            >
              {isUnlocking ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Fingerprint className="size-4" aria-hidden="true" />
              )}
              {isUnlocking ? t("unlocking") : t("unlockButton")}
            </Button>

            <div className="border-t border-border/60 pt-4 text-center space-y-2.5">
              <p className="text-xs text-muted-foreground">{t("recoveryHint")}</p>
              <Button
                type="button"
                variant="outline"
                onClick={handleSignOutRecovery}
                disabled={isUnlocking || isSigningOut}
                className="w-full gap-2"
              >
                {isSigningOut ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="size-4" aria-hidden="true" />
                )}
                {t("signOutAndReenter")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

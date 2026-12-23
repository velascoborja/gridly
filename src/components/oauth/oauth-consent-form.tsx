"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { answerOAuthConsent } from "@/lib/server/actions/oauth-consent";
import { PasskeyClientError, verifyPasskey } from "@/lib/client/passkey-client";

interface OAuthConsentFormProps {
  query: string;
  clientName: string;
  redirectTarget: string;
  userEmail: string;
  requestedWrite: boolean;
}

export function OAuthConsentForm({ query, clientName, redirectTarget, userEmail, requestedWrite }: OAuthConsentFormProps) {
  const t = useTranslations("OAuth.consent");
  const tSecurity = useTranslations("Settings.security");
  const [allowWrites, setAllowWrites] = useState(requestedWrite);
  const [pending, setPending] = useState<"approve" | "deny" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function answer(approve: boolean) {
    setErrorMessage(null);
    setPending(approve ? "approve" : "deny");
    try {
      let result = await answerOAuthConsent(query, { approve, allowWrites });
      if (!result.ok && result.error === "stepUpRequired") {
        await verifyPasskey("step_up");
        result = await answerOAuthConsent(query, { approve, allowWrites });
      }
      if (!result.ok) throw new Error("Consent was rejected");
      // Navigate instead of posting a form: the CSP only allows form targets on this origin.
      window.location.assign(result.redirectTo);
    } catch (answerError) {
      if (answerError instanceof PasskeyClientError && answerError.code === "cancelled") {
        setErrorMessage(tSecurity("cancelled"));
      } else {
        console.error("Failed to answer OAuth consent:", answerError);
        setErrorMessage(t("error"));
      }
      setPending(null);
    }
  }

  return (
    <Card className="mx-auto max-w-md border-border/70 bg-background/85 shadow-sm">
      <CardHeader>
        <CardTitle>{t("title", { client: clientName })}</CardTitle>
        <CardDescription>{t("description", { client: clientName, email: userEmail })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t("readPermission")}</li>
          {allowWrites ? <li>{t("writePermission")}</li> : null}
        </ul>

        <label htmlFor="oauth-allow-writes" className="flex items-start gap-3">
          <input
            id="oauth-allow-writes"
            type="checkbox"
            checked={allowWrites}
            onChange={(event) => setAllowWrites(event.target.checked)}
            disabled={pending !== null}
            className="mt-0.5 size-4 shrink-0 rounded border-border accent-primary"
          />
          <span className="space-y-0.5">
            <span className="block text-sm font-medium text-foreground">{t("allowWrites")}</span>
            <span className="block text-sm text-muted-foreground">{t("allowWritesDescription")}</span>
          </span>
        </label>

        <p className="text-xs text-muted-foreground">{t("redirectNotice", { target: redirectTarget })}</p>

        {errorMessage ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        ) : null}
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => void answer(false)} disabled={pending !== null}>
          {pending === "deny" ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("deny")}
        </Button>
        <Button
          type="button"
          onClick={() => void answer(true)}
          disabled={pending !== null}
          aria-busy={pending === "approve"}
          className="gap-1.5"
        >
          {pending === "approve" ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("approve")}
        </Button>
      </CardFooter>
    </Card>
  );
}

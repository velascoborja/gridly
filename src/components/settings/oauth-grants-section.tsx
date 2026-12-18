"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Unplug } from "lucide-react";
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
import type { McpTokenScope } from "@/lib/mcp-tokens";

interface OAuthGrant {
  id: number;
  clientName: string;
  scope: McpTokenScope;
  createdAt: string | null;
  lastUsedAt: string | null;
}

/** Apps connected through OAuth (e.g. Gemini), listed under the MCP tokens. */
export function OAuthGrantsSection() {
  const t = useTranslations("Settings.mcp");
  const locale = useLocale();
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [revokeCandidate, setRevokeCandidate] = useState<OAuthGrant | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const formatDate = (value: string | null) => (value ? dateFormatter.format(new Date(value)) : "");

  useEffect(() => {
    let isMounted = true;

    async function loadGrants() {
      try {
        const response = await fetch("/api/user/oauth-grants");
        if (!response.ok) throw new Error(`Failed to fetch OAuth grants: ${response.status}`);
        const payload = (await response.json()) as OAuthGrant[];
        if (isMounted) setGrants(payload);
      } catch (loadError) {
        console.error("Failed to load OAuth grants:", loadError);
        if (isMounted) setError(t("connectedAppsLoadError"));
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadGrants();
    return () => {
      isMounted = false;
    };
  }, [t]);

  async function handleRevokeConfirmed() {
    if (!revokeCandidate) return;

    setError("");
    setRevokingId(revokeCandidate.id);
    try {
      const response = await fetch(`/api/user/oauth-grants/${revokeCandidate.id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Failed to revoke OAuth grant: ${response.status}`);
      }
      setGrants((current) => current.filter((grant) => grant.id !== revokeCandidate.id));
      setRevokeCandidate(null);
    } catch (revokeError) {
      console.error("Failed to revoke OAuth grant:", revokeError);
      setError(t("revokeAppError"));
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <section className="space-y-3 border-t border-border/60 pt-5" aria-labelledby="oauth-grants-title">
      <div className="space-y-1">
        <h3 id="oauth-grants-title" className="text-sm font-medium text-foreground">
          {t("connectedAppsTitle")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("connectedAppsDescription")}</p>
      </div>

      {error ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          <span>{t("loading")}</span>
        </div>
      ) : grants.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("connectedAppsEmpty")}</p>
      ) : (
        <ul className="divide-y divide-border/60 border-t border-border/60">
          {grants.map((grant) => (
            <li key={grant.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex min-w-0 items-center gap-2">
                  <p className="truncate text-sm font-medium text-foreground">{grant.clientName}</p>
                  <Badge variant={grant.scope === "write" ? "secondary" : "outline"}>
                    {grant.scope === "write" ? t("scopeWrite") : t("scopeRead")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("connectedOn", { date: formatDate(grant.createdAt) })}
                  {" · "}
                  {grant.lastUsedAt ? t("lastUsed", { date: formatDate(grant.lastUsedAt) }) : t("neverUsed")}
                </p>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="destructive"
                onClick={() => setRevokeCandidate(grant)}
                disabled={revokingId !== null}
                aria-label={t("revokeApp", { name: grant.clientName })}
              >
                {revokingId === grant.id ? <Loader2 className="size-3.5 animate-spin" /> : <Unplug className="size-3.5" />}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={revokeCandidate !== null}
        onOpenChange={(open) => !open && revokingId === null && setRevokeCandidate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("revokeAppConfirmTitle", { name: revokeCandidate?.clientName ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("revokeAppConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokingId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleRevokeConfirmed()}
              disabled={revokingId !== null}
              aria-busy={revokingId !== null}
              className="gap-2"
            >
              {revokingId !== null ? <Loader2 className="size-3.5 animate-spin" /> : <Unplug className="size-3.5" />}
              {revokingId !== null ? t("disconnecting") : t("disconnect")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LegalShell } from "@/components/legal/legal-shell";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { OAuthConsentForm } from "@/components/oauth/oauth-consent-form";
import { describeRedirectTarget, parseAuthorizationRequest } from "@/lib/oauth";
import { buildLockRedirectUrl, getSessionAuthState } from "@/lib/server/session";
import { getOAuthClient } from "@/lib/server/oauth/store";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "OAuth.consent" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

function toSearchParams(raw: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
  }
  return params;
}

export default async function OAuthConsentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const t = await getTranslations("OAuth.consent");
  const query = toSearchParams(await searchParams);
  const client = await getOAuthClient(query.get("client_id"));
  const parsed = parseAuthorizationRequest(query, client?.redirectUris ?? null);

  if (!client || !parsed.ok) {
    return (
      <LegalShell>
        <div className="mx-auto max-w-md space-y-2">
          <h1 className="text-2xl font-light tracking-[-0.03em] text-foreground">{t("invalidTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("invalidDescription")}</p>
        </div>
      </LegalShell>
    );
  }

  const { user, locked } = await getSessionAuthState();
  const queryString = query.toString();

  if (user?.id && locked) {
    redirect(await buildLockRedirectUrl(`/${locale}/oauth/consent?${queryString}`));
  }

  if (!user?.id) {
    return (
      <LegalShell>
        <div className="mx-auto max-w-md space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-light tracking-[-0.03em] text-foreground">
              {t("signInTitle", { client: client.clientName })}
            </h1>
            <p className="text-sm text-muted-foreground">{t("signInDescription")}</p>
          </div>
          <GoogleSignInButton redirectTo={`/${locale}/oauth/consent?${queryString}`} />
        </div>
      </LegalShell>
    );
  }

  return (
    <LegalShell>
      <OAuthConsentForm
        query={queryString}
        clientName={client.clientName}
        redirectTarget={describeRedirectTarget(parsed.value.redirectUri)}
        userEmail={user.email ?? ""}
        requestedWrite={parsed.value.scope === "write"}
      />
    </LegalShell>
  );
}

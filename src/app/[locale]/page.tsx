import { PublicHero } from "@/components/landing/public-hero";
import { getSessionAuthState } from "@/lib/server/session";
import { getAppRedirectPath } from "@/lib/server/year-data";
import { redirect } from "@/i18n/routing";

export default async function Home({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ accountDeleted?: string | string[]; authError?: string | string[] }>;
}) {
  const { locale } = await params;
  const { accountDeleted, authError } = await searchParams;
  const accountDeletedConfirmed = Array.isArray(accountDeleted)
    ? accountDeleted.includes("1")
    : accountDeleted === "1";
  const authErrorDetected = Array.isArray(authError) ? authError.includes("1") : authError === "1";
  const { user, locked } = await getSessionAuthState();
  const currentYear = new Date().getFullYear();

  if (user?.id) {
    if (locked) {
      redirect({ href: "/lock", locale });
    }
    const path = await getAppRedirectPath(user.id, currentYear);
    // path is something like "/2025/4" or "/setup/2025"
    // createNavigation's redirect will prepend the locale
    redirect({ href: path, locale });
  }

  return <PublicHero accountDeleted={accountDeletedConfirmed} authError={authErrorDetected} />;
}

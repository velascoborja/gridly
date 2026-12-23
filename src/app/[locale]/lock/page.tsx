import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LockScreenClient } from "@/components/auth/lock-screen-client";
import { sanitizeLockReturnPath } from "@/lib/app-lock";
import { getSessionAuthState } from "@/lib/server/session";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "AppLock" });
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
  };
}

export default async function LockPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { locale } = await params;
  const resolvedSearchParams = await searchParams;
  const rawNext = Array.isArray(resolvedSearchParams.next)
    ? resolvedSearchParams.next[0]
    : resolvedSearchParams.next;
  const returnPath = sanitizeLockReturnPath(rawNext, locale);

  const state = await getSessionAuthState();
  if (!state.user?.id) {
    redirect(`/${locale}`);
  }

  if (!state.locked) {
    redirect(returnPath);
  }

  return (
    <LockScreenClient
      userId={state.user.id}
      userName={state.user.name}
      userEmail={state.user.email}
      returnPath={returnPath}
      locale={locale}
    />
  );
}

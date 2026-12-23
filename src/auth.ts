import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { createEncryptedAdapter } from "@/lib/server/encrypted-adapter";
import type { AdapterUser } from "@auth/core/adapters";
import { getDatabase } from "@/db";
import { accounts, authenticators, sessions, users, verificationTokens } from "@/db/schema";
import { claimLegacyYearsForUser } from "@/lib/server/legacy-user";

const database = getDatabase();

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: createEncryptedAdapter(database, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
    authenticatorsTable: authenticators,
  }),
  providers: [Google],
  pages: {
    error: "/api/auth-ui-error",
  },
  events: {
    async signIn({ user }) {
      if (user.id) {
        await claimLegacyYearsForUser(user.id, user.email);
      }
    },
    async createUser({ user }) {
      if (user.id) {
        await claimLegacyYearsForUser(user.id, user.email);
      }
    },
  },
  callbacks: {
    async session({ session, user }) {
      if (session.user && user.id) {
        const dbUser = user as AdapterUser & {
          language?: string | null;
          appLockEnabled?: boolean;
          appLockTimeoutMinutes?: number;
        };
        const dbSession = session as typeof session & {
          createdAt?: Date | string;
          lastActivityAt?: Date | string;
          lockedAt?: Date | string | null;
          stepUpVerifiedAt?: Date | string | null;
        };
        const toIso = (value: Date | string | null | undefined): string | null => {
          if (value == null) return null;
          return value instanceof Date ? value.toISOString() : value;
        };

        const enabled = Boolean(dbUser.appLockEnabled);
        const timeoutMinutes =
          typeof dbUser.appLockTimeoutMinutes === "number" ? dbUser.appLockTimeoutMinutes : 15;
        const nowIso = new Date().toISOString();

        session.user.id = user.id;
        session.user.language = dbUser.language;
        session.user.appLockEnabled = enabled;
        session.user.appLockTimeoutMinutes = timeoutMinutes;
        session.appLock = {
          enabled,
          timeoutMinutes,
          lockedAt: toIso(dbSession.lockedAt),
          lastActivityAt: toIso(dbSession.lastActivityAt) ?? nowIso,
          stepUpVerifiedAt: toIso(dbSession.stepUpVerifiedAt),
          sessionCreatedAt: toIso(dbSession.createdAt) ?? nowIso,
        };
      }

      return session;
    },
  },
});

import { randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, isNull, lte } from "drizzle-orm";
import type { AuthenticatorTransportFuture } from "@simplewebauthn/types";
import { db } from "@/db";
import { withFinancialTransaction } from "@/db/financial-transaction";
import { sessions, userPasskeys, users, webauthnChallenges } from "@/db/schema";
import { WEBAUTHN_CHALLENGE_TTL_MS, type WebAuthnChallengePurpose } from "@/lib/app-lock";
import { encryptField, isEncrypted } from "@/lib/server/encryption";

export interface PasskeySummary {
  id: number;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StoredPasskeyRecord {
  id: number;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceType: string;
  backedUp: boolean;
  transports: AuthenticatorTransportFuture[];
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

function parseTransports(raw: string | null): AuthenticatorTransportFuture[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((value): value is AuthenticatorTransportFuture => typeof value === "string");
    }
  } catch {
    // Ignore malformed transport metadata; WebAuthn works without hints.
  }
  return [];
}

function toSummary(row: {
  id: number;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
}): PasskeySummary {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
  };
}

export async function listUserPasskeys(userId: string): Promise<PasskeySummary[]> {
  const rows = await db
    .select({
      id: userPasskeys.id,
      name: userPasskeys.name,
      deviceType: userPasskeys.deviceType,
      backedUp: userPasskeys.backedUp,
      createdAt: userPasskeys.createdAt,
      lastUsedAt: userPasskeys.lastUsedAt,
    })
    .from(userPasskeys)
    .where(eq(userPasskeys.userId, userId))
    .orderBy(desc(userPasskeys.createdAt));

  return rows.map(toSummary);
}

export async function listUserPasskeysWithCredentials(userId: string): Promise<StoredPasskeyRecord[]> {
  const rows = await db
    .select()
    .from(userPasskeys)
    .where(eq(userPasskeys.userId, userId))
    .orderBy(desc(userPasskeys.createdAt));

  return rows.map((row) => ({
    ...row,
    transports: parseTransports(row.transports),
  }));
}

export async function getUserPasskeyByCredentialId(
  userId: string,
  credentialId: string
): Promise<StoredPasskeyRecord | null> {
  const rows = await db
    .select()
    .from(userPasskeys)
    .where(and(eq(userPasskeys.userId, userId), eq(userPasskeys.credentialId, credentialId)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    transports: parseTransports(row.transports),
  };
}

export async function countUserPasskeys(userId: string): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(userPasskeys)
    .where(eq(userPasskeys.userId, userId));
  return Number(rows[0]?.total ?? 0);
}

export async function createUserPasskey(params: {
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceType: string;
  backedUp: boolean;
  transports?: string[];
  name: string;
}): Promise<PasskeySummary> {
  const [inserted] = await db
    .insert(userPasskeys)
    .values({
      userId: params.userId,
      credentialId: params.credentialId,
      publicKey: params.publicKey,
      counter: params.counter,
      deviceType: params.deviceType,
      backedUp: params.backedUp,
      transports: params.transports && params.transports.length > 0 ? JSON.stringify(params.transports) : null,
      name: params.name,
    })
    .returning();

  return toSummary(inserted);
}

export async function recordPasskeyUsage(passkeyId: number, newCounter: number): Promise<void> {
  await db
    .update(userPasskeys)
    .set({
      counter: newCounter,
      lastUsedAt: new Date(),
    })
    .where(eq(userPasskeys.id, passkeyId));
}

export async function deleteUserPasskey(
  userId: string,
  passkeyId: number
): Promise<{ deleted: boolean; remainingCount: number; appLockDisabled: boolean }> {
  return withFinancialTransaction(userId, async (tx) => {
    const deletedRows = await tx
      .delete(userPasskeys)
      .where(and(eq(userPasskeys.id, passkeyId), eq(userPasskeys.userId, userId)))
      .returning({ id: userPasskeys.id });

    if (deletedRows.length === 0) {
      const existing = await tx
        .select({ total: count() })
        .from(userPasskeys)
        .where(eq(userPasskeys.userId, userId));
      return {
        deleted: false,
        remainingCount: Number(existing[0]?.total ?? 0),
        appLockDisabled: false,
      };
    }

    const remainingRows = await tx
      .select({ total: count() })
      .from(userPasskeys)
      .where(eq(userPasskeys.userId, userId));
    const remainingCount = Number(remainingRows[0]?.total ?? 0);

    let appLockDisabled = false;
    if (remainingCount === 0) {
      await tx
        .update(users)
        .set({ appLockEnabled: false })
        .where(eq(users.id, userId));
      await tx
        .update(sessions)
        .set({ lockedAt: null })
        .where(eq(sessions.userId, userId));
      appLockDisabled = true;
    }

    return {
      deleted: true,
      remainingCount,
      appLockDisabled,
    };
  });
}

export async function updateUserAppLockSettings(
  userId: string,
  patch: { enabled?: boolean; timeoutMinutes?: number }
): Promise<
  | { ok: true; appLockEnabled: boolean; appLockTimeoutMinutes: number }
  | { ok: false; error: "noPasskeys" }
> {
  return withFinancialTransaction(userId, async (tx) => {
    if (patch.enabled === true) {
      const existing = await tx
        .select({ total: count() })
        .from(userPasskeys)
        .where(eq(userPasskeys.userId, userId));
      if (Number(existing[0]?.total ?? 0) === 0) {
        return { ok: false, error: "noPasskeys" } as const;
      }
    }

    const values: Partial<typeof users.$inferInsert> = {};
    if (typeof patch.enabled === "boolean") {
      values.appLockEnabled = patch.enabled;
    }
    if (typeof patch.timeoutMinutes === "number") {
      values.appLockTimeoutMinutes = patch.timeoutMinutes;
    }

    const [updated] = await tx
      .update(users)
      .set(values)
      .where(eq(users.id, userId))
      .returning({
        appLockEnabled: users.appLockEnabled,
        appLockTimeoutMinutes: users.appLockTimeoutMinutes,
      });

    if (patch.enabled === false) {
      await tx
        .update(sessions)
        .set({ lockedAt: null })
        .where(eq(sessions.userId, userId));
    }

    return {
      ok: true,
      appLockEnabled: updated.appLockEnabled,
      appLockTimeoutMinutes: updated.appLockTimeoutMinutes,
    } as const;
  });
}

export async function createWebAuthnChallenge(
  userId: string,
  purpose: WebAuthnChallengePurpose,
  challenge: string
): Promise<{ challengeId: string }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + WEBAUTHN_CHALLENGE_TTL_MS);
  const challengeId = randomBytes(24).toString("base64url");

  await db
    .delete(webauthnChallenges)
    .where(and(eq(webauthnChallenges.userId, userId), lte(webauthnChallenges.expiresAt, now)));

  await db.insert(webauthnChallenges).values({
    id: challengeId,
    userId,
    purpose,
    challenge,
    expiresAt,
  });

  return { challengeId };
}

export async function consumeWebAuthnChallenge(
  userId: string,
  challengeId: string,
  purpose: WebAuthnChallengePurpose
): Promise<string | null> {
  const now = new Date();
  const deleted = await db
    .delete(webauthnChallenges)
    .where(
      and(
        eq(webauthnChallenges.id, challengeId),
        eq(webauthnChallenges.userId, userId),
        eq(webauthnChallenges.purpose, purpose),
        gt(webauthnChallenges.expiresAt, now)
      )
    )
    .returning({ challenge: webauthnChallenges.challenge });

  return deleted[0]?.challenge ?? null;
}

async function updateSessionRowByRawToken(
  rawToken: string,
  values: Partial<typeof sessions.$inferInsert>,
  onlyWhenUnlocked = false
): Promise<boolean> {
  const encryptedToken = encryptField(rawToken);
  const encryptedCondition = onlyWhenUnlocked
    ? and(eq(sessions.sessionToken, encryptedToken), isNull(sessions.lockedAt))
    : eq(sessions.sessionToken, encryptedToken);

  const encryptedResult = await db
    .update(sessions)
    .set(values)
    .where(encryptedCondition)
    .returning({ sessionToken: sessions.sessionToken });

  if (encryptedResult.length > 0) return true;
  if (isEncrypted(rawToken)) return false;

  const legacyCondition = onlyWhenUnlocked
    ? and(eq(sessions.sessionToken, rawToken), isNull(sessions.lockedAt))
    : eq(sessions.sessionToken, rawToken);

  const legacyResult = await db
    .update(sessions)
    .set(values)
    .where(legacyCondition)
    .returning({ sessionToken: sessions.sessionToken });

  return legacyResult.length > 0;
}

export async function lockSessionByRawToken(rawToken: string): Promise<boolean> {
  return updateSessionRowByRawToken(rawToken, {
    lockedAt: new Date(),
  });
}

export async function unlockSessionByRawToken(rawToken: string): Promise<boolean> {
  const now = new Date();
  return updateSessionRowByRawToken(rawToken, {
    lockedAt: null,
    lastActivityAt: now,
    stepUpVerifiedAt: now,
  });
}

export async function markSessionStepUpByRawToken(rawToken: string): Promise<boolean> {
  const now = new Date();
  return updateSessionRowByRawToken(
    rawToken,
    {
      lastActivityAt: now,
      stepUpVerifiedAt: now,
    },
    true
  );
}

export async function touchSessionActivityByRawToken(rawToken: string): Promise<boolean> {
  return updateSessionRowByRawToken(
    rawToken,
    {
      lastActivityAt: new Date(),
    },
    true
  );
}

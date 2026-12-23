"use client";

import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/types";
import { STEP_UP_REQUIRED_CODE, type PasskeyVerificationPurpose } from "@/lib/app-lock";

export const APP_LOCK_CHANGED_EVENT = "gridly:app-lock-changed";
export const APP_LOCK_BROADCAST_CHANNEL = "gridly-app-lock";

export interface AppLockChangedDetail {
  enabled: boolean;
  timeoutMinutes: number;
}

export type PasskeyClientErrorCode =
  | "unsupported"
  | "cancelled"
  | "duplicate"
  | "limit"
  | "failed";

export class PasskeyClientError extends Error {
  code: PasskeyClientErrorCode;

  constructor(code: PasskeyClientErrorCode, message?: string) {
    super(message ?? code);
    this.name = "PasskeyClientError";
    this.code = code;
  }
}

export function isPasskeySupported(): boolean {
  if (typeof window === "undefined") return false;
  return browserSupportsWebAuthn();
}

export function suggestDefaultPasskeyName(): string {
  if (typeof navigator === "undefined") return "Passkey";
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Linux/i.test(ua)) return "Linux";
  return "Passkey";
}

function classifyBrowserError(error: unknown): PasskeyClientError {
  if (error instanceof PasskeyClientError) return error;
  if (error instanceof WebAuthnError) {
    if (error.code === "ERROR_CEREMONY_ABORTED") {
      return new PasskeyClientError("cancelled", error.message);
    }
    if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      return new PasskeyClientError("duplicate", error.message);
    }
  }
  if (error instanceof Error) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") {
      return new PasskeyClientError("cancelled", error.message);
    }
    if (error.name === "InvalidStateError") {
      return new PasskeyClientError("duplicate", error.message);
    }
  }
  return new PasskeyClientError("failed", error instanceof Error ? error.message : "Passkey failed");
}

export function notifyAppLockChanged(detail: AppLockChangedDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<AppLockChangedDetail>(APP_LOCK_CHANGED_EVENT, { detail }));
  try {
    const channel = new BroadcastChannel(APP_LOCK_BROADCAST_CHANNEL);
    channel.postMessage({ type: "settings", ...detail });
    channel.close();
  } catch {
    // BroadcastChannel is optional for cross-tab sync.
  }
}

export function broadcastSessionLocked(): void {
  if (typeof window === "undefined") return;
  try {
    const channel = new BroadcastChannel(APP_LOCK_BROADCAST_CHANNEL);
    channel.postMessage({ type: "locked" });
    channel.close();
  } catch {
    // BroadcastChannel is optional for cross-tab sync.
  }
}

export async function lockAppAndRedirect(locale: string): Promise<void> {
  const currentPath =
    typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : `/${locale}`;

  try {
    await fetch("/api/user/app-lock/lock", { method: "POST" });
  } catch {
    // Proceed to the lock route anyway; server-side timeout/lock still applies.
  }

  broadcastSessionLocked();

  if (typeof window !== "undefined") {
    const nextParam = encodeURIComponent(currentPath);
    window.location.assign(`/${locale}/lock?next=${nextParam}`);
  }
}

export async function verifyPasskey(purpose: PasskeyVerificationPurpose): Promise<void> {
  if (!isPasskeySupported()) {
    throw new PasskeyClientError("unsupported");
  }

  const optionsResponse = await fetch("/api/user/passkeys/verify/options", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ purpose }),
  });

  if (!optionsResponse.ok) {
    throw new PasskeyClientError("failed", `Failed to start verification: ${optionsResponse.status}`);
  }

  const { challengeId, options } = (await optionsResponse.json()) as {
    challengeId: string;
    options: PublicKeyCredentialRequestOptionsJSON;
  };

  let assertion;
  try {
    assertion = await startAuthentication(options);
  } catch (error) {
    throw classifyBrowserError(error);
  }

  const verifyResponse = await fetch("/api/user/passkeys/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, purpose, response: assertion }),
  });

  if (!verifyResponse.ok) {
    throw new PasskeyClientError("failed", `Failed to verify passkey: ${verifyResponse.status}`);
  }
}

async function isStepUpRequiredResponse(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  try {
    const payload = (await response.clone().json()) as { code?: string };
    return payload?.code === STEP_UP_REQUIRED_CODE;
  } catch {
    return false;
  }
}

/**
 * Executes a fetch request and transparently runs a WebAuthn step-up prompt
 * when the server responds with 403 STEP_UP_REQUIRED, retrying once on success.
 */
export async function fetchWithStepUp(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const firstResponse = await fetch(input, init);
  if (!(await isStepUpRequiredResponse(firstResponse))) {
    return firstResponse;
  }

  await verifyPasskey("step_up");
  return fetch(input, init);
}

export async function registerPasskey(name: string): Promise<{
  id: number;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}> {
  if (!isPasskeySupported()) {
    throw new PasskeyClientError("unsupported");
  }

  const optionsResponse = await fetchWithStepUp("/api/user/passkeys/register/options", {
    method: "POST",
  });

  if (optionsResponse.status === 409) {
    throw new PasskeyClientError("limit");
  }
  if (!optionsResponse.ok) {
    throw new PasskeyClientError("failed", `Failed to start registration: ${optionsResponse.status}`);
  }

  const { challengeId, options } = (await optionsResponse.json()) as {
    challengeId: string;
    options: PublicKeyCredentialCreationOptionsJSON;
  };

  let attestation;
  try {
    attestation = await startRegistration(options);
  } catch (error) {
    throw classifyBrowserError(error);
  }

  const verifyResponse = await fetch("/api/user/passkeys/register/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, name, response: attestation }),
  });

  if (verifyResponse.status === 409) {
    throw new PasskeyClientError("duplicate");
  }
  if (!verifyResponse.ok) {
    throw new PasskeyClientError("failed", `Failed to verify registration: ${verifyResponse.status}`);
  }

  const { passkey } = (await verifyResponse.json()) as {
    passkey: {
      id: number;
      name: string;
      deviceType: string;
      backedUp: boolean;
      createdAt: string;
      lastUsedAt: string | null;
    };
  };
  return passkey;
}

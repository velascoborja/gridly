"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { CLIENT_HEARTBEAT_INTERVAL_MS } from "@/lib/app-lock";
import {
  APP_LOCK_BROADCAST_CHANNEL,
  lockAppAndRedirect,
  type AppLockChangedDetail,
} from "@/lib/client/passkey-client";

interface AppLockGuardProps {
  enabled: boolean;
  timeoutMinutes: number;
  onConfigSync?: (detail: AppLockChangedDetail) => void;
}

const CHECK_INTERVAL_MS = 15_000;
const ACTIVITY_THROTTLE_MS = 5_000;

export function AppLockGuard({ enabled, timeoutMinutes, onConfigSync }: AppLockGuardProps) {
  const locale = useLocale();
  const lastActivityRef = useRef<number>(0);
  const lastHeartbeatRef = useRef<number>(0);
  const lockingRef = useRef(false);

  useEffect(() => {
    lastActivityRef.current = Date.now();
    lastHeartbeatRef.current = Date.now();
    lockingRef.current = false;
  }, [enabled, timeoutMinutes]);

  useEffect(() => {
    if (!enabled) return;

    const timeoutMs = timeoutMinutes > 0 ? timeoutMinutes * 60_000 : 0;

    const redirectToLock = (notifyServer: boolean) => {
      if (lockingRef.current) return;
      lockingRef.current = true;
      if (notifyServer) {
        void lockAppAndRedirect(locale);
      } else {
        const currentPath = `${window.location.pathname}${window.location.search}`;
        window.location.assign(`/${locale}/lock?next=${encodeURIComponent(currentPath)}`);
      }
    };

    const sendHeartbeatIfDue = async () => {
      if (lockingRef.current || timeoutMs <= 0) return;
      const now = Date.now();
      if (now - lastActivityRef.current >= timeoutMs) {
        redirectToLock(true);
        return;
      }
      if (now - lastHeartbeatRef.current < CLIENT_HEARTBEAT_INTERVAL_MS) return;

      lastHeartbeatRef.current = now;
      try {
        const res = await fetch("/api/user/app-lock/heartbeat", { method: "POST" });
        if (res.status === 423) {
          redirectToLock(false);
        }
      } catch {
        // Ignore transient offline errors; server enforces timeout on reconnect.
      }
    };

    const recordActivity = () => {
      if (lockingRef.current) return;
      const now = Date.now();
      if (timeoutMs > 0 && now - lastActivityRef.current >= timeoutMs) {
        redirectToLock(true);
        return;
      }
      if (now - lastActivityRef.current >= ACTIVITY_THROTTLE_MS) {
        lastActivityRef.current = now;
        void sendHeartbeatIfDue();
      }
    };

    const verifyRemoteStatus = async () => {
      if (lockingRef.current) return;
      if (timeoutMs > 0 && Date.now() - lastActivityRef.current >= timeoutMs) {
        redirectToLock(true);
        return;
      }
      try {
        const res = await fetch("/api/user/app-lock/status", { cache: "no-store" });
        if (!res.ok) return;
        const status = (await res.json()) as {
          authenticated: boolean;
          enabled: boolean;
          locked: boolean;
          timeoutMinutes: number;
        };
        if (status.authenticated && status.locked) {
          redirectToLock(false);
          return;
        }
        if (
          status.authenticated &&
          onConfigSync &&
          (status.enabled !== enabled || status.timeoutMinutes !== timeoutMinutes)
        ) {
          onConfigSync({
            enabled: status.enabled,
            timeoutMinutes: status.timeoutMinutes,
          });
        }
      } catch {
        // Ignore transient network errors.
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void verifyRemoteStatus();
      }
    };

    const handleFocus = () => {
      void verifyRemoteStatus();
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "touchstart",
      "scroll",
    ];
    for (const eventName of activityEvents) {
      window.addEventListener(eventName, recordActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    const intervalId = window.setInterval(() => {
      if (timeoutMs > 0 && Date.now() - lastActivityRef.current >= timeoutMs) {
        redirectToLock(true);
      }
    }, CHECK_INTERVAL_MS);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(APP_LOCK_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent<{ type?: string; enabled?: boolean; timeoutMinutes?: number }>) => {
        if (event.data?.type === "locked") {
          redirectToLock(false);
        } else if (
          event.data?.type === "settings" &&
          typeof event.data.enabled === "boolean" &&
          typeof event.data.timeoutMinutes === "number"
        ) {
          onConfigSync?.({
            enabled: event.data.enabled,
            timeoutMinutes: event.data.timeoutMinutes,
          });
        }
      };
    } catch {
      channel = null;
    }

    return () => {
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, recordActivity);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(intervalId);
      channel?.close();
    };
  }, [enabled, timeoutMinutes, locale, onConfigSync]);

  return null;
}

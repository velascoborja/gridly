import "next-auth";
import type { SessionLockSnapshot } from "@/lib/app-lock";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      language?: string | null;
      appLockEnabled?: boolean;
      appLockTimeoutMinutes?: number;
    };
    appLock?: SessionLockSnapshot;
  }
}

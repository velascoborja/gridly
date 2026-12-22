import { BaseAppShell } from "@/components/layout/base-app-shell";
import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <BaseAppShell>
      <div
        aria-busy="true"
        aria-live="polite"
        className="mx-auto max-w-4xl space-y-6 py-6 motion-reduce:[&_[data-slot=skeleton]]:animate-none"
      >
        <Skeleton className="h-9 w-36 bg-muted/65" />

        <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <div className="flex gap-1 overflow-hidden rounded-lg border border-border/60 bg-muted/40 p-1 lg:flex-col lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
            <Skeleton className="h-9 w-24 shrink-0 rounded-md bg-primary/15 lg:w-full" />
            <Skeleton className="h-9 w-24 shrink-0 rounded-md bg-muted/55 lg:w-full" />
            <Skeleton className="h-9 w-36 shrink-0 rounded-md bg-muted/55 lg:w-full" />
            <Skeleton className="h-9 w-32 shrink-0 rounded-md bg-muted/55 lg:w-full" />
          </div>

          <div className="space-y-6">
            <div className="rounded-lg border border-border/70 bg-background/85 p-5 shadow-sm">
              <Skeleton className="mb-3 h-5 w-32 bg-muted/70" />
              <Skeleton className="mb-5 h-4 w-64 max-w-full bg-muted/55" />
              <Skeleton className="h-10 w-56 max-w-full rounded-md border border-border/60 bg-background/90" />
            </div>

            <div className="rounded-lg border border-destructive/15 bg-destructive/[0.02] p-5 shadow-sm">
              <Skeleton className="mb-3 h-5 w-40 bg-destructive/10" />
              <Skeleton className="mb-5 h-4 w-80 max-w-full bg-muted/55" />
              <Skeleton className="h-9 w-40 rounded-md bg-destructive/10" />
            </div>
          </div>
        </div>
      </div>
    </BaseAppShell>
  );
}

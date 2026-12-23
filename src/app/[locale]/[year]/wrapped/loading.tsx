import { Skeleton } from "@/components/ui/skeleton";

export default function WrappedLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="surface-wrapped-stage relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-8 text-hero-foreground"
    >
      <div className="w-full max-w-xl space-y-6">
        <div className="flex gap-1.5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton
              key={index}
              className="h-1 flex-1 rounded-full bg-hero-control/15 motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="surface-wrapped-card space-y-5 rounded-lg p-6 sm:p-8">
          <Skeleton className="h-5 w-32 bg-hero-control/15 motion-reduce:animate-none" />
          <Skeleton className="h-16 w-48 bg-hero-control/20 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-full max-w-sm bg-hero-control/10 motion-reduce:animate-none" />
          <div className="grid grid-cols-2 gap-3 pt-4">
            <Skeleton className="h-24 rounded-md bg-hero-control/10 motion-reduce:animate-none" />
            <Skeleton className="h-24 rounded-md bg-hero-control/10 motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </div>
  );
}

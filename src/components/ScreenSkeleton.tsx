import { BreezyBrandLockup } from './BreezyBrandLogo';

export function ScreenSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Breezy TV screen"
      className="flex flex-1 min-w-0 flex-col gap-8"
    >
      {/* Branded Loading Header */}
      <div className="flex items-center justify-between gap-4">
        <BreezyBrandLockup size="sm" />
        <span className="font-body text-sm font-medium text-on-surface-variant">
          Preparing streams...
        </span>
      </div>

      {/* Hero Skeleton */}
      <div className="h-[260px] w-full animate-pulse rounded-2xl border border-outline bg-surface-container-low p-8 lg:h-[320px]">
        <div className="flex max-w-xl flex-col gap-4">
          <div className="h-4 w-36 rounded-md bg-surface-container-high" />
          <div className="h-12 w-3/4 rounded-lg bg-surface-container-high" />
          <div className="h-5 w-1/2 rounded-md bg-surface-container-high" />
          <div className="mt-3 flex gap-4">
            <div className="h-12 w-40 rounded-full bg-surface-container-high" />
            <div className="h-12 w-36 rounded-full bg-surface-container-high" />
          </div>
        </div>
      </div>

      {/* Row Skeleton */}
      <div className="flex animate-pulse flex-col gap-4">
        <div className="h-8 w-52 rounded-md bg-surface-container-high" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="flex flex-col gap-3">
              <div className="aspect-video w-full rounded-2xl border border-outline bg-surface-container" />
              <div className="h-5 w-2/3 rounded-md bg-surface-container-high" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

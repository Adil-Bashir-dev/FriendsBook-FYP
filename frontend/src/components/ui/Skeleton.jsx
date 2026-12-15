/** Soft shimmering shapes shown while content loads, in the layout the content will have. */
function Bone({ className = '' }) {
  return <span className={`fb-skeleton block ${className}`} />;
}

function Loading({ label, className, children }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function PostSkeleton({ count = 2 }) {
  return (
    <Loading label="Loading posts…" className="space-y-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200" aria-hidden="true">
          <div className="flex items-center gap-3">
            <Bone className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Bone className="h-3 w-32 rounded-full" />
              <Bone className="h-2.5 w-20 rounded-full" />
            </div>
          </div>
          <Bone className="mt-4 h-3 w-4/5 rounded-full" />
          <Bone className="mt-3 h-48 w-full rounded-xl" />
        </div>
      ))}
    </Loading>
  );
}

export function StorySkeleton() {
  return (
    <Loading label="Loading stories…" className="flex gap-3 overflow-hidden pb-1">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="flex w-16 shrink-0 flex-col items-center gap-2" aria-hidden="true">
          <Bone className="h-14 w-14 rounded-full" />
          <Bone className="h-2.5 w-10 rounded-full" />
        </div>
      ))}
    </Loading>
  );
}

export function RowSkeleton({ label = 'Loading…', count = 3 }) {
  return (
    <Loading label={label} className="space-y-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3" aria-hidden="true">
          <Bone className="h-9 w-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Bone className="h-3 w-2/3 rounded-full" />
            <Bone className="h-2.5 w-2/5 rounded-full" />
          </div>
        </div>
      ))}
    </Loading>
  );
}

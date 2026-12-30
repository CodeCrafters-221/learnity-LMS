export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Chargement de l'administration"
      className="w-full space-y-6 animate-pulse"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-xl bg-secondary" />
          <div className="h-4 w-72 rounded-lg bg-muted" />
        </div>
        <div className="h-9 w-32 rounded-xl bg-secondary" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-border bg-white p-4 space-y-2"
          >
            <div className="h-3 w-20 rounded bg-muted" />
            <div className="h-7 w-16 rounded-lg bg-secondary" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-white p-5 space-y-3">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="h-11 w-full rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  );
}

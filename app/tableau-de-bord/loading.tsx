export default function DashboardLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Chargement de votre tableau de bord"
      className="w-full space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-7 w-56 rounded-xl bg-secondary" />
        <div className="h-4 w-80 rounded-lg bg-muted" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-border bg-white p-4 space-y-2"
          >
            <div className="h-3 w-16 rounded bg-muted" />
            <div className="h-7 w-14 rounded-lg bg-secondary" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1].map((card) => (
          <div
            key={card}
            className="rounded-2xl border border-border bg-white p-5 space-y-3"
          >
            <div className="h-4 w-40 rounded bg-secondary" />
            <div className="h-24 w-full rounded-xl bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

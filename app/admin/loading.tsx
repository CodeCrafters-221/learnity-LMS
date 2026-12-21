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
          <div className="h-7 w-48 rounded-xl bg-[#E8E4DC]" />
          <div className="h-4 w-72 rounded-lg bg-[#EFECE6]" />
        </div>
        <div className="h-9 w-32 rounded-xl bg-[#E8E4DC]" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-[#E8E5DE] bg-white p-4 space-y-2"
          >
            <div className="h-3 w-20 rounded bg-[#EFECE6]" />
            <div className="h-7 w-16 rounded-lg bg-[#E8E4DC]" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[#E8E5DE] bg-white p-5 space-y-3">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="h-11 w-full rounded-xl bg-[#F4F1EB]" />
        ))}
      </div>
    </div>
  );
}

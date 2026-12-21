export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Chargement de la page"
      className="min-h-[60vh] w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-10 space-y-6 animate-pulse"
    >
      <div className="space-y-3">
        <div className="h-4 w-28 rounded-full bg-[#EAE6DE]" />
        <div className="h-8 w-64 sm:w-80 rounded-xl bg-[#EAE6DE]" />
        <div className="h-4 w-full max-w-md rounded-lg bg-[#EFECE6]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-[#E8E5DE] bg-white p-5 space-y-3"
          >
            <div className="h-32 w-full rounded-xl bg-[#F1EFEA]" />
            <div className="h-4 w-3/4 rounded-lg bg-[#EAE6DE]" />
            <div className="h-3 w-1/2 rounded-lg bg-[#F1EFEA]" />
          </div>
        ))}
      </div>
    </div>
  );
}

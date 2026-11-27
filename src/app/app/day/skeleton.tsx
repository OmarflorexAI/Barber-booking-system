/*
 * The day while it loads (DESIGN.md → "States"): the title, the date bar, the four status tiles
 * (round icon, label, number), the Barber chips and the list card with its rows, in the real
 * layout, with a slow pulse that stops under reduced motion.
 */
const block = "rounded-md bg-line motion-safe:animate-pulse";

function Row({ i }: { i: number }) {
  return (
    <div className="flex min-h-16 items-start gap-3 border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="flex w-16 shrink-0 flex-col gap-2">
        <div className={`${block} h-4 w-12`} />
        <div className={`${block} h-3 w-10`} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className={`${block} h-4`} style={{ width: `${70 - (i % 3) * 12}%` }} />
        <div className={`${block} h-3 w-1/2`} />
        <div className={`${block} h-5 w-24 rounded-full`} />
      </div>
      <div className={`${block} h-7 w-20 rounded-full`} />
    </div>
  );
}

export function DaySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <div aria-hidden="true" className="flex flex-col gap-3">
        <div className={`${block} h-8 w-24`} />
        <div className="flex items-center gap-3">
          <div className={`${block} h-12 w-12 rounded-full`} />
          <div className="flex flex-1 flex-col items-center gap-2">
            <div className={`${block} h-3 w-12`} />
            <div className={`${block} h-4 w-28`} />
          </div>
          <div className={`${block} h-12 w-12 rounded-full`} />
        </div>
      </div>
      {/* The four status tiles, then the Barber chips. */}
      <div aria-hidden="true" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex min-h-[4.5rem] items-center gap-3 rounded-2xl border border-line px-3.5 py-3">
            <div className={`${block} size-10 shrink-0 rounded-full`} />
            <div className="flex flex-1 flex-col gap-2">
              <div className={`${block} h-3 w-16`} />
              <div className={`${block} h-6 w-8`} />
            </div>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex gap-2 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex h-14 shrink-0 items-center gap-2.5 rounded-full border border-line pr-4 pl-1.5">
            <div className={`${block} size-10 rounded-full`} />
            <div className="flex flex-col gap-1.5">
              <div className={`${block} h-3 w-12`} />
              <div className={`${block} h-3 w-16`} />
            </div>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="overflow-hidden rounded-2xl border border-line">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Row key={i} i={i} />
        ))}
      </div>
    </div>
  );
}

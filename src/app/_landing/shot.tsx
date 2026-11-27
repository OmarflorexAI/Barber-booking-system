/**
 * A real screenshot of the demo Shop's Client pages (Pixel 7 size, dark theme), made by
 * `npm run landing:shots` into public/landing/shots/. AVIF, then WebP, then a JPEG fallback,
 * each at 400 and 800px wide; `sizes` tells the browser how wide it shows. Only the hero's
 * loads eagerly. Plain <picture> on purpose: the files are already optimised, and the page
 * stays fully static.
 */
export type ShotName = "client-home" | "client-book" | "client-done";

const WIDTHS = [400, 800];
const srcSet = (name: ShotName, ext: string) => WIDTHS.map((w) => `/landing/shots/${name}-${w}.${ext} ${w}w`).join(", ");

export function Shot({ name, alt, sizes, eager = false, className = "" }: { name: ShotName; alt: string; sizes: string; eager?: boolean; className?: string }) {
  return (
    <picture className={`l-shot block ${className}`}>
      <source type="image/avif" srcSet={srcSet(name, "avif")} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet(name, "webp")} sizes={sizes} />
      <img
        src={`/landing/shots/${name}-400.jpg`}
        srcSet={srcSet(name, "jpg")}
        sizes={sizes}
        width={400}
        height={888}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        decoding="async"
        className="block h-auto w-full"
      />
    </picture>
  );
}

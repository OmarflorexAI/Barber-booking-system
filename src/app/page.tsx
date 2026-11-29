import type { Metadata } from "next";
import { DEMO_SLUG } from "@/lib/demo";
import { ShopSite, shopSiteMetadata } from "./b/[shopSlug]/shop-site";

export function generateMetadata(): Promise<Metadata> {
  return shopSiteMetadata(DEMO_SLUG);
}

/**
 * `/` is what customers see: the demo shop's site, the same template every shop gets at
 * /b/<slug>. The old Owner landing lives in git history (before this change) for the future
 * product landing.
 */
export default function Home() {
  return <ShopSite slug={DEMO_SLUG} />;
}

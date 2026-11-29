import type { Metadata } from "next";
import { ShopSite, shopSiteMetadata } from "./shop-site";

/** The tab and search title is the shop's own name, not ours: this is the shop's site. */
export async function generateMetadata(props: PageProps<"/b/[shopSlug]">): Promise<Metadata> {
  const { shopSlug } = await props.params;
  return shopSiteMetadata(shopSlug);
}

/** The shop's site (what the QR code opens). Booking itself is /b/<shopSlug>/book. */
export default function ShopHomePage(props: PageProps<"/b/[shopSlug]">) {
  return <ShopSite slug={props.params.then((p) => p.shopSlug)} />;
}


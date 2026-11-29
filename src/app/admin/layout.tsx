import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin · Barber Master", robots: { index: false } };

/** The Platform admin panel's frame: the staff app's look (staff-page), one column, phones first. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div className="staff-page mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 pb-16">{children}</div>;
}

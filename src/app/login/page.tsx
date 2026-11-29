import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/logo";
import { Velaris } from "@/components/ui/velaris";
import { LanguageToggle } from "@/components/language-toggle";
import { HtmlLang } from "@/app/_landing/html-lang";
import { getDictionary } from "@/lib/i18n/server";
import { SIGNUP_OPEN } from "@/lib/signup";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

/*
 * Log in / Sign up (Google or an email link): always dark, in the landing's look (.landing scope and its --l-* tokens),
 * the bridge between the marketing page and the app. No theme toggle here. Behind it, the hero's
 * Velaris gradient; switching Log in / Sign up slides the tab thumb and eases the text in.
 */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="landing relative isolate flex min-h-dvh flex-col">
      {/* The hero phone's slow Velaris gradient, behind the whole page (globals.css → "Login gradient"). */}
      <Velaris className="login-velaris" speed={1} />
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-5">
        <Link
          href="/"
          className="-mx-1 inline-flex min-h-11 items-center rounded-md px-1 text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <Wordmark />
        </Link>
        <Suspense fallback={null}>
          <Toggle />
        </Suspense>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-[10vh] sm:px-6">
        <Suspense fallback={null}>
          <Login searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Toggle() {
  const { locale, t } = await getDictionary();
  return (
    <>
      <HtmlLang lang={locale} />
      <LanguageToggle locale={locale} label={t.otherLang} />
    </>
  );
}

async function Login({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const [{ locale }, params] = await Promise.all([getDictionary(), searchParams]);
  const mode = SIGNUP_OPEN && params.mode === "signup" ? "signup" : "login";
  const error = typeof params.error === "string" ? params.error : undefined;
  return <LoginForm locale={locale} initialMode={mode} error={error} next={typeof params.next === "string" ? params.next : undefined} />;
}

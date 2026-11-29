import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { EmailProvider } from "@/server/alerts";
import { getSql } from "@/server/db";
import { createResendEmail } from "@/server/providers/resend";
import { createOwnerInvites, emailInUse, type LoginAdmin, type OwnerInvites } from "./invites";

/**
 * The app's Owner invites, wired to the Supabase admin API (service role, server only) and
 * to Resend. Without RESEND_API_KEY the email is only logged (subject, no address), like
 * every other sender in dev (see senders.ts).
 */

const env = (name: string) => process.env[name]?.trim() || undefined;

function supabaseAdmin() {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Owner logins need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const supabaseLogins: LoginAdmin = {
  async findOrCreate(email, name) {
    const [existing] = await getSql()<{ id: string }[]>`select id from auth.users where lower(email) = ${email}`;
    if (existing) return { id: existing.id, created: false };
    const { data, error } = await supabaseAdmin().auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: name ? { full_name: name } : undefined,
    });
    if (error || !data.user) throw new Error(`Could not create the login: ${error?.message ?? "unknown error"}`);
    return { id: data.user.id, created: true };
  },
  async updateEmail(userId, email) {
    const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, { email, email_confirm: true });
    if (error) {
      if (/already|exists|registered/i.test(error.message)) throw emailInUse();
      throw new Error(`Could not change the login's email: ${error.message}`);
    }
  },
};

function emailProvider(): EmailProvider {
  const apiKey = env("RESEND_API_KEY");
  if (apiKey) return createResendEmail({ apiKey, from: env("EMAIL_FROM") ?? "Barber Master <onboarding@resend.dev>" });
  return {
    async send(m) {
      console.info(`[send:email] (no RESEND_API_KEY) to ${m.to.length} recipient(s): ${m.subject}`);
    },
  };
}

let invites: OwnerInvites | undefined;

export function ownerInvites(): OwnerInvites {
  invites ??= createOwnerInvites({
    sql: getSql(),
    logins: supabaseLogins,
    email: emailProvider(),
    config: { siteUrl: env("NEXT_PUBLIC_SITE_URL") ?? "http://localhost:3000" },
  });
  return invites;
}

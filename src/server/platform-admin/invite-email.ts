/**
 * The "Your shop is ready" email a new Owner gets from our team (decision 3, 2026-11-28).
 * We don't know which language the Owner reads, so it says everything in English and then
 * in Spanish. The link opens /login, where the Owner types this same email and gets a
 * sign-in link; nothing personal goes in the URL.
 */

export type InviteFacts = {
  shopName: string;
  ownerName: string | null;
  ownerEmail: string;
  /** The Owner's sign-in page, e.g. https://barbermaster.app/login */
  signInUrl: string;
  /** The Shop's booking page, e.g. https://barbermaster.app/b/kings-cuts */
  bookingUrl: string;
};

export type InviteEmail = { subject: string; text: string; html: string };

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderOwnerInvite(f: InviteFacts): InviteEmail {
  const hiEn = f.ownerName ? `Hi ${f.ownerName},` : "Hi,";
  const hiEs = f.ownerName ? `Hola, ${f.ownerName}:` : "Hola:";
  const en = [
    hiEn,
    `${f.shopName} is ready on Barber Master.`,
    `To sign in, open ${f.signInUrl}, type ${f.ownerEmail} and tap the link we email you. You stay signed in on that phone.`,
    `Your Clients book at ${f.bookingUrl}`,
  ];
  const es = [
    hiEs,
    `${f.shopName} ya está lista en Barber Master.`,
    `Para entrar, abre ${f.signInUrl}, escribe ${f.ownerEmail} y toca el enlace que te enviamos por correo. Tu sesión queda abierta en ese teléfono.`,
    `Tus clientes reservan en ${f.bookingUrl}`,
  ];
  const text = [...en, "", "—", "", ...es, "", "Barber Master"].join("\n\n").replace(/\n{3,}/g, "\n\n");

  const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;
  const button = (label: string) =>
    `<p style="margin:0 0 18px"><a href="${esc(f.signInUrl)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:600">${label}</a></p>`;
  const block = (lines: string[], cta: string, lang: string) =>
    `<div lang="${lang}">${p(esc(lines[0]))}${p(esc(lines[1]))}${button(cta)}${p(esc(lines[2]))}${p(esc(lines[3]))}</div>`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">${block(en, "Sign in", "en")}<hr style="border:none;border-top:1px solid #ddd;margin:24px 0">${block(es, "Entrar", "es")}<p style="margin:24px 0 0;color:#666;font-size:14px">Barber Master</p></div>`;

  return { subject: `${f.shopName} is ready · Tu barbería está lista`, text, html };
}

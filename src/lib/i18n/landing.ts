/** Text still used by the lead form, the footer, the legal pages and the share image. */

const en = {
  shopName: "Shop name",
  ownerName: "Your name",
  phone: "Mobile phone",
  optional: "optional",
  barbers: "Barbers in the shop",
  barbersPick: "Choose…",
  barbersMore: "7 or more",
  message: "Anything we should know?",
  messageHint: "For example: how you take bookings today.",
  send: "Send",
  sending: "Sending…",
  verifying: "Checking you're not a robot…",
  thanksTitle: "Thanks, we got it.",
  thanksBody: "We'll call or text you within a day to set up the visit.",
  errors: {
    INVALID_INPUT: "Fill in your shop's name and your name.",
    INVALID_PHONE: "That phone number doesn't look right. Use a 10-digit US number.",
    BOT_CHECK: "The robot check didn't finish. Wait a moment and press Send again.",
    UNKNOWN: "That didn't go through. Try again, or text us.",
  } as Record<string, string>,

  footer: "Online booking for barbershops in the Bronx and upper Manhattan.",
  footerLinks: "Legal and staff",
  footerHome: "Barber Master, home page",
  privacy: "Privacy",
  terms: "Terms",
};

type LandingDictionary = typeof en;

/** English only: Spanish speakers use their browser's translation (no Spanish landing since 2026-11-20). */
export const landingText: LandingDictionary = en;
export type { LandingDictionary };

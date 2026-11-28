/** Text for the landing page that sells Barber Master to Shop Owners. */

const en = {
  metaTitle: "Barber Master: online booking for your barbershop",
  metaDescription:
    "Clients scan the QR code on your counter and book on one screen, with no app and no account. Your barber gets an alert instead of a phone call. We set it up with you, and the first month is free.",
  staffSignIn: "Staff sign in",
  skipLink: "Skip to content",

  nav: { setup: "Setup", time: "Your time" },
  navLabel: "Sections",
  navMenu: "Menu",
  navLogin: "Log in",
  navSignup: "Sign up",

  heroTitle: "Stop answering the phone in the middle of a cut.",
  heroBody:
    "Clients scan the QR code on your counter and book on their phone. Your barber gets an alert. We set it up with you, and the first month is free.",

  // The showcase after the hero: the demo Shop's real Barbers and haircuts, read live (showcase.tsx).
  showcase: {
    title: "See it working: a real demo shop",
    body: (shop: string) =>
      `${shop} is our demo shop. These are its barbers, its haircuts and the times they're really free. Tap one to open the booking page your clients would see.`,
    barbersTitle: (shop: string) => `Meet the barbers at ${shop}`,
    haircutsTitle: "Haircuts",
    specialties: "Specialties",
    availableToday: "Available today",
    tomorrow: "Tomorrow",
    nextFree: (when: string) => `Next: ${when}`,
    noOpenings: "No openings soon",
    bookWith: (name: string) => `Book with ${name}`,
    from: "from",
    min: "min",
    regularPrice: "Regular price",
  },

  // Setup and the first month, as one timeline.
  setupTitle: "We set it up with you. The first month is free.",
  setupBody: "One visit to your shop, then a month to see it work. Nothing to install and nothing to pay.",
  setupSupport: "When something doesn't work, you text a real person who answers, in Spanish or English.",
  monthStart: "Starts here",
  month: [
    {
      when: "Day 1",
      title: "Setup visit",
      body: "We come to your shop and add your services, prices, barbers and hours with you. Your booking link and QR code work before we leave.",
      tags: ["Setup visit", "Your booking link", "QR code to print"],
    },
    {
      when: "Week 1",
      title: "First bookings",
      body: "Put the QR code on the counter and the link on Instagram and WhatsApp. Clients pick a barber and a time on their phone.",
      tags: ["Link on Instagram & WhatsApp", "No account for clients", "Alerts to your barbers"],
    },
    {
      when: "Weeks 2–3",
      title: "Your day on one screen",
      body: "Online bookings and walk-ins land on the same day view, so nobody gets a time that's already taken.",
      tags: ["Walk-ins on the same day", "Arrived or no-show", "A short email every morning"],
    },
    {
      when: "Day 30",
      title: "Keep it or stop",
      body: "Your Dashboard shows each week's bookings, walk-ins and no-shows. Keep going at $50 a month, with no contract. Or stop, and take your client list with you.",
      tags: ["Your weeks on the Dashboard", "No contract", "Your client list stays yours"],
    },
  ],

  // Time given back (time.tsx): plain jobs, before and with Barber Master. No numbers.
  timeTitle: "Get your hours back.",
  timeBody:
    "Think of every call you took with clippers in your hand, every text you answered after closing, every night you added up the day by hand. Barber Master takes those jobs off you, so the time goes back to the chair.",
  timeBefore: "Today",
  timeAfter: "With Barber Master",
  timeRows: [
    {
      task: "Taking bookings",
      before: "The phone rings mid-cut. You stop, find a pen, find a time.",
      after: "Clients book on their phone, any hour, with no app and no account. You never put the clippers down.",
    },
    {
      task: "Changes and cancellations",
      before: "Back-and-forth texts to move one haircut by an hour.",
      after: "Clients move or cancel from their own link. The time opens up by itself.",
    },
    {
      task: "No-shows",
      before: "An empty chair because someone forgot.",
      after: "Clients get a reminder text with a link to change or cancel, so they tell you before they skip.",
    },
    {
      task: "Knowing who's next",
      before: "Checking the book between cuts, or asking the shop.",
      after: "Each barber gets an alert by email or text for every booking.",
    },
    {
      task: "Walk-ins and calls",
      before: "A name on a scrap of paper, and a time you hope is free.",
      after: "Add them to the day in a few taps, on the same screen as the online bookings.",
    },
    {
      task: "Counting the day",
      before: "Adding up Cash, Zelle and Card after the last cut.",
      after: "Mark how each haircut was paid. The day's earnings add themselves up.",
    },
  ],
  timeClose: "Same chairs, same barbers, fewer interruptions. See it in your own shop.",
  timeCta: "Start your free month",
  timePrice: "First month free, then $50 a month. No contract.",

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
  footerPage: "On this page",
  footerHome: "Barber Master, home page",
  privacy: "Privacy",
  terms: "Terms",
};

type LandingDictionary = typeof en;

/** English only: Spanish speakers use their browser's translation (no Spanish landing since 2026-11-20). */
export const landingText: LandingDictionary = en;
export type { LandingDictionary };

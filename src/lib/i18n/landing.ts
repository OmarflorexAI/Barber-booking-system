/** Text for the landing page that sells Barber Master to Shop Owners. */

const en = {
  metaTitle: "Barber Master: online booking for your barbershop",
  metaDescription:
    "Clients scan the QR code on your counter and book on one screen, with no app and no account. Your barber gets an alert instead of a phone call. We set it up with you, and the first month is free.",
  staffSignIn: "Staff sign in",
  skipLink: "Skip to content",

  nav: { how: "How it works", setup: "Setup", pricing: "Pricing", faq: "FAQ" },
  navLabel: "Sections",
  navMenu: "Menu",
  navCta: "Talk to us",
  navLogin: "Log in",
  navSignup: "Sign up",

  heroTitle: "Stop answering the phone in the middle of a cut.",
  heroBody:
    "Clients scan the QR code on your counter and book on their phone. Your barber gets an alert. We set it up with you, and the first month is free.",
  heroCta: "Get your free month",
  heroHow: "See how it works",

  // The real screenshots of the demo Shop's Client pages (public/landing/shots, `npm run landing:shots`).
  shots: {
    home: "Fresh Cuts Barbershop's booking page on a phone: a Book your cut button, the shop's barbers with who is available today, and its haircuts.",
    book: "The one-screen booking: barber Dre and a 30-minute haircut for $30 are chosen, a day is picked in the row of days and the first free time in the grid below.",
    done: "The done screen: a check mark over “You're booked”, the haircut with Dre, the day and time, the price, the shop's address, and an Add to calendar button.",
    heroCaption: "Fresh Cuts Barbershop, our demo shop, as your clients see it.",
    bookCaption: "Pick a time",
    doneCaption: "Booked",
  },

  // Why it matters, with the things that work today under it.
  whyTitle: "Every call stops a cut.",
  whyLead: "Right now your bookings are all over the place.",
  whyBody:
    "They come in by phone, by WhatsApp, in Instagram DMs and in the notebook by the register. Every call means a barber puts the clippers down to check who's free, while the client in the chair waits. Barber Master gives every booking one place to land.",
  factsLabel: "What works today",
  facts: [
    "No app or account for your clients",
    "English and Español on every client screen",
    "Clients add the booking to their calendar",
    "“Any available barber” books a free barber and spreads the work evenly",
    "Walk-ins go on the same day as bookings",
    "Your client list stays yours. Export it any time.",
  ],

  howTitle: "From the counter to the chair",
  howBody: "Four steps, and nobody has to pick up the phone.",
  how: [
    {
      title: "Put your QR code on the counter",
      body: "Your shop gets its own booking link and a QR code to print. Put it by the register, on the mirror and in your Instagram bio.",
    },
    {
      title: "Clients book on one screen",
      body: "They scan it and see your barbers and haircuts. They pick a time and confirm, with no app and no account.",
    },
    {
      title: "Your barber gets an alert",
      body: "A message for every new, moved or cancelled booking: who's coming, for which haircut, and when.",
    },
    {
      title: "You see the whole day",
      body: "Every booking and walk-in on one screen, with the barber, the haircut and the price. Mark who arrived, and see each week's numbers on the Dashboard.",
    },
  ],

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

  offerTitle: "Your first month is free",
  offerBody: "Try it at your shop for a month. Then $50 a month, no contract, cancel anytime.",
  plans: [
    {
      name: "First month",
      price: "Free",
      items: [
        "Setup visit at your shop",
        "Your booking link and QR code",
        "An alert to each barber for every booking",
        "Your day and your weeks in one place",
        "A short email for the owner every morning",
      ],
    },
    {
      name: "After your free month",
      price: "$50 a month",
      items: [
        "Everything keeps working, just like month one",
        "A real person answers, in Spanish or English",
        "No contract, cancel anytime",
        "Your client list stays yours if you leave",
      ],
    },
  ],

  faqTitle: "Questions owners ask",
  faq: [
    { q: "Do my clients need to download an app?", a: "No. They scan the QR code or open your link and book in their phone's browser. No account, no password." },
    { q: "Do I need a card reader?", a: "No. Clients can pay at the shop, the way they do today." },
    { q: "What about walk-ins?", a: "Keep taking them. Add them on the day screen, so online clients never get a time that's already taken." },
    {
      q: "How much is it after the free month?",
      a: "$50 a month. There's no contract: you can cancel anytime, and you take your client list with you.",
    },
    { q: "Who sees my clients' information?", a: "Only your shop. We never sell it or use it to advertise, and we never store card numbers." },
  ],

  formTitle: "Get your free month",
  formBody: "Leave your number and we'll call or text you within a day to set up a visit.",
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

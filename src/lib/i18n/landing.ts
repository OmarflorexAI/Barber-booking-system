/** Text for the landing page that sells Barber Master to Shop Owners. */

const en = {
  metaTitle: "Barber Master: online booking for your barbershop",
  metaDescription:
    "Clients scan the QR code on your counter and book on one screen, with no app and no account. Your barber gets an alert instead of a phone call. We set it up with you, and the first month is free.",
  staffSignIn: "Staff sign in",
  skipLink: "Skip to content",

  nav: { setup: "Setup" },
  navLabel: "Sections",
  navMenu: "Menu",
  navLogin: "Log in",
  navSignup: "Sign up",

  heroTitle: "Stop answering the phone in the middle of a cut.",
  heroBody:
    "Clients scan the QR code on your counter and book on their phone. Your barber gets an alert. We set it up with you, and the first month is free.",

  // Real Client reviews of the demo Shop, above the footer (reviews.tsx).
  reviews: {
    title: (shop: string) => `What clients say about ${shop}`,
    note: "Reviews left by clients after their visit.",
    rowLabel: "Client reviews, scrolling. Focus to pause.",
    anonymous: "Client",
    rated: (n: number) => `Rated ${n} out of 5`,
    with: (barber: string, service: string) => `with ${barber} · ${service}`,
    // Shown until the demo shop has three real reviews; Google reviews will replace them later.
    sampleShop: "Fresh Cuts Barbershop",
    sampleBadge: "Sample reviews",
    sampleNote: "Examples of what clients write after a visit. The shop's real reviews will show here.",
    samples: [
      { name: "Marcus T.", barber: "Carlos", service: "Skin fade", rating: 5, body: "Booked from my phone in a minute and walked right into the chair. Cleanest fade I've had in years." },
      { name: "Yesenia R.", barber: "Maya", service: "Hair design", rating: 5, body: "Maya did a design for my son's birthday and it came out perfect. He hasn't stopped showing it off." },
      { name: "Andre P.", barber: "Dre", service: "Haircut + beard", rating: 5, body: "Dre took his time on the beard and the line-up is sharp. I got a text reminder the day before too." },
      { name: "Kevin M.", barber: "Luis", service: "Hot towel shave", rating: 4, body: "Hot towel shave was relaxing. Had to wait a few minutes, but the result was worth it." },
      { name: "Luz D.", barber: "Jay", service: "Kids cut", rating: 5, body: "Jay was so patient with my little one. No crying, no stress, and a great cut." },
      { name: "Chris O.", barber: "Nia", service: "Line up", rating: 5, body: "Quick shape-up on my lunch break. Picked the time online and was out in fifteen minutes." },
      { name: "Daniel S.", barber: "Carlos", service: "Taper fade", rating: 5, body: "Moving my booking was easy from the link in the text. Carlos remembered exactly how I like it." },
      { name: "Ramon G.", barber: "Dre", service: "Haircut", rating: 5, body: "Good vibes, fair prices, and they actually stay on time. My go-to shop in the Bronx now." },
    ],
  },
  // The showcase after the hero: the demo Shop's real Barbers and haircuts, read live (showcase.tsx).
  showcase: {
    title: "See it working: a real demo shop",
    body: (shop: string) =>
      `${shop} is our demo shop. These are its barbers, its haircuts and the times they're really free. Tap one to open the booking page your clients would see.`,
    barbersTitle: (shop: string) => `Meet the barbers at ${shop}`,
    haircutsTitle: "Haircuts",
    haircutsPrev: "Previous haircuts",
    haircutsNext: "More haircuts",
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

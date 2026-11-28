---
name: Barber Master
description: A booking system for barbershops, sold to Owners on a calm near-black page that proves itself with the real product.
colors:
  ground: "oklch(13% 0 0)"
  panel: "oklch(17% 0 0)"
  raised: "oklch(21% 0 0)"
  hairline: "oklch(28% 0 0)"
  muted-ink: "oklch(71% 0 0)"
  ink: "oklch(93% 0 0)"
  barber-red: "oklch(62% 0.2 27)"
  pure-black: "#000000"
  pure-white: "#ffffff"
typography:
  display:
    fontFamily: "Hanken Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Hanken Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Hanken Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  body-lead:
    fontFamily: "Hanken Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.625
  body:
    fontFamily: "Hanken Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Hanken Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  mono-time:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.625rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
rounded:
  control: "6px"
  bubble: "12px"
  panel: "16px"
  pill: "9999px"
spacing:
  gutter: "24px"
  panel-pad: "16px"
  panel-pad-sm: "24px"
  card-pad: "32px"
  card-pad-md: "40px"
  mini-card-pad: "20px"
  section-compact: "calc(24px + 4vh)"
  section-major: "calc(48px + 8vh)"
  column: "1024px"
  wide-column: "1152px"
components:
  button-primary:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.pure-black}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "rgba(255, 255, 255, 0.85)"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.pure-white}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "rgba(255, 255, 255, 0.1)"
  nav-link:
    textColor: "{colors.muted-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "44px"
  nav-link-hover:
    textColor: "{colors.ink}"
  input-field:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
    height: "48px"
  card-black:
    backgroundColor: "{colors.pure-black}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "{spacing.card-pad}"
  card-mini:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "{spacing.mini-card-pad}"
  card-reading:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "{spacing.card-pad}"
---

# Design System: Barber Master

## Overview

**Creative North Star: "The Shop After Hours"**

A calm, near-black page lit like a barbershop after closing: grayscale ground, near-white ink, hairline borders, and dimmed photographs of real shops. Nothing on the page asks for attention except the one thing that is alive, a small barber-red dot. The page sells by showing the real product: screenshots of the demo Shop's Client pages (`demo-shop`, the home in the hero, the one-screen booking and its Done screen under How it works), made by `npm run landing:shots`. What the Barber and the Owner get is told in words only (the Owner screens are being redesigned). The visual system stays quiet around those screenshots and lets them carry the proof.

The world is the Cocoon template's grayscale grammar (MIT, rebuilt in React and Tailwind v4, never copied in), pinned by the user, plus one accent. It is a one-column, generous, Persuade-mode system: a 1024px reading column, wide 1152px panels that open to the full window on scroll, white pill actions, rounded-2xl black cards. All motion is paint-only (opacity, translate, clip) so layout never moves, and every effect has a resting final state for reduced motion, no scroll-timeline support, or no JS.

This document records the shipped landing (`/`), the legal pages (`/privacy`, `/terms`) and the 404. Since 2026-11-20 the landing and legal pages are English only, with no language switch: browsers offer Spanish speakers a translation, and the old `/es` addresses forward to the English pages. **The app (`/b`, `/m`, `/login`, `/app/*`, `/admin`)** carries the same brand in a calmer, denser "Operate" mode. Its rules were decided in the G System UI grill (2026-11-13) and live in **[App (Operate mode)](#app-operate-mode)** at the end of this file; most of that section is decided but not yet built (it lands in missions U1 to U4). The old warm-paper `:root` tokens in `globals.css` are being replaced by the achromatic app ramp described there.

**Key Characteristics:**
- Near-black grayscale ground, near-white ink, one barber red reserved for live signals (status is green, in the Client pages only).
- Hanken Grotesk for everything; JetBrains Mono only for times, prices and numbers.
- Depth by tone steps and hairlines, not shadows.
- White pill = the action; outlined pill = the quieter action.
- Wide panels clipped to the column with 16px corners that open to full width on scroll.
- Photos always dimmed under dark UI cards; product depictions are the proof.

## Colors

A strictly achromatic dark ramp with a single warm red that only ever means "live". The one "done" colour is the Client pages' green check, never a landing token.

### Primary
- **Barber Red** (`barber-red`): the pivot of the scissors mark, the pulsing "Starts here" dot on the setup timeline, and nothing else on the landing (the screenshots show the demo Shop's own accent; that is the product, not a landing token). 5.2:1 on the ground, so it would hold as text, but it is used as a signal fill, never as a button, link or heading color.

### Neutral
- **Closing-Time Black** (`ground`): the page ground everywhere inside `.landing`, also painted onto `html`/`body` so overscroll never flashes paper. Also the fill of mini cards and form fields.
- **Pure Black** (`pure-black`): the floating cards on photo panels (pricing, contact) and the photo panels' base under dimmed images. One step below the ground, so cards read as cut-outs on photos.
- **Back-Room Panel** (`panel`): reading-page contact box, hover fill of the mobile menu button.
- **Raised Chrome** (`raised`): the highlighted "new" row and the text bubble inside product cards, the form's error notice.
- **Hairline** (`hairline`): every border in `.landing` by default (set in the base layer), section dividers, the facts grid's 1px gaps, the header's scrolled underline.
- **Ash Gray** (`muted-ink`): secondary text, nav links at rest, captions, timeline bodies. Lifted to 71% (user: the page felt too dark, 2026-11-15) so it stays at least 6:1 on every landing surface.
- **Barber-Cape White** (`ink`): primary text, focus ring, selection fill (with ground text).
- **Pure White** (`pure-white`): the primary pill's fill, headings set on photos, check marks on pricing cards.

On photos and over cards, white is used at fixed alphas rather than new tokens: `/80` for body on photos and the screenshot captions, `/30` for pill and link-underline strokes, `/25` for hovered field borders and the error notice, `/14` for the screenshots' inner rim, `/10` for borders inside dark cards.

Product depictions are real screenshots (`shot.tsx`, `public/landing/shots/`): the Client pages at Pixel 7 size in their **dark** theme, so they sit on the near-black page. AVIF and WebP with a JPEG fallback, 400 and 800px wide; only the hero's loads eagerly. They are pictures of the product, not landing tokens: re-run `npm run landing:shots` when the Client pages change.

### Named Rules
**The Live Signal Rule.** Barber red marks only something alive: the pivot, a pulsing live dot, a "new" dot, the now line. A confirmed state (the booked check) is green (`--c-success`), never red. Never a button, link, heading, border, error or decoration. If it isn't a status, it is grayscale.

**The No Tint Rule.** The ramp is achromatic (chroma 0). Do not warm or cool the grays; the photos bring the only other color.

## Typography

**Display Font:** Hanken Grotesk (Google Fonts, with ui-sans-serif, system-ui)
**Body Font:** Hanken Grotesk
**Label/Mono Font:** JetBrains Mono (Google Fonts), tabular, for times, prices and numbers only

**Product-wide (decided in G, 2026-11-13; swap lands in U1).** The user chose these two Google Fonts from a specimen (`.impeccable/review/fonts/specimen.html`, gitignored) to replace Geist and Geist Mono across the whole product, the landing included. Until U1 ships, the landing still renders Geist; the sizes, weights and tracking below were tuned on Geist and are re-checked on Hanken Grotesk at the swap (keep the steps, adjust tracking if headings look loose or cramped).

**Character:** One grotesque doing every job, tightened as it grows (headings carry negative tracking from -0.025em to -0.035em) and set in medium or semibold. Mono appears as tabular numerals, the way a booking screen shows a time or a price.

### Hierarchy

Sizes step up at breakpoints rather than fluidly; the frontmatter holds the phone size.

- **Display** (500, 2.25rem / 3rem at 640px / 3.75rem at 1024px, 1.08, -0.035em, balanced): the one h1 per page. The legal pages use the same weight and tracking at up to 3rem; the 404 sets two languages stacked at 1.875rem to 3rem, line-height 1.12.
- **Headline** (600, 1.875rem / 2.25rem at 640px, 1.1, -0.03em): section h2s. Pricing's price line ("Free") uses this voice at 2.25rem with room reserved for two lines so card dividers align.
- **Title** (600, 1.25rem / 1.5rem at 640px, 1.375, -0.015em): How-it-works step titles and the setup timeline's step titles (1.25rem). Smaller card titles use 1.125rem semibold at -0.02em; legal h2s 1.25rem to 1.5rem semibold at -0.015em.
- **Body lead** (400, 1.125rem, 1.625): the hero subline, Why's lead (in ink, medium), contact intro.
- **Body** (400, 1rem, 1.625, `muted-ink`): section copy, kept to 48 to 65ch. Legal reading text runs 1.7 line-height at ink/80, inside a 68ch article.
- **Label** (500, 0.875rem): buttons, nav links, form labels, timeline "when" lines.
- **Mono time** (JetBrains Mono 400, 10px, tabular): slot times, durations and prices inside product cards only.

### Named Rules
**The One Family Rule.** Hanken Grotesk sets every word in the product, landing and app alike. Hierarchy comes from size, weight (400/500/600) and tracking, never from a second display face.

**The Mono Means Time Rule.** JetBrains Mono appears only where a booking screen would show a time, a duration, a price or a count (tabular figures, so columns of numbers line up). Never for body, labels, headings or decoration.

## Layout

A centered 1024px column (`max-w-5xl`) with 24px gutters holds text, nav and footer. Wide panels run on a separate 1152px column with a 16px pad (24px from 640px). Section rhythm is viewport-aware: compact bands use `calc(24px + 4vh)` top and bottom, major sections `calc(48px + 8vh)`. Anchor targets carry `scroll-mt-20` so the sticky header never covers a heading.

Recurring arrangements, all from the template's one-page grammar:
- **1/3 + 2/3 split:** heading in the first column, content in the other two (Why, FAQ, and pricing on its photo where the two cards take the second and third thirds at the same size, rows aligned by subgrid; from 768 to 1023px the heading spans the width with the cards side by side below).
- **Steps beside proof:** How it works is a ruled, numbered list of four steps with a black photo panel beside it from 1024px (sticky), under it on phones, holding two screenshots offset in height.
- **Bordered grid:** 2 columns on phones, 3 from 768px, hairlines drawn by 1px gaps over the border color (the six facts, inside the Why section).
- **Sticky-heading timeline:** the heading column sticks at 128px from the top from 768px while the timeline scrolls.
- **Centered card:** the contact form in a 672px card.

Breakpoints are Tailwind's (640, 768, 1024) plus a 400px step for the pill label's padding. Every interactive target is at least 44px tall; form fields and the send button 48px. No sideways scroll at 360 to 1440px in either language.

### Named Rules
**The Still Layout Rule.** Scroll effects move only opacity, translate and clip. Content boxes never change size or position in flow; the nav contracts by clip and translate, not by changing its box.

**The Final State Rule.** Every animated element is defined at rest first. Without scroll-timeline support, under reduced motion or with JS off, the page shows each element in its final state.

## Elevation & Depth

The system is flat and tonal, lifted off pure black but kept dark (user, 2026-11-15): ground oklch 13%, band 15.5%, panel 17%, raised 21%, hairline 28%. Sections are separated by tone, never by a full-width line: `.l-band` rises from the ground to the band tone and back over 160px at each end, the footer is its own flat surface one step below the ground (`.l-foot`, oklch 10%) under one white/10 hairline, with no fade into it (user, 2026-11-16); photo panels keep their own straight edges and are never faded or masked. Cards on photos are panel-toned with a white/14 hairline, white/24 along the top. Two glass surfaces: the header capsule (ground at about 66 to 70%, blur 24px, saturate 1.7, the backdrop dimmed so links keep 4.5:1 over bright screenshots; a rim brightest at the top left and a glint 1px inside) and formerly the contact card, which is now solid (user, 2026-11-16: only the background moves): opaque panel tone, no blur, an opaque rim rising along the top, inner top highlight and bottom shade, only a 200ms rim brighten on focus-within. Every FAQ text is white. FAQ and Contact share one Velaris band (`src/components/ui/velaris.tsx`): a slow WebGL noise gradient in dark graphite and steel only (no red; user, 2026-11-15), reading `--l-bg` so its top edge fades into the ground while its bottom stops on a straight edge above the footer, pattern anchored to the top and canvas height stepped so opening a FAQ answer never redraws or flashes it, its WebGL context released off-screen (`releaseOffscreen`); the same gradient fills the hero panel behind the phone (`.hero-velaris`, panel tone, a CSS gradient until the canvas draws; the old drifting glow circles are gone, user 2026-11-16), still under reduced motion, a CSS gradient without WebGL. It is the section background only, never inside a card. Photos are darkened by top-down black gradients or held at 55% opacity on black.

### Shadow Vocabulary
- **Top glow** (`box-shadow: 0 -20px 50px -15px rgba(255,255,255,0.05)`): the contact card only, a faint light from above, paired with a radial top highlight (`radial-gradient(80% 50% at 50% 0%, rgb(26,26,26) 0%, transparent 70%)`); the pricing cards have none (removed 2026-11-16).
- **Product shot** (`.l-shot` in globals.css): a screenshot cut to a phone screen's corners (11% / 5%) with a white/14 rim drawn inside. No device chrome: the fake hero phone was retired on 2026-11-27 (it was a hand-made mirror of `/b`). The hero's shot alone carries a soft offset shadow and rises in once on load (translate and opacity, from already visible).

### Named Rules
**The Tone Not Shadow Rule.** Separate surfaces by stepping the ramp and drawing a hairline. Drop shadows are not part of the vocabulary, with exceptions (user, 2026-11-15): the hero screenshot's soft shadow, the contracted nav and its menu, the lead form's focus glow, open select list and the Send pill's hover glow.

## Shapes

Soft but not bubbly. Panels and cards share one corner (16px). Actions and labels are full pills. Small controls inside cards and text links' focus areas use 6px. Wide panels are a background layer clipped with `clip-path: inset(...) round 16px` to the 1152px column; on scroll the clip opens to the full window with square corners (user-accepted approach, 2026-11-12). The scissors mark is drawn in currentColor strokes and fills on a 32px grid; icons are 24px line drawings in one 1.5px round-capped stroke.

### Named Rules
**The One Corner Rule.** Anything that holds content (panel, card, photo box, form card) is 16px. Anything you press or read as a tag is a full pill or a 6px control; the lead form's fields, select and error box use 10px (user, 2026-11-15). No other radii outside product depictions.

## Components

### Buttons
Two pills, one meaning each: confident and plain.
- **Shape:** full pill (9999px), at least 44px tall, 20px side padding, 0.875rem medium, no wrapping.
- **Liquid metal button** (`src/components/ui/liquid-metal-button.tsx`, user's component, 2026-11-15): a black pill inside a moving silver ring (@paper-design/shaders, loaded only near the screen, disposed when it leaves, a still CSS ring without WebGL or under reduced motion). The primary action everywhere on the landing: "Talk to us" in the nav (38px, `size="sm"`, a 44px hit area) and the phone menu, and the form's Send. The pricing cards use the arrow button instead (`src/components/ui/arrow-button.tsx`, `.arrow-btn`; user, 2026-11-16): a 48px pill, light for Free and raised-dark with a hairline for $50, label plus an arrow whose shaft grows into the chevron on hover or focus (0.2s, no slide under reduced motion). A real `<a>` or `<button>` named by its visible text; ripple and a speed burst on press.
- **White pill:** white fill, black text; the 404's home links. Hover drops the fill to 85% white over 200ms.
- **Text link:** the nav link style (muted to ink, a 1px hairline drawing out on hover), used for the hero's "See how it works" beside its white pill.
- **Focus:** one ring everywhere, a 2px solid ink outline at 2px offset on `:focus-visible`.

### Cards / Containers
- **Panel card:** panel fill, white/14 hairline brightening to white/24 along the top, 16px corners, 32px padding (40px from 768px), used on photo panels. Pricing cards add a radial top highlight in the raised tone; their header and list are split by a white/14 rule.
- **Product proof:** real screenshots only (see Product shot); no hand-drawn product cards. The old mini cards and their example data were cut on 2026-11-27.
- **Reading card:** panel fill, hairline border, 16px corners, 24 to 32px padding (legal pages' contact box).

### Inputs / Fields
- **Style:** dark inset fill, 1px border brighter along the top, 10px corners, 48px tall, 16px text (prevents iOS zoom), muted placeholder; hover brightens the border, focus adds a brighter border and a soft white ring and glow (200ms); a field left wrong gets a dashed brighter border, not red; labels sit above in 0.875rem medium ink with "(optional)" in muted 13px.
- **Hover / Focus:** border lifts to white/25 on hover; on focus the border turns ink and the shared 2px focus ring appears.
- **Select:** native select with appearance removed, a line chevron at the right and a hidden placeholder option. Where `appearance: base-select` is supported the open list is an opaque panel with the nav's rim, 44px rows and a check on the chosen row, 6px from the field; elsewhere the native picker.
- **Error:** a neutral notice (raised fill, white/25 border, 10px corners, a top highlight, line icon, `role="alert"`), not red: red stays a live signal.

### Navigation
Floating glass bar (after raycast.com, user 2026-11-15). The sticky header is a fixed 80px box holding a centered capsule: liquid glass: ground at about 66% with a 24px blur, saturate 1.7 and a dimmed backdrop, a 1px rim brightest at the top left, and a glint 1px inside (top highlight line, bottom shade, sheen). Wordmark left; four section links centered as muted 0.875rem text; hover turns a link to ink and draws a 1px line from the centre, 60% of the word wide, 4px below, in 180ms (no hover box); the other language as a text link and the liquid metal "Talk to us" on the right. Scrolling down contracts the bar (64px to 52px tall, 96px narrower on each side from 1024px, 10px below that) and darkens it to about 70% with a soft shadow; scrolling up, or being within 24px of the top, opens it again (`nav-scroll.tsx`). The move is 480ms cubic-bezier(0.22, 1, 0.36, 1) on clip and translate only, so nothing in the page shifts; under reduced motion the states swap without animation. Below 768px the links fold into a matching glass card under the bar (48px rows, full-width white pill), closed by Escape, outside tap or a link tap; an open menu holds the bar open. Legal pages and the 404 use a static header with only the wordmark and the language link.

### FAQ disclosure
Native `details` in a hairline-ruled list, one open at a time, the first open on load. Question in 1rem to 1.125rem medium ink; a 20px line plus rotates 45 degrees into a cross and turns ink when open; the answer unfolds to its height over 300ms.

### Wide Panel (signature)
A full-width background layer (gradient or photo) clipped to the 1152px column with 16px corners, content in the column above it. On scroll it opens to the full window: the hero over the first 50vh of page scroll, pricing as it crosses the viewport. Only the clip animates.

### Live Dot (signature)
An 11px (or 8px) barber-red dot with a red ring that scales to 2.6x and fades over 2s, running only while on screen. Still under reduced motion. The only repeating animation in the system.

### Brand mark
"Open scissors": two finger rings and tapered blades in currentColor crossing at a barber-red pivot with a knockout ring in the ground color. The wordmark pairs it (28px) with "Barber Master" in Hanken Grotesk semibold (Geist until the U1 swap), 17px, -0.02em. Source of truth: `public/brand/mark.svg`.

### Motion
Easing is a quick-out curve (`cubic-bezier(0.2, 0.8, 0.2, 1)`) for reveals and arrivals, an expo-out (`cubic-bezier(0.16, 1, 0.3, 1)`) for the hero screenshot's entrance, the FAQ and the live ring. Blocks fade up 24px over their first 180px in view; the How-it-works photo fades in from 5%. React `<ViewTransition>` is used only for moving between pages (12px rise plus fade); the header holds still on its own layer above it. Reduced motion sets every view transition to 0s.

## Do's and Don'ts

### Do:
- **Do** keep every surface on the achromatic ramp (ground, panel, raised, hairline) and step it to separate layers.
- **Do** use barber red only for live signals: pivot, live dot, "new" dot, now line. The booked check is green.
- **Do** make the liquid metal button the primary action in the nav and the form; the pricing cards use the arrow button.
- **Do** set every heading in Hanken Grotesk with negative tracking (-0.025em to -0.035em) and keep body text in muted ink at 48 to 65ch.
- **Do** show the real product as the proof: real screenshots of the Client pages (re-shot with `npm run landing:shots`), never a hand-made mock. Describe in words what has no screenshot yet.
- **Do** use the one focus ring (2px solid ink, 2px offset) on every interactive element, and at least 44px targets.
- **Do** animate only opacity, translate and clip, behind `@supports (animation-timeline: view())` and `prefers-reduced-motion: no-preference`, with the final state as the default.
- **Do** ship every string in English and Spanish at equal visual weight.

### Don't:
- **Don't** use barber red for buttons, links, headings, borders or error states.
- **Don't** add pill labels (eyebrows) above headings. The last two were removed with the merged sections on 2026-11-27.
- **Don't** add drop shadows for elevation; use a tone step and a hairline.
- **Don't** introduce a second display face, or use JetBrains Mono outside times, durations, prices and counts.
- **Don't** show photos at full strength behind text; darken them with a black gradient or hold them at 45% on black.
- **Don't** imply customers, results or prices: no logo bars, testimonial cards, rating stars or number counters. The only prices are "first month free" and then $50 a month.
- **Don't** animate layout properties or leave anything hidden until a script runs.

## App (Operate mode)

Decided in the G System UI grill (2026-11-13, all answers confirmed by the user; the record is in `progress.md` → "G grill answers"). This covers every screen that is not the landing: the Client pages `/b/<shopSlug>` and `/m/<token>`, `/login`, the staff app `/app/*` and the Platform admin panel `/admin`. Per-area direction contracts live in `.impeccable/surfaces/` (`src-app-b-shopslug.md`, `src-app-m-token.md`, `src-app-app-day.md`, `src-app-app-owner.md`, `src-app-app-me.md`, `src-app-admin.md`).

**Build status (updated 2026-11-26).** Shipped: the Client pages (`/b`, `/m`) and the landing (real screenshots since 2026-11-27); U1 (theme tokens, the theme switch, the product-wide fonts, `/login`); U3a (the `/app` shell and Today); U2 (the Owner Dashboard, Settings, and the Shop tab `/app/shop`). Barbers no longer sign in (PLAN.md M6, 2026-11-14), so U3b "Barber Me" became the Owner's Barber profiles under the Shop tab. **Not built:** U4, the Platform admin panel `/admin` (the link is hidden by `ADMIN_PANEL_READY = false` in `src/app/app/_shell/staff.ts`).

**The staff app wears the Client pages' iOS recipe (2026-11-19).** There is no second system: `.staff-page` on the shell root takes the `.client-page` tokens (lit grey ground with aura, white/graphite cards, `--c-rim`, `--c-depth`, glass, glossy ink capsule). Staff-only rules live in the `globals.css` block "Staff app (premium)": a frosted-glass sidebar (`.staff-rail`) and phone tab bar (`.staff-tabbar`), the active rail row as a raised capsule (`.rail-on`), every `.card-depth` card with the `.c-card` finish, `btn-primary` / `btn-ghost` as the glossy ink and raised white capsules, and `.seg` / `.seg-thumb` as the iOS segmented control. In dark, `.staff-page` steps `--data` to 78% and `--data-soft` to 60% so the data stays readable on the lighter cards. Charts draw each bar inside a capsule track (`--s-seg-track`) that clips it, with the counts in a row above (week chart and both drill-down sheets). **Still open:** Settings' rows and Today's list sit straight on the ground; by this recipe they belong in one `.c-card` each (grouped list, inset separators). Where the older rules below say "flat" or "hairline rows on `--paper`", the iOS recipe wins in the staff app.

**Simplified flow (decided 2026-11-26, not built yet).** The PRD section "Simplified flow" has the full list (R1–R41). It changes **layouts and colors only**; the iOS recipe above, the fonts, the shapes and the motion rules all stay. What it changes for design:
- **Per-Shop accent color.** Each Shop picks one of **8 preset accents** (barber red as the default, royal blue, gold, emerald, and four more). There is no free color picker. Every preset must pass contrast in both light and dark on the `.client-page` ground. On the Client pages the accent replaces the ink capsule as the color of the primary buttons, the chosen day and time, and highlights. **Updated by the user 2026-11-27 (twice): the three reference mockups set the COMPOSITION and COLORS of every page; the premium Apple UI stays everywhere.** Take from the references: the layout and order (photo heroes, a big centered Shop name, Barber cards with photo, specialties, availability and a "Book with" button, haircut photo tiles at the bottom, step indicators, colored status tiles in blue/green/amber/red, a payment column with method icons, a day-summary money card) and color roles (red main buttons, green/amber/red status). Do NOT take their rendering: no glows, neon edges, colored outer shadows or stacked effects. Every surface keeps the iOS recipe (`.c-card`, `--c-rim`, `--c-depth`, glass, glossy capsules, the existing shadows and motion). Kept rules: no ratings or made-up counts, Hanken Grotesk, 44px taps, reduced motion, transform/opacity animation. Demo-shop Barbers use credited free stock portraits (user, 2026-11-27). The landing hero has no phone and no screenshot: a full-bleed barbershop photo behind the headline and one red button.
- **Client home `/b/<shopSlug>`:** one scroll with no bottom bar. In order:
  1. a cover photo hero with the logo, tagline and main button
  2. a row of Barber cards (photo, nickname, specialties, real availability, a "Book with <name>" button)
  3. a grid of haircut cards (photo or a name-only tile)
  4. an Offers strip
  5. a footer with address, phone, email and social icons
- **Booking:** one scrolling screen (Barber → haircut → 14-day row → free-time grid → summary → note → name and phone) with a sticky primary button. The 4-step `c-pager` is retired.
- **Owner shell:** five tabs, **Home · Bookings · Clients · Services · Profile**, replacing Today · Dashboard · Shop · Settings. Five labels must fit a 360px tab bar. Services has a Haircuts | Offers segmented control (`.seg`).
- **Landing (2026-11-27, second pass):** no phone and no screenshots. The premium sections stay as they were (How it works keeps its rail). A showcase composed like the reference shows demo-shop's real Barbers (photo, specialties, live availability, a working "Book with" button) with its haircuts below; the buttons open `/b/demo-shop/book` with the Barber or haircut picked (user reversed the "no /b/ links" rule). "Navigation per role" below describes the current build until step 4 ships.

Restyle vs rebuild (history): `/b`, `/m` and `/login` were **restyled** (their logic and e2e tests kept); `/app/day` was **rebuilt** inside the new shell (its server actions kept).

**Scene.** A Barber glances at a phone between cuts, under bright shop lights, clippers in one hand. A Client books on a small phone on the train or at the counter. An Owner checks the week on a phone at the chair or on a laptop at home at night. That is why the app is light by default, follows the phone, and keeps the landing's dark as the night option.

### App colors: two achromatic ramps, one red

Six tokens, defined on `:root` in `src/app/globals.css` for light and redefined for dark. Components use only these (through Tailwind's `--color-*` aliases); no hex or oklch values in components.

| Token | Role | Dark value (exact) |
| --- | --- | --- |
| `--paper` | The page ground behind everything. | `oklch(6% 0 0)` |
| `--surface` | Cards, sheets, the tab bar, the sidebar, inputs' fill where they sit on paper. | `oklch(11% 0 0)` |
| `--ink` | Primary text, icons, the primary pill's fill in light, the focus ring. | `oklch(93% 0 0)` |
| `--muted` | Secondary text: durations, labels, captions, finished rows. At least 4.5:1 on both `--paper` and `--surface`. | `oklch(64% 0 0)` |
| `--line` | Every hairline: row dividers, card and input borders, the tab bar's top edge. | `oklch(18% 0 0)` |
| `--red` | Barber red, live signals only (see below). | `oklch(62% 0.2 27)` |

- **Light** is the same six roles on a light, strictly achromatic ramp (chroma 0: no warm paper, no cool blue-gray). The exact light values live in `globals.css`; this file does not repeat them so the two can't drift. The pre-G warm tokens (`#f6f3ee` paper and friends, `--accent`) are retired.
- **Dark is the landing's ramp, not a second dark palette.** If a screen needs a third surface step (a pressed row, a sheet over a surface), the landing's raised step `oklch(14% 0 0)` is the dark value: add it as a token in both themes in `globals.css` first, never hard-code it.
- The No Tint Rule and the Tone Not Shadow Rule apply unchanged: separate layers by a tone step and a `--line` hairline. Two exceptions, both soft and both light mode only (dark separates by the raised tone step): a bottom sheet may carry one soft shadow if a tone step alone doesn't separate it, and **cards** (Dashboard and Settings cards) may carry one very soft, low shadow for depth (user, 2026-11-13). Nothing else in the staff app gets a shadow. **The Client pages (`/b`, `/m`) are the deliberate exception** (user, 2026-11-17, "Apple style, stronger shadows and depth"): they use layered depth in both themes, as recorded in [Client pages](#client-pages-b-and-m) below.

### Client pages (`/b` and `/m`)

Shipped. Source: the `.client-page` blocks and `.c-*` classes in `globals.css`, `src/app/b/[shopSlug]/booking-flow.tsx`, `src/components/slot-picker.tsx`. `.client-page` redefines `--paper`, `--surface`, `--raised`, `--line`, `--muted` for the Client pages only (the six-token table above still holds elsewhere); both themes follow the theme switch.

- **Status colour.** The booked check (and `/m`'s confirmed check) is green: `--c-success`, light `oklch(64% 0.17 150)`, dark `oklch(72% 0.19 150)`. Red stays only on live signals (the now line, the new-Booking dot). Errors stay a neutral notice.
- **Light ground.** A cool grey, lighter at the top, with three static, low-chroma blobs (the ground never animates; user, 2026-11-17) (white, cool blue-grey, a faint warm sand; never violet). Cards are white, 20px radius, on five-layer shadows (rim, inner glint, contact, key, ambient: `--c-depth`, `--c-depth-hi` on hover).
- **Dark ground.** Charcoal, not pure black: `--paper` `oklch(12.5% 0.005 262)`, a cool light from the top, three dim blobs. Elevation is a lighter surface (`--surface` 30.5%, `--raised` 36.5%) plus top-lit hairline rims and soft contact shadows, not heavier black shadow.
- **One screen, no steps (2026-11-27).** `/b/<slug>` is the one-scroll home (`home.tsx`); `/b/<slug>/book` is one scrolling form (Barber → haircut → 14-day row → times → summary → note → details) with a sticky button that names the time ("Confirm for 9:00 AM"). The old step indicator (`.c-pager`) is retired. On the Client pages the Shop's accent (`[data-accent]`) colours the primary button, the chosen day and time, and highlights.
- **Calendar and times.** The chosen day crossfades its accent in (no spring pop), with days that have no free time dimmed. The times list stays mounted and dims while the day changes. Days and hour tiles have no press scale: only a whole-pixel lift or sink, so text stays crisp. The time card (`.c-timecard`) is one card with the week and the times side by side from 768px.
- **Barber rows.** One card of rows, not a card per row. Each row has a monogram avatar disc (`.c-avatar`; a photo where the Barber has one), "any barber" is an inverted disc (`.c-avatar-any`), and prices are tabular sans (`.c-price`), not mono. The sticky button sits in a glass dock (`.c-dock`: 86% surface, blur 28px, lit top rim, lifted shadow).
- **Desktop (>= 1024px).** A 38rem column, h2 22px (`.c-h2`), 48px buttons.
- **Landing screenshots.** The landing pictures the Client pages with real screenshots (`npm run landing:shots`); re-run it after a visible change to `/b`.
- **Motion.** Animate only `transform` and `opacity`. Respect reduced motion (final state, no sheen, no spinner). No overshoot curves on app screens.

### Theme switching

- **Default:** follow the phone (`prefers-color-scheme`). With no saved choice, a phone in light mode gets light and a phone in dark mode gets dark.
- **Switch:** a sun/moon icon button in the header of every app screen, at least 44px. It shows the theme you would switch to (moon in light, sun in dark), is a toggle button with one fixed EN/ES name ("Dark mode" / "Modo oscuro") and `aria-pressed` = dark (a toggle's name must not change with its state), and tapping it flips the theme and saves the choice.
- **Saved** in a cookie, the same way `lang` is, so the server renders the right theme.
- **No flash.** The first paint is already in the right theme: the saved choice is rendered on `<html>` by the server, and with no cookie the CSS media query decides, so no script has to run first. The browser `theme-color` follows the theme.
- **Always dark, no switch:** `/login` (the bridge from the landing, in the landing's look), the landing, the legal pages and the 404.

### App typography

Hanken Grotesk for every word **and every number** (2026-11-18): like the Client pages, the staff app (`.shell`) remaps `--font-jetbrains` to Hanken and sets tabular figures, so times, prices, durations and counts read in the landing's face and still line up. `font-mono` stays in the markup as the "this is a time/price/count" marker (it renders Hanken here); nothing in the app renders monospace. Names, labels and buttons were never mono.

- **Body 16px** (1rem), line-height about 1.5. Also every input's text size (no iOS zoom).
- **Headings ≤ 1.5rem** in the app, semibold, light negative tracking. A fixed rem scale (no fluid type), steps about 1.2 apart: page title 1.5rem, section 1.25rem, row title 1rem semibold, meta 0.875rem.
- **Labels** 0.875rem medium. Nothing below 0.75rem, and 0.75rem only for tags.

### Density and size

- Booking rows **≥ 56px** tall; Settings and list rows the same.
- Buttons **≥ 48px** tall; icon buttons and toggles ≥ 44px.
- Content column: phones get 16px side gutters; Settings and Me pages hold a reading column (about 640px) on desktop; Day/Today and the Dashboard use the full width on desktop.
- Lists are hairline-ruled rows on `--paper` or inside one `--surface` card, not a card per row.
- No sideways scroll at 360px. Phones first for Clients and Barbers; Owners phone-first but laid out properly on desktop; Platform admins desktop-first, usable on a phone.

### The Live Signal Rule in the app

Barber red means only "alive". A confirmed state is green (Client pages, below):

- **The now line** across Day/Today at the current time (a red line with a small red dot at its start), only on today's date.
- **The new-Booking dot** on a row that arrived since the Barber last looked.

Everything else is grayscale. In particular the **"Paid online" tag is gray**, with a small card icon (a gray pill with `--line` border, `--muted` or `--ink` text), never red. Errors are not red. Cancel and remove are not red. Selected states, links and active tabs are not red.

### App buttons

- **Primary:** a full pill, at least 48px tall, **black with white text in light, white with black text in dark** (`--ink` fill, `--paper` text). One primary per view.
- **Secondary:** an outlined pill (`--line` border, `--ink` text), hover fills one tone step.
- **Destructive (Cancel a Booking, Remove a Barber, Cancel a Shop):** a **gray** pill or a gray sheet row, never red, and always behind a **confirm step** that says what happens (for example whether the Client is refunded and texted). The confirm's own button is the primary pill with the plain verb ("Cancel booking" / "Cancelar cita").
- Disabled: 40% opacity, no hover. Loading: the label stays, a small inline indicator replaces the icon, and the button can't be pressed twice.
- Focus: the one ring (2px solid `--ink`, 2px offset) on everything.

### Navigation per role

| Role | Phone | Desktop (≥ 1024px) | Sign out |
| --- | --- | --- | --- |
| Owner | Bottom tabs **Today · Dashboard · Shop · Settings** (ES **Hoy · Resumen · Barbería · Ajustes**) | A **left sidebar** with the same items | Bottom of **Settings** |
| Platform admin | `/admin` top nav **Shops · Failures · Access log** (wraps or scrolls on a phone) | Same top nav | In the top nav |

- Barbers don't sign in (retired in PLAN.md M6). The Owner manages each Barber's profile, hours and photos from the **Shop** tab. `/app/me` redirects to Settings, and a leftover Barber-only login sees an "ask your Owner" screen.
- **The Shop tab (`/app/shop`)** is where the Owner manages the Shop: the Shop card (cover, logo disc, name, address, booking link + Copy, an "Edit Shop profile" row), the Barbers (one grouped `.c-card` list: `.c-avatar` photo or initials, name, their Services and prices or "Not bookable yet", up to three gallery thumbnails then "+n", a chevron to the profile and a gray Delete), **Add Barber** as the view's one primary, and the Services (one grouped list: name, minutes, price or the range across Barbers, a live special as a quiet tag) with "Edit Services" as a ghost button. Shop profile, Services & prices and the Barber profiles still live at `/app/settings/...` but belong to this tab: the tab stays marked there and their back link says "Shop". Settings keeps hours, rules, blocklist, payments, texts, Telegram, link, export and sign out.
- Four tabs fit a 360px phone with no sideways scroll; each tab is a full quarter of the bar (≥ 44px).
- A Platform admin who is also Shop staff gets a switch between `/admin` and `/app` in the top nav (and in Settings on the `/app` side).
- **After sign-in:** Owner → Today, Platform admin → `/admin` (or `/app` when also Shop staff).
- Tabs: icon (24px line) plus a label in both languages, the active tab in `--ink` with a filled icon, the others `--muted`. The tab bar sits on `--surface` with a `--line` top edge and respects the phone's safe area.
- Every app header holds: the page or Shop name on the left; the theme switch on the right. The Owner app picks its language on Settings → Language (a row in the Settings list showing the current language, opening a list of languages, each named in itself, with a check on the chosen one), not in the header or sidebar; login, `/setup` and the Client pages keep their EN/ES button.
- In the desktop sidebar the theme switch lies down when the panel is open and stands up in the collapsed rail. It changes shape only out of sight (under the panel's clip, see `.sidebar-moving` in `globals.css`); its thumb never slides between the two shapes.

### Bottom sheets for row actions

Tapping a Booking row opens a **bottom sheet** (a real `<dialog>`, not a custom overlay): the Client's name, Service, time and paid status on top, then full-width 56px action rows (Day: **Arrived · No-show · Move · Cancel**, plus tap-to-call). Destructive rows are gray and lead to the confirm step inside the same sheet. The sheet closes on the backdrop, Escape, a swipe down or after an action; focus returns to the row. It slides up with a transform in about 200ms and appears instantly under reduced motion. On desktop the same content and order can sit in a centered dialog. Modals are not used for anything a sheet or an inline section can do.

### States

- **Loading:** skeletons shaped like the real layout (rows, cards, the bar chart's outline) in a `--line`/`--surface` tone, with a slow opacity pulse that stops under reduced motion. **No spinners** in content.
- **Empty:** **one sentence plus the one next action** (for example "No bookings today." + "Add walk-in"). No illustrations, no "nothing here".
- **Error:** a **neutral notice** next to the action that failed (a `--surface` box, `--line` border, 6px corners, a line icon, `role="alert"`), saying what happened and what to do next in plain words. The user's input is kept. Never red.
- Engine `BookingError` codes map to these messages in EN and ES; a slot that was just taken is a normal, calm state, not an error page.

### Shape, icons and motion in the app

The landing's shapes carry over: 16px for cards and sheets' top corners, full pills for buttons and tags, 6px for inputs and small controls. Icons are 24px line drawings in one 1.5px round-capped stroke. Motion is state only, transform and opacity, in three timings (tokens in `globals.css`): `--dur-fast` 150ms for press and hover, `--dur-base` 240ms for most moves and entrances, `--dur-slow` 420ms for large layout moves (the sidebar collapsing, sheets), with the final state as the default and nothing hidden until a script runs. The wide-panel, scroll-timeline and live-ring effects are landing-only.

### App Do's and Don'ts

#### Do:
- **Do** build every app color from the six tokens, in both themes, and check each screen in light and dark at 360px and 1440px, EN and ES.
- **Do** keep red to the now line and the new-Booking dot. The booked check is green (`--c-success`).
- **Do** make the black (light) / white (dark) pill the one primary action per view, at least 48px tall.
- **Do** set times, prices and counts in Hanken Grotesk with tabular figures (`font-mono` in the app renders Hanken), like everything else.
- **Do** give date and week steppers one segmented pill (‹ | label | ›, hairlines between, `card-depth`), title left and pill right from 640px; Today and Dashboard share it. Desktop Booking cells on Today use the Dashboard card treatment (16px corners, `card-depth`).
- **Do** put row actions in a bottom sheet and destructive actions behind a confirm that says what happens to the Client and their money.
- **Do** give every list a skeleton, an empty state (one sentence + one action) and a neutral error that keeps the input.
- **Do** keep the theme switch on every app screen, and render the saved theme with no flash.
- **Do** use the PRD's terms in the copy: Shop, Owner, Barber, Client, Booking, Walk-in, Service, Platform admin.

#### Don't:
- **Don't** make "Paid online", errors, Cancel, Remove, links or the active tab red.
- **Don't** add a warm or cool tint to the light ramp, or a second dark palette.
- **Don't** put headings above 1.5rem in the app, or rows below 56px, or buttons below 48px.
- **Don't** use spinners in content, or empty states without a next action.
- **Don't** open a modal where a sheet or an inline section works, or a card per row where a ruled list works.
- **Don't** show goals, targets, trend lines or invented numbers on the Dashboard; show this week's real counts beside last week's.
- **Don't** let `/login` follow the theme: it stays dark.

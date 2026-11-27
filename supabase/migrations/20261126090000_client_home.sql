-- Simplified flow (PRD "Simplified flow", R5/R7/R17/R39): the data the new Client home
-- page at /b/<shopSlug> shows. Photos and social links are https links or null, like
-- logo_url / cover_url (M5). Descriptions and taglines follow Q35: one language may be
-- empty, Clients see the written one; no auto-translation. Grants and RLS are table-level
-- (20261106191320_rls.sql), so the new columns are covered the same way as their
-- neighbours, and none of them is on the Owner-blocked list in shops_billing_guard.

alter table public.services
  add column photo_url text check (photo_url is null or photo_url ~ '^https://'),
  add column description_en text not null default '' check (char_length(description_en) <= 300),
  add column description_es text not null default '' check (char_length(description_es) <= 300);

alter table public.shops
  add column tagline_en text not null default '' check (char_length(tagline_en) <= 120),
  add column tagline_es text not null default '' check (char_length(tagline_es) <= 120),
  -- The 8 preset accent keys in src/lib/accents.ts (R39); the colors live in the UI.
  add column accent text not null default 'red'
    check (accent in ('red', 'blue', 'gold', 'emerald', 'violet', 'orange', 'teal', 'rose')),
  add column instagram_url text check (instagram_url is null or instagram_url ~ '^https://'),
  add column facebook_url text check (facebook_url is null or facebook_url ~ '^https://'),
  add column tiktok_url text check (tiktok_url is null or tiktok_url ~ '^https://'),
  add column youtube_url text check (youtube_url is null or youtube_url ~ '^https://'),
  -- The public contact email in the Client page footer (not the Owner's sign-in email).
  add column contact_email text
    check (contact_email is null or (char_length(contact_email) <= 254 and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

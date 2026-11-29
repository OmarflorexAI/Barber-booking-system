-- First sign-in: the Owner lands on /app/welcome once. The auth callback stamps this column
-- the first time it sends them there; null means "has not seen the welcome checklist yet".
alter table public.shop_members add column welcome_seen_at timestamptz;

-- People who already have a login have long since found their way around.
update public.shop_members set welcome_seen_at = now() where welcome_seen_at is null;

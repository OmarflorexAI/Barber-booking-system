-- Client reviews of a Shop and its Barbers. Only a Client with a real, finished
-- Booking can leave one (the engine checks that through the /m manage link),
-- at most one per Booking. Owners can hide a review; nothing is ever made up.

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  booking_id uuid not null unique references public.bookings (id) on delete cascade,
  barber_id uuid not null,
  client_id uuid,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 280),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  -- Same Shop-scoped composite keys the bookings table uses, so a review can never
  -- point at another Shop's Barber or Client.
  foreign key (shop_id, barber_id) references public.barbers (shop_id, id) on delete cascade,
  foreign key (shop_id, client_id) references public.clients (shop_id, id) on delete set null (client_id)
);

create index reviews_shop_created_idx on public.reviews (shop_id, created_at desc);
create index reviews_barber_idx on public.reviews (barber_id);
create index reviews_shop_barber_idx on public.reviews (shop_id, barber_id);
create index reviews_shop_client_idx on public.reviews (shop_id, client_id);

-- RLS like every other table: nothing for anon; staff of the Shop can read;
-- writes go through the server (it connects as the table owner).
alter table public.reviews enable row level security;
revoke all on table public.reviews from anon;
revoke insert, update, delete on table public.reviews from authenticated;

create policy reviews_select on public.reviews for select to authenticated
  using ((select private.is_shop_member(shop_id)));

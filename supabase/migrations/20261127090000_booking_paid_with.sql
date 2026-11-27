-- Simplified flow step 3 (Owner Home): marking a Booking Done (status 'arrived') records how
-- the Client paid: cash, Zelle or card. It feeds the "Earned today" card. Null means not
-- recorded yet (older rows, a Walk-in, or a quick tap); a Booking paid online is always
-- 'card' (the engine forces it). The method only makes sense on a Done Booking, so the
-- table check keeps it null on every other status (undo, no-show and remove clear it).
-- Grants and RLS are table-level (20261106191320_rls.sql), so the new column is covered.

alter table public.bookings
  add column paid_with text null check (paid_with in ('cash', 'zelle', 'card'));

alter table public.bookings
  add constraint bookings_paid_with_only_when_arrived check (paid_with is null or status = 'arrived');

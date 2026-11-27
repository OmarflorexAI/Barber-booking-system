-- Simplified flow (PRD "Simplified flow", R14): an optional note the Client writes when
-- booking ("fade on the sides", "first time here"). Staff see it on the day list and the
-- Client sees it on the manage link. The engine trims it and strips control characters;
-- this check is the backstop for the 200-character cap. Grants and RLS are table-level
-- (20261106191320_rls.sql), so the new column is covered like its neighbours.

alter table public.bookings
  add column client_note text not null default '' check (char_length(client_note) <= 200);

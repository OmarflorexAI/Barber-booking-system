-- Security audit 2026-12-03 · Take away table privileges the browser roles never need.
--
-- Supabase grants `anon` and `authenticated` every table privilege on public tables by
-- default, including TRUNCATE, REFERENCES and TRIGGER. Row-level security does not apply to
-- TRUNCATE (it empties a table whatever the policies say), and the app never uses any of the
-- three through supabase-js. SELECT / INSERT / UPDATE / DELETE stay as they are: RLS governs
-- those.
--
-- Not applied automatically: run it against the database when the user says so.

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- Tables created later (by migrations, which run as `postgres`) don't get them either.
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from anon, authenticated;

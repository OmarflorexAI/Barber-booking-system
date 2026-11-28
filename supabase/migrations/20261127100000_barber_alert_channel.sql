-- Barber alerts by Email or Text (simplified flow R32, R33, R41). The Owner picks each
-- Barber's channel on the Barber's page; Email is the default. Text goes to
-- barbers.phone_e164 and needs a Shop that can text (Pro and texting approved); when it
-- can't, the alert goes by email instead.
--
-- alert_locale is the language of the alerts ('en' or 'es'). It is set to the Owner's app
-- language when they pick the channel. Barbers who had Telegram keep the language their
-- Telegram app had.
--
-- Telegram is removed from the app (R41), but public.barber_telegram stays for now: the
-- data is kept, the code no longer reads or writes it. Dropping it is a later cleanup.
alter table public.barbers
  add column alert_channel text not null default 'email' check (alert_channel in ('email', 'sms')),
  add column alert_locale text not null default 'en' check (alert_locale in ('en', 'es'));

update public.barbers b
set alert_locale = t.locale
from public.barber_telegram t
where t.barber_id = b.id and t.locale = 'es';

-- The alert channel and language are Owner-only, like the phone and alert email.
create or replace function public.guard_barber_self_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not private.is_shop_owner(old.shop_id) then
    if new.shop_id is distinct from old.shop_id
       or new.user_id is distinct from old.user_id
       or new.active is distinct from old.active
       or new.sort_order is distinct from old.sort_order
       or new.email is distinct from old.email
       or new.phone_e164 is distinct from old.phone_e164
       or new.alert_channel is distinct from old.alert_channel
       or new.alert_locale is distinct from old.alert_locale then
      raise exception 'only the owner can change this field' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

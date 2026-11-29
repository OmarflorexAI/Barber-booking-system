-- Demo Shop for development: http://localhost:3000/b/demo-shop
-- Safe to re-run: it deletes and recreates only the 'demo-shop' Shop.
-- Staff logins are added with: npm run staff:add -- <email> demo-shop <owner|barber> [barber name]

delete from public.shops where slug = 'demo-shop';

with shop as (
  insert into public.shops (slug, name, phone, address, cancel_cutoff_minutes, manual_booking_minutes,
                            tagline_en, tagline_es, instagram_url)
  values ('demo-shop', 'Fresh Cuts Barbershop', '+17185550142', '1234 Grand Concourse, Bronx, NY', 60, 4,
          'Book your cut in under a minute', 'Reserva tu corte en menos de un minuto',
          'https://www.instagram.com/freshcutsbarbershop')
  returning id
),
barbers as (
  insert into public.barbers (shop_id, display_name, bio, specialties, sort_order)
  select shop.id, b.name, b.bio, b.specialties, b.sort
  from shop, (values
    ('Carlos', 'Twelve years behind the chair. Clean fades and sharp lines.', array['Fades', 'Line-ups'], 0),
    ('Dre',    'Classic cuts and beard sculpting. Habla español.',             array['Beards', 'Classic cuts'], 1),
    ('Maya',   'Textured hair specialist. Designs on request.',                array['Designs', 'Curly hair'], 2),
    ('Luis',   'Tapers, temple fades and hot-towel shaves.',                   array['Tapers', 'Shaves'], 3),
    ('Jay',    'Kids cuts with patience. Quick and clean.',                    array['Kids', 'Buzz cuts'], 4),
    ('Nia',    'Braids prep, shape-ups and color touch-ups.',                  array['Shape-ups', 'Color'], 5)
  ) as b(name, bio, specialties, sort)
  returning id, shop_id, display_name
),
services as (
  insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min, sort_order, description_en, description_es)
  select shop.id, s.en, s.es, s.dur, s.buf, s.sort, s.den, s.des
  from shop, (values
    ('Haircut',           'Corte',              30, 0,  0,
     'A cut with clippers and scissors, finished with a line-up.',
     'Corte con máquina y tijera, con el contorno marcado al final.'),
    ('Skin fade',         'Desvanecido',        45, 15, 1,
     'Faded down to the skin on the sides and back, blended into the top.',
     'Desvanecido hasta la piel a los lados y atrás, unido con el pelo de arriba.'),
    ('Beard trim',        'Arreglo de barba',   15, 0,  2,
     'Beard shaped and trimmed, with clean edges on the cheeks and neck.',
     'Barba recortada y perfilada, con bordes limpios en mejillas y cuello.'),
    ('Haircut + beard',   'Corte + barba',      45, 15, 3,
     'A full haircut and a beard trim in one visit.',
     'Corte completo y arreglo de barba en una sola visita.'),
    ('Kids cut (under 12)', 'Corte de niño (menor de 12)', 30, 0, 4,
     'A haircut for kids under 12.',
     'Corte de pelo para niños menores de 12 años.'),
    ('Taper fade',        'Taper (desvanecido bajo)', 30, 0, 5,
     'A gradual fade that goes short at the sideburns and neckline, longer on top.',
     'Desvanecido gradual que queda corto en las patillas y la nuca, más largo arriba.'),
    ('Burst fade',        'Burst fade (desvanecido en curva)', 45, 0, 6,
     'A fade that curves around the ear and drops at the back. Goes well with a mohawk or curls on top.',
     'Desvanecido que rodea la oreja en curva y baja por detrás. Va bien con mohicano o rizos arriba.'),
    ('Textured crop',     'Corte texturizado (crop)', 45, 0, 7,
     'A short, textured top pushed forward, with a faded back and sides.',
     'Arriba corto y texturizado, peinado hacia adelante, con desvanecido atrás y a los lados.'),
    ('Buzz cut',          'Rapado con máquina', 15, 0, 8,
     'One clipper length all over, with a clean neckline.',
     'Todo a un mismo número de máquina, con la nuca limpia.'),
    ('Line up',           'Cerquillo (line up)', 15, 0, 9,
     'Sharp edges on the hairline, temples and neck. No haircut.',
     'Contorno marcado en la frente, las sienes y la nuca. Sin corte.'),
    ('Hot towel shave',   'Afeitado con toalla caliente', 30, 0, 10,
     'A straight-razor shave with hot towels and lather.',
     'Afeitado con navaja, toallas calientes y espuma.'),
    ('Hair design',       'Diseño en el pelo', 15, 0, 11,
     'Lines or a design of your choice cut in with a trimmer. Book it with your haircut.',
     'Líneas o un diseño a tu gusto hechos con máquina. Resérvalo junto con tu corte.')
  ) as s(en, es, dur, buf, sort, den, des)
  returning id, shop_id, name_en
),
prices as (
  insert into public.barber_services (shop_id, barber_id, service_id, price_cents, special_price_cents, special_ends_at)
  select b.shop_id, b.id, s.id,
    case s.name_en
      when 'Haircut' then 3000 when 'Skin fade' then 3500 when 'Beard trim' then 1500
      when 'Haircut + beard' then 4000 when 'Taper fade' then 3000 when 'Burst fade' then 3500
      when 'Textured crop' then 3500 when 'Buzz cut' then 2000 when 'Line up' then 1500
      when 'Hot towel shave' then 3000 when 'Hair design' then 1500 else 2000 end
      + case b.display_name when 'Carlos' then 500 else 0 end,
    case when s.name_en = 'Haircut + beard' then 3500 end,
    case when s.name_en = 'Haircut + beard' then now() + interval '14 days' end
  from barbers b cross join services s
  -- Shaves and hair designs are offered only by the Barbers who do them.
  where (s.name_en <> 'Hot towel shave' or b.display_name in ('Carlos', 'Dre', 'Luis'))
    and (s.name_en <> 'Hair design' or b.display_name in ('Maya', 'Carlos'))
  returning barber_id
)
insert into public.weekly_hours (shop_id, barber_id, weekday, start_time, end_time, break_start, break_end)
select b.shop_id, b.id, wd, '09:00', '19:00', '13:00', '14:00'
from barbers b cross join generate_series(1, 6) as wd; -- Monday to Saturday; closed Sunday

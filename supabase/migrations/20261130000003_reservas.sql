-- Datos para reservar desde la app: teléfono, web y ficha de Google Maps del sitio
alter table public.quedapps
  add column if not exists place_phone    text check (char_length(place_phone) <= 40),
  add column if not exists place_website  text check (char_length(place_website) <= 500),
  add column if not exists place_maps_url text check (char_length(place_maps_url) <= 500);

grant update (place_phone, place_website, place_maps_url) on public.quedapps to authenticated;

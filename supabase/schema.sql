-- AtomDip: datos de cada usuario (una fila por cuenta), perfil público opcional, socios e imágenes, y sus permisos.
-- Ejecutar en Supabase › SQL Editor. Se puede volver a ejecutar sin perder datos.

create table if not exists public.user_data (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  data           jsonb not null,
  schema_version integer not null,
  version        uuid not null default gen_random_uuid(), -- cambia en cada escritura: detecta conflictos
  updated_at     timestamptz not null default now()       -- lo pone el servidor
);

-- Límite de tamaño por cuenta (5 MB de texto). La app se detiene antes, en 3 MB.
alter table public.user_data drop constraint if exists user_data_data_check;
alter table public.user_data add constraint user_data_data_check
  check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 5000000);

create or replace function public.user_data_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    -- Una app antigua no puede sustituir datos guardados por una más nueva.
    if new.schema_version < old.schema_version then
      raise exception 'atomdip_schema_downgrade' using errcode = 'P0001';
    end if;
    if new.version = old.version then
      new.version := gen_random_uuid();
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.user_data_before_write() from public, anon, authenticated;

drop trigger if exists user_data_before_write on public.user_data;
create trigger user_data_before_write
  before insert or update on public.user_data
  for each row execute function public.user_data_before_write();

-- Permisos: sin sesión no hay acceso; con sesión, solo a la fila propia.
revoke all on table public.user_data from public, anon, authenticated;
grant select, insert, update, delete on table public.user_data to authenticated;

alter table public.user_data enable row level security;

drop policy if exists "user_data: leer lo propio" on public.user_data;
create policy "user_data: leer lo propio" on public.user_data
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_data: crear lo propio" on public.user_data;
create policy "user_data: crear lo propio" on public.user_data
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_data: cambiar lo propio" on public.user_data;
create policy "user_data: cambiar lo propio" on public.user_data
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_data: borrar lo propio" on public.user_data;
create policy "user_data: borrar lo propio" on public.user_data
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ==========================================================================
-- Perfil público, socios e imágenes (opcional: sin esta parte, la app y la sincronización funcionan igual).
--
-- user_data no cambia: nadie puede leer los datos de otra cuenta. Lo único que otros ven es la ficha que cada quien CREA al
-- elegir un @username, y solo por su nombre exacto (find_profile) o si lo agregaron como socio (my_partners). No hay forma de
-- listar perfiles, y ninguna función devuelve user_id, correo ni el nombre para Dipas.
-- ==========================================================================

-- Funciones internas: en un esquema que la API no publica.
create schema if not exists atomdip_private;
revoke all on schema atomdip_private from public, anon;
grant usage on schema atomdip_private to authenticated;

-- ---------- Ficha pública (lista blanca) ----------

create table if not exists public.public_profiles (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  level    integer not null default 1,
  streak   integer not null default 0,
  badges   text[] not null default '{}',  -- solo las desbloqueadas
  avatar   text,                          -- archivo dentro de la carpeta media_id del bucket «perfiles»
  banner   text,
  media_id uuid not null default gen_random_uuid(), -- carpeta de sus imágenes: al azar, para no revelar user_id
  constraint public_profiles_username_key unique (username),
  constraint public_profiles_media_key unique (media_id)
);

-- Aparte, para que volver a ejecutar el script las actualice. Las insignias son las de src/lib/badges.js.
alter table public.public_profiles
  drop constraint if exists public_profiles_username_check,
  drop constraint if exists public_profiles_numbers_check,
  drop constraint if exists public_profiles_badges_check,
  drop constraint if exists public_profiles_media_check;
alter table public.public_profiles
  add constraint public_profiles_username_check check (length(username) <= 20 and username ~ '^[a-z0-9](_?[a-z0-9]){2,19}$'),
  add constraint public_profiles_numbers_check check (level between 1 and 999 and streak between 0 and 36500),
  add constraint public_profiles_badges_check check (
    cardinality(badges) <= 49 and array_position(badges, null) is null and badges <@ array[
      'economist', 'reader', 'gym', 'investor', 'unbreakable', 'architect', 'sniper', 'iron', 'swim', 'tennis', 'football', 'golf',
      'climb', 'fronton', 'basket', 'volley', 'athletics', 'cycling', 'martial', 'art', 'photo', 'cooking', 'class',
      'pingpong', 'yoga', 'dance', 'hike', 'skate', 'language', 'code', 'writing', 'study', 'music',
      'meditate', 'hydrate', 'sleep', 'rooted', 'balance', 'spark', 'tide', 'century', 'comeback', 'freedom',
      'deep', 'nest', 'ledger', 'auditor',
      'nourish', 'bedrock']::text[]),
  add constraint public_profiles_media_check check (
    (avatar is null or avatar ~ '^[0-9a-f]{32}\.(webp|jpg|gif)$') and (banner is null or banner ~ '^[0-9a-f]{32}\.(webp|jpg|gif)$'));

-- Nombres recién dejados: durante 90 días solo puede recuperarlos quien los tenía, para que nadie se haga pasar por esa persona.
-- Sin clave foránea a propósito: la reserva sigue aunque se borre la cuenta.
create table if not exists atomdip_private.username_holds (
  username text primary key,
  user_id  uuid not null,
  until    timestamptz not null
);
create index if not exists username_holds_user on atomdip_private.username_holds (user_id);
revoke all on table atomdip_private.username_holds from public, anon, authenticated;

-- Nombres que podrían hacerse pasar por la app o por quien la administra (la misma lista que src/lib/social/username.js).
create or replace function atomdip_private.username_reserved(p_username text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select replace(p_username, '_', '') like '%atomdip%' or replace(p_username, '_', '') = any (array[
    'admin', 'administrador', 'administrator', 'root', 'sistema', 'system', 'soporte', 'support', 'ayuda', 'help', 'dipas', 'moderador',
    'moderator', 'mod', 'staff', 'oficial', 'official', 'seguridad', 'security', 'supabase', 'null', 'undefined', 'anonimo', 'anonymous',
    'invitado', 'guest', 'usuario', 'user', 'username', 'perfil', 'socio', 'socios']);
$$;

create or replace function atomdip_private.username_held(p_username text, p_user uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from atomdip_private.username_holds h where h.username = p_username and h.user_id <> p_user and h.until > now());
$$;

create or replace function atomdip_private.profile_username()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  gone text := case when tg_op <> 'INSERT' then old.username end;
  want text := case when tg_op <> 'DELETE' then new.username end;
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.media_id := old.media_id;
    if want = gone then return new; end if;
  end if;
  -- De uno en uno por nombre, en orden fijo: quien lo pide mientras otro lo deja espera, y entonces ya ve la reserva.
  perform pg_advisory_xact_lock(hashtextextended('atomdip:' || x, 0)) from (select unnest(array[gone, want]) as x order by 1) t where x is not null;
  delete from atomdip_private.username_holds where until <= now();
  if want is not null then
    if atomdip_private.username_reserved(want) then
      raise exception 'atomdip_username_reserved' using errcode = 'P0001';
    end if;
    if atomdip_private.username_held(want, new.user_id) then
      raise exception 'atomdip_username_taken' using errcode = '23505';
    end if;
    -- Cambiar una y otra vez acapararía nombres.
    if (select count(*) from atomdip_private.username_holds h where h.user_id = new.user_id and h.username <> want) >= 3 then
      raise exception 'atomdip_username_limit' using errcode = 'P0001';
    end if;
    delete from atomdip_private.username_holds h where h.username = want and h.user_id = new.user_id;
  end if;
  if gone is not null then
    insert into atomdip_private.username_holds (username, user_id, until) values (gone, old.user_id, now() + interval '90 days')
      on conflict (username) do update set user_id = excluded.user_id, until = excluded.until;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists profile_username on public.public_profiles;
create trigger profile_username
  before insert or update or delete on public.public_profiles
  for each row execute function atomdip_private.profile_username();

-- Cada quien lee y escribe solo su ficha. media_id no se puede elegir ni cambiar.
revoke all on table public.public_profiles from public, anon, authenticated;
grant select, delete on table public.public_profiles to authenticated;
grant insert (user_id, username, level, streak, badges), update (username, level, streak, badges, avatar, banner) on table public.public_profiles to authenticated;

alter table public.public_profiles enable row level security;

drop policy if exists "public_profiles: leer la propia" on public.public_profiles;
create policy "public_profiles: leer la propia" on public.public_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "public_profiles: crear la propia" on public.public_profiles;
create policy "public_profiles: crear la propia" on public.public_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "public_profiles: cambiar la propia" on public.public_profiles;
create policy "public_profiles: cambiar la propia" on public.public_profiles
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "public_profiles: borrar la propia" on public.public_profiles;
create policy "public_profiles: borrar la propia" on public.public_profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------- Socios: lista privada de quien la hace (agregar a alguien no le avisa ni le pide permiso) ----------

create table if not exists public.partners (
  owner   uuid not null references auth.users (id) on delete cascade,
  partner uuid not null references public.public_profiles (user_id) on delete cascade, -- si borra su ficha, desaparece de la lista
  added_at timestamptz not null default now(),
  primary key (owner, partner)
);
create index if not exists partners_partner on public.partners (partner);
-- Sin acceso directo, ni siquiera a la propia: la tabla contiene user_id. Todo pasa por las funciones de abajo.
revoke all on table public.partners from public, anon, authenticated;
alter table public.partners enable row level security;

-- ---------- Funciones: lo único con lo que se ve algo de otra persona ----------

-- ¿Se puede usar ese nombre? Reservado, ocupado o recién dejado por otro: siempre «no», sin decir cuál.
create or replace function public.username_available(p_username text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and length(p_username) <= 20 and p_username ~ '^[a-z0-9](_?[a-z0-9]){2,19}$'
    and not atomdip_private.username_reserved(p_username)
    and not atomdip_private.username_held(p_username, (select auth.uid()))
    and not exists (select 1 from public.public_profiles p where p.username = p_username and p.user_id <> (select auth.uid()));
$$;

-- La ficha con ese nombre EXACTO, o nada.
create or replace function public.find_profile(p_username text)
returns table (username text, level integer, streak integer, badges text[], avatar text, banner text)
language sql stable security definer
set search_path = ''
as $$
  select p.username, p.level, p.streak, p.badges, p.media_id || '/' || p.avatar, p.media_id || '/' || p.banner
  from public.public_profiles p
  where (select auth.uid()) is not null and p.username = p_username;
$$;

create or replace function public.my_partners()
returns table (username text, level integer, streak integer, badges text[], avatar text, banner text)
language sql stable security definer
set search_path = ''
as $$
  select p.username, p.level, p.streak, p.badges, p.media_id || '/' || p.avatar, p.media_id || '/' || p.banner
  from public.partners s join public.public_profiles p on p.user_id = s.partner
  where s.owner = (select auth.uid())
  order by p.username;
$$;

-- -> 'ok' | 'missing' | 'self' | 'limit'
create or replace function public.add_partner(p_username text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  other uuid;
begin
  if me is null then raise exception 'atomdip_auth' using errcode = '42501'; end if;
  select p.user_id into other from public.public_profiles p where p.username = p_username;
  if other is null then return 'missing'; end if;
  if other = me then return 'self'; end if;
  perform pg_advisory_xact_lock(hashtextextended('atomdip-socios:' || me::text, 0));
  if exists (select 1 from public.partners s where s.owner = me and s.partner = other) then return 'ok'; end if;
  if (select count(*) from public.partners s where s.owner = me) >= 100 then return 'limit'; end if;
  insert into public.partners (owner, partner) values (me, other);
  return 'ok';
end;
$$;

-- null: vacía la lista entera (al borrar los datos de la nube).
create or replace function public.remove_partner(p_username text)
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.partners s where s.owner = (select auth.uid())
    and (p_username is null or s.partner = (select p.user_id from public.public_profiles p where p.username = p_username));
$$;

revoke all on function public.username_available(text), public.find_profile(text), public.my_partners(), public.add_partner(text), public.remove_partner(text) from public, anon;
grant execute on function public.username_available(text), public.find_profile(text), public.my_partners(), public.add_partner(text), public.remove_partner(text) to authenticated;

-- ---------- Imágenes: bucket privado «perfiles» ----------

-- ¿Puedo subir ese archivo? Solo a mi carpeta, con un nombre de la app y sin acumular.
create or replace function atomdip_private.can_upload(p_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return p_name ~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.(webp|jpg|gif)$'
    and exists (select 1 from public.public_profiles p where p.user_id = auth.uid() and p.media_id::text = split_part(p_name, '/', 1))
    and (select count(*) from storage.objects o where o.bucket_id = 'perfiles' and o.name like split_part(p_name, '/', 1) || '/%') < 6;
end;
$$;

-- ¿Es el avatar o el banner que alguien muestra ahora mismo? Al ocultar el perfil deja de serlo.
create or replace function atomdip_private.is_shown(p_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{32}\.(webp|jpg|gif)$' then return false; end if;
  return exists (select 1 from public.public_profiles p where p.media_id = split_part(p_name, '/', 1)::uuid and split_part(p_name, '/', 2) in (p.avatar, p.banner));
end;
$$;

revoke all on all functions in schema atomdip_private from public, anon, authenticated;
grant execute on function atomdip_private.can_upload(text), atomdip_private.is_shown(text) to authenticated;

do $$
begin
  if to_regclass('storage.objects') is null or to_regprocedure('storage.allow_only_operation(text)') is null then
    raise warning 'AtomDip: Storage no está disponible o es antiguo; las imágenes de perfil quedan sin activar.';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('perfiles', 'perfiles', false, 3145728, array['image/webp', 'image/jpeg', 'image/gif'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists "perfiles: subir a mi carpeta" on storage.objects;
  create policy "perfiles: subir a mi carpeta" on storage.objects
    for insert to authenticated with check (bucket_id = 'perfiles' and atomdip_private.can_upload(name));
  drop policy if exists "perfiles: ver lo mío" on storage.objects;
  create policy "perfiles: ver lo mío" on storage.objects
    for select to authenticated using (bucket_id = 'perfiles' and owner_id = (select auth.uid())::text);
  drop policy if exists "perfiles: borrar lo mío" on storage.objects;
  create policy "perfiles: borrar lo mío" on storage.objects
    for delete to authenticated using (bucket_id = 'perfiles' and owner_id = (select auth.uid())::text);
  -- De otros, solo descargar lo que muestran: ni listar la carpeta ni crear enlaces firmados.
  drop policy if exists "perfiles: descargar lo que otros muestran" on storage.objects;
  create policy "perfiles: descargar lo que otros muestran" on storage.objects
    for select to authenticated using (bucket_id = 'perfiles' and storage.allow_only_operation('object.get_authenticated') and atomdip_private.is_shown(name));
end;
$$;

-- La API lee la tabla nueva sin esperar.
notify pgrst, 'reload schema';

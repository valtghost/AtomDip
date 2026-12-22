-- AtomDip: datos de cada usuario (una fila por cuenta) y sus permisos.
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

-- La API lee la tabla nueva sin esperar.
notify pgrst, 'reload schema';

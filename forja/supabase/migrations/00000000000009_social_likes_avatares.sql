-- ============================================================
-- FORJA - Fase 2 (social): likes de posts y bucket de avatares
-- ============================================================
-- ADITIVA: solo tabla e indices nuevos, RLS en la misma migracion
-- (convencion 10). En modo B (Postgres plano, sin Supabase Storage)
-- el bloque del bucket detecta que no existe el esquema storage y
-- se salta sin fallar.
--
-- La API se conecta como postgres (bypasa RLS): las politicas son la
-- red de seguridad para acceso directo por PostgREST/Storage con
-- token de usuario (arquitectura §5).

-- ===== post_likes: una fila por like (nada de arrays reescritos: sin carreras) =====
create table public.post_likes (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
-- "Los posts que le gustan a X" (quitar likes al borrar cuenta, futuros listados).
create index idx_post_likes_user on public.post_likes (user_id);

alter table public.post_likes enable row level security;

-- Lectura si el post es visible (la RLS de posts de 0008 aplica dentro de la
-- subquery: propio o autor con perfil publico).
create policy post_likes_read on public.post_likes for select
  using (exists (select 1 from public.posts p where p.id = post_id));

-- Dar like: solo como uno mismo y sobre un post visible.
create policy post_likes_insert on public.post_likes for insert
  with check (user_id = auth.uid()
              and exists (select 1 from public.posts p where p.id = post_id));

-- Quitar like: solo el propio.
create policy post_likes_delete on public.post_likes for delete
  using (user_id = auth.uid());

-- ===== Bucket de Storage para avatares =====
-- Solo aplica donde hay Supabase Storage (modo A / produccion). En modo B
-- (docker compose up db) el esquema storage no existe y esto se omite.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    -- Bucket publico: la lectura la da `public = true` (URL publica).
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 2097152,
            array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;

    -- Escritura solo dentro de la propia carpeta: avatars/{uid}/...
    execute 'drop policy if exists avatars_insert on storage.objects';
    execute 'create policy avatars_insert on storage.objects for insert to authenticated
      with check (bucket_id = ''avatars''
                  and (storage.foldername(name))[1] = auth.uid()::text)';
    execute 'drop policy if exists avatars_update on storage.objects';
    execute 'create policy avatars_update on storage.objects for update to authenticated
      using (bucket_id = ''avatars''
             and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = ''avatars''
                  and (storage.foldername(name))[1] = auth.uid()::text)';
    execute 'drop policy if exists avatars_delete on storage.objects';
    execute 'create policy avatars_delete on storage.objects for delete to authenticated
      using (bucket_id = ''avatars''
             and (storage.foldername(name))[1] = auth.uid()::text)';
  end if;
end $$;

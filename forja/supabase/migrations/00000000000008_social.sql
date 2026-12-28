-- ============================================================
-- FORJA - Fase 2 (social): feed, follows efectivos y busqueda
-- ============================================================
-- Las tablas follows/posts ya existian desde la migracion inicial; aqui se
-- endurece su RLS al modelo de producto decidido: solo los perfiles PUBLICOS
-- son visibles, y si un autor se vuelve privado sus posts desaparecen del
-- feed y de su perfil (los follows se conservan).
--
-- La API se conecta como postgres (bypasa RLS): estas politicas son la red de
-- seguridad para cualquier acceso directo por PostgREST con token de usuario.
--
-- ADITIVA respecto a la API anterior: solo indices nuevos, un check permisivo
-- y politicas SELECT mas estrictas; nada que rompa las rutas ya publicadas.

-- ===== Indices =====

-- Feed por autor (perfil publico: posts de un usuario, mas recientes primero).
create index idx_posts_user_created on public.posts (user_id, created_at desc);

-- Prefijo de username en la busqueda: LIKE 'abc%' solo sobre perfiles publicos.
create index idx_profiles_username_public on public.profiles (username text_pattern_ops)
  where is_public;

-- ===== Caption: maximo 280 caracteres (el schema Zod ya lo valida; red extra) =====
alter table public.posts
  add constraint posts_caption_len check (caption is null or char_length(caption) <= 280);

-- ===== RLS endurecida =====
-- Antes `posts_read` dejaba leer TODOS los posts a cualquier autenticado y
-- `routines_public_read` bastaba con is_public sin mirar el perfil del dueno.
drop policy posts_read on public.posts;
create policy posts_read on public.posts for select
  using (user_id = auth.uid()
         or exists (select 1 from public.profiles pr
                    where pr.id = user_id and pr.is_public));

drop policy routines_public_read on public.routines;
create policy routines_public_read on public.routines for select
  using (is_public
         and exists (select 1 from public.profiles p
                     where p.id = owner_id and p.is_public));

-- routine_exercises / routine_sets heredan por su subquery sobre routines:
-- al ponerse privado el perfil del dueno, sus hijos dejan de ser legibles
-- sin tocar sus politicas (la subquery ya pasa por la RLS de routines).

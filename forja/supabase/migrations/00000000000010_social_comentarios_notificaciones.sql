-- ============================================================
-- FORJA - Fase 2 (social): posts de texto libre, comentarios,
-- notificaciones in-app, bio y preferencias de notificacion
-- ============================================================
-- ADITIVA: solo relaja NOT NULL con un CHECK equivalente, tablas
-- nuevas (RLS en la misma migracion) y columnas con default.
--
-- Las notificaciones las crea SOLO la API (conectada como postgres,
-- bypasa RLS): no hay politica de insert. El usuario solo lee las
-- suyas y las marca como leidas.

-- ===== Posts de texto libre =====
-- workout_id pasa a opcional: un post es workout O texto (check).
alter table public.posts
  alter column workout_id drop not null;
alter table public.posts
  add constraint posts_contenido check (
    workout_id is not null
    or (caption is not null and char_length(btrim(caption)) > 0)
  );
-- unique(workout_id) se queda: los NULL no chocan entre si.

-- ===== Comentarios =====
create table public.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 280),
  created_at timestamptz not null default now()
);
create index idx_post_comments_post on public.post_comments (post_id, created_at, id);

alter table public.post_comments enable row level security;

-- Lectura si el post es visible (la RLS de posts aplica en la subquery).
create policy post_comments_read on public.post_comments for select
  using (exists (select 1 from public.posts p where p.id = post_id));

-- Comentar: solo como uno mismo y sobre un post visible.
create policy post_comments_insert on public.post_comments for insert
  with check (user_id = auth.uid()
              and exists (select 1 from public.posts p where p.id = post_id));

-- Borrar: el autor del comentario o el dueno del post.
create policy post_comments_delete on public.post_comments for delete
  using (user_id = auth.uid()
         or exists (select 1 from public.posts p
                    where p.id = post_id and p.user_id = auth.uid()));

-- ===== Notificaciones in-app =====
-- Espejo en packages/shared/src/enums.ts (NOTIFICATION_TYPES) en el mismo commit.
create type public.notification_type as enum ('like', 'comment', 'follow');

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id     uuid not null references public.profiles(id) on delete cascade,
  type         public.notification_type not null,
  post_id      uuid references public.posts(id) on delete cascade,
  comment_id   uuid references public.post_comments(id) on delete cascade,
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  check (recipient_id <> actor_id)
);
create index idx_notifications_inbox
  on public.notifications (recipient_id, created_at desc, id);

-- Dedupe: un like o follow solo notifica una vez por (actor, post).
-- Los inserts de la API usan `insert ... select ... where not exists (...)`
-- (este indice no sirve como objetivo de ON CONFLICT al ser por expresion).
create unique index idx_notifications_dedupe on public.notifications
  (recipient_id, actor_id, type, coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where type in ('like', 'follow');

alter table public.notifications enable row level security;

-- Solo el destinatario lee y marca como leidas. Sin insert/delete: API-only.
create policy notifications_read on public.notifications for select
  using (recipient_id = auth.uid());
create policy notifications_update on public.notifications for update
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

-- ===== Bio y preferencias de notificacion =====
alter table public.profiles
  add column bio text check (bio is null or char_length(bio) <= 160),
  add column notification_prefs jsonb not null
    default '{"like":true,"comment":true,"follow":true}';

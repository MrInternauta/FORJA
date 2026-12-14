# Plan Fase 2 — Capa social (port de twitter-clone)

Plan aprobado el 2026-11-29. Referencia funcional y de UX: [MrInternauta/twitter-clone](https://github.com/MrInternauta/twitter-clone)
([DeepWiki](https://deepwiki.com/MrInternauta/twitter-clone)). Manda sobre este plan lo que digan `arquitectura.md`,
`diseno-ui-ux.md` y `CLAUDE.md`.

## Decisión: portar funcionalidades, no desplegar el servicio

twitter-clone es Next 13 Pages Router + Prisma/**MongoDB** + **next-auth/bcrypt** + Tailwind v3. Cada capa choca con
una restricción no negociable de FORJA:

| twitter-clone | FORJA |
|---|---|
| MongoDB + Prisma | Supabase Postgres, `pg` sin ORM, RLS |
| next-auth + bcrypt (usuarios propios) | Supabase Auth + JWT `user_role` (dos bases de usuarios divergirían) |
| Lógica en API routes de Next | Todo dato de negocio por NestJS (3 capas de autorización) |
| Tailwind v3, colores fijos | Tailwind v4, tokens semánticos, AA, 44 px |

Se reconstruyen sus funcionalidades como `SocialModule` en `apps/api` y pantallas App Router en `apps/web`. Se corrigen
de paso sus fallos conocidos:

- Paginación `skip/take` que nunca aplica (`typeof === "number"` sobre query strings) → keyset por cursor.
- Likes como array reescrito entero (condición de carrera) → una fila por like.
- `400` opacos → errores legibles en español.

**Aviso de seguridad:** twitter-clone tiene `.env` y `.env.prod` versionados y el README muestra una cadena de
conexión de MongoDB con usuario. No se copian; conviene rotar esas credenciales.

## Decisiones del founder (2026-11-29)

- Integración: port a NestJS (no servicio aparte).
- Avatares: subida a Supabase Storage.
- Alcance: likes y posts de workout (bloque 2A) **más** comentarios, notificaciones in-app, bio, sugerencias de a
  quién seguir y posts de texto libre (bloque 2B).

---

## Bloque 2A — Núcleo social

### 1. Limpieza
- Commitear `00000000000008_social.sql` (RLS endurecida, ya escrita) y el arreglo del marcador de conflicto en
  `ESTADO.md` en la rama `feat/social-api`.

### 2. Migración `0009_social_likes_avatares.sql` (aditiva, RLS en la misma migración)
- `post_likes (post_id, user_id, created_at)`, PK compuesta. RLS: lectura si el post es visible; insert/delete solo
  `user_id = auth.uid()` y sobre posts visibles.
- `profiles.avatar_path text`.
- Bucket de Storage `avatars`: lectura pública, escritura solo en `avatars/{uid}/…`, máx. 2 MB, jpeg/png/webp.
- Aditiva: Vercel despliega antes de que Actions migre.

### 3. `@forja/shared`
- `schemas/social.ts`: `CreatePost`, `FeedItem`, `FeedPage` (cursor), `PublicProfile`, `UserSearch`,
  `AvatarUploadUrl`. `profile.ts` gana `avatar_url`.

### 4. API `apps/api/src/social/`
| Método | Ruta | Notas |
|---|---|---|
| GET | `/feed?cursor` | Seguidos + propios, solo perfiles públicos; keyset `(created_at, id)`; resumen de workout, `like_count`, `liked_by_me` |
| POST | `/posts` | Workout propio **terminado**; `409` ya publicado; requiere perfil público |
| DELETE | `/posts/:id` | Solo el autor; `204` |
| POST/DELETE | `/posts/:id/like` | Idempotente, `204`; **sin XP ni medallas** (§8) |
| GET | `/users/:username` | Cabecera, contadores, `following_by_me`, últimos posts; perfil privado ⇒ `404` (no `403`, no revela existencia) |
| POST/DELETE | `/users/:username/follow` | `204` |
| GET | `/users?q=` | Prefijo de username (índice de 0008) |
| POST | `/routines/:id/copy` | Respeta `PLAN_LIMITS`; `422` con copy sin culpa |
| POST | `/me/avatar-upload-url` | URL firmada de subida |
| PATCH | `/me` | `avatar_path` (valida prefijo propio) |

Errores de BD mapeados a HTTP en español; jest para cursor y reglas de visibilidad.

### 5. Web
- `/feed` como 5ª pestaña (Hoy · Feed · Entrenar · Progreso · Perfil) y en el sidebar de escritorio.
- `TarjetaPost`: avatar, username, tiempo relativo, caption, resumen del workout (duración, volumen, series, PRs) y
  like (44 px, `aria-pressed`, optimista). `--accent` plano; nunca el gradiente de ignición.
- `/u/[username]`: cabecera, botón seguir, posts, rutinas públicas con "Copiar".
- "Publicar en el feed" (caption opcional) en el resumen de `/sesion`.
- `Avatar` compartido (iniciales de respaldo) + selector en `/perfil` con redimensionado en cliente.
- Búsqueda de usuarios en el feed.
- Social solo online: mensaje offline sin culpa; el SW nunca cachea la API social; el outbox no se toca.

---

## Bloque 2B — Ampliación (tras cerrar 2A)

### 6. Migración `0010_social_comentarios_notificaciones.sql`
- **Posts de texto libre:** `posts.workout_id` pasa a nullable; `check (workout_id is not null or caption is not null)`;
  `unique (workout_id)` se mantiene (los NULL no chocan). Caption sigue ≤280. Aditiva: la API anterior siempre manda
  `workout_id`.
- **Comentarios:** `post_comments (id, post_id, user_id, body ≤280, created_at)` + índice `(post_id, created_at)`.
  RLS: lectura si el post es visible; insert propio sobre posts visibles; delete por el autor del comentario **o** el
  dueño del post.
- **Notificaciones:** enum `notification_type ('like','comment','follow')` (espejo en `shared/src/enums.ts` en el
  mismo commit); `notifications (id, recipient_id, actor_id, type, post_id?, comment_id?, read_at, created_at)` +
  índice `(recipient_id, created_at desc)`. RLS: solo el destinatario lee y marca leídas; las crea la API.
  `profiles.notification_prefs jsonb` (desactivables por tipo, §8.2).
- **Bio:** `profiles.bio text check (char_length(bio) <= 160)`.

### 7. Shared + API
| Método | Ruta | Notas |
|---|---|---|
| POST | `/posts` | Acepta `workout_id` **o** solo `caption` |
| GET | `/posts/:id` | Detalle con comentarios |
| GET/POST | `/posts/:id/comments` | Keyset; `201` |
| DELETE | `/comments/:id` | Autor o dueño del post; `204` |
| GET | `/notifications?cursor` | Bandeja + `unread_count` |
| POST | `/notifications/read` | Marca leídas (todas o ids) |
| PATCH | `/me` | `bio`, `notification_prefs` |
| GET | `/users/suggestions` | Amigos de amigos públicos, luego más activos; excluye seguidos y a uno mismo |

- Like, comentario y follow generan notificación en la misma transacción (sin auto-notificarse; un like repetido no
  duplica; deshacer el like borra la notificación no leída).
- Sin push: no hay infraestructura y §8 limita las push a 3 clases. Solo bandeja in-app, sin badges ansiosos ni FOMO.

### 8. Web
- `TarjetaPost` soporta texto libre (sin bloque de workout) y muestra contador de comentarios.
- `/post/[id]` con hilo de comentarios y caja para comentar.
- Composer de texto libre en `/feed`.
- `/notificaciones` + indicador discreto en la navegación.
- Bio editable en `/perfil` y visible en `/u/[username]`.
- Panel "A quién seguir" en el sidebar de escritorio y como tarjeta en el feed vacío.
- Ajustes de notificaciones por tipo en `/perfil`.

---

## Verificación (cada bloque)
- `pnpm typecheck`, `pnpm build`, `pnpm test` (jest + vitest).
- `e2e/social.mjs` contra Postgres + Supabase reales (`supabase start`):
  - 2A: dos cuentas se siguen, publican, dan/quitan like, copian rutina; volverse privado oculta posts; RLS directa
    por PostgREST con token de usuario; subida de avatar por Storage.
  - 2B: texto libre, comentar/borrar (autor y dueño), notificaciones generadas/leídas/desactivadas por tipo,
    sugerencias sin seguidos ni uno mismo, bio ≤160.
- axe en `/feed`, `/u/[username]`, `/post/[id]`, `/notificaciones`, ambos temas.
- La batería offline existente (`e2e/web.mjs`) sigue verde: "sin degradación del flujo offline".

## Documentación
- `arquitectura.md` §4 (contratos nuevos) y §3 (tablas), `ESTADO.md` (avance de Fase 2), `CLAUDE.md`.

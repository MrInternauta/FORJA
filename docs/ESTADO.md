# ESTADO.md — Bitácora del proyecto

Registro de lo construido en las sesiones de planeación y generación, con las verificaciones ejecutadas. Fuente de verdad para retomar el trabajo. Última actualización: 2026-11-29.

## Decisiones de contexto confirmadas

| Tema | Decisión |
|---|---|
| Escala año 1 | ~20k registrados / ~2k DAU |
| Equipo | 1 dev (solo founder) |
| Plazo MVP / infra | 12–16 semanas / $50–200 USD/mes |
| Región | LATAM (es-MX), sin requisitos regulatorios especiales; unidades en kg |
| Pagos (Fase 3) | **Stripe** (tarjeta internacional) basta por ahora; OXXO/SPEI se reevalúa con datos de conversión (2026-11-29). Aislado en futuro `BillingModule` |
| Hosting | **Vercel** (web y api, integración Git; 2026-11-27). Las imágenes OCI se siguen construyendo en CI |
| Catálogo de ejercicios | **free-exercise-db** (yuhonas, Unlicense, 876 ejercicios, commit fijado `f00c92c`), importado completo (incluye estiramientos), nombres e instrucciones traducidos a es-MX en el import, imágenes en Supabase Storage (2026-11-29). Hevy descartado: sus términos de API prohíben importar a otro tracker y no expone media |
| Proveedor LLM (Fase 3) | **Interfaz genérica OpenAI-compatible** (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`), proveedor sin elegir: la API key se agrega después y sin ella el módulo de IA queda apagado (2026-11-29) |
| Racha | **Semanal** contra objetivo configurable 1–7 (no diaria); 1 semana de gracia ganada cada 4 cumplidas |

## Preguntas abiertas AÚN sin respuesta del founder

1. ~~¿Stripe basta o hace falta OXXO/SPEI?~~ → Stripe por ahora (2026-11-29).
2. ~~Origen de la media del catálogo~~ → free-exercise-db traducido, imágenes en Storage (2026-11-29).
3. ~~Hosting definitivo del backend~~ → Vercel (2026-11-27).
4. ~~Proveedor LLM para Fase 3~~ → interfaz genérica OpenAI-compatible; el proveedor y la key se eligen al llegar (2026-11-29).
5. ~~Visibilidad por defecto~~ → **público por defecto** (2026-11-29), los perfiles existentes no cambian.

## Hecho y verificado

### Fase 0 — Fundaciones ✅
Monorepo (pnpm+turbo), `@forja/shared`, Containerfiles multi-stage (pnpm deploy / Next standalone), CI, migraciones completas (15 tablas, **25 políticas RLS**, hook `custom_access_token`, seeds: 15 logros + 14 ejercicios), tokens FORJA en Tailwind v4, shell responsive, `AnilloForja`, SW Serwist con la política de caché del plan, iconos PWA.

### Semanas 3–4 ✅
`AuthGate` (sin sesión→/login; sin perfil→/onboarding; contexto `useMe()`), onboarding de username, Hoy con datos reales (racha, objetivo, sesiones de la semana, última sesión), Perfil (objetivo editable PATCH optimista, toggle público, logout), `/ejercicios` (búsqueda debounce, chips, keyset "Cargar más", detalle en sheet, alta ADMIN).

### Semanas 5–6 ✅
API `routines` (list/detail/POST/PUT-reemplazo/DELETE, transaccional), `PLAN_LIMITS` compartido (FREE: 5 rutinas) aplicado en backend y mostrado en frontend, builder de rutinas (picker en sheet, series objetivo reps/kg/RPE, reorden con flechas —TODO drag&drop—, guardar fijo inferior, editar/borrar), `docker-compose.yml` único con `db` autoprovisionada (stubs auth + migraciones al primer arranque del volumen; puerto 54322 ⇒ misma `DATABASE_URL` que `supabase start`).

### Verificaciones E2E ejecutadas (Postgres 16 real + API compilada + JWT HS256)

| Prueba | Resultado |
|---|---|
| Migraciones con `ON_ERROR_STOP` | ✅ 15 tablas, 25 políticas, seeds OK |
| 401 sin token / 404 pre-onboarding / onboarding / `GET /me` | ✅ |
| Catálogo filtrado por grupo muscular | ✅ |
| FREE en endpoint ADMIN (`POST /exercises`) | ✅ 403 |
| Sync de workout offline → recompensas | ✅ PR 82.5×8 detectado; medallas `primera_sesion` + `primer_pr` |
| Reenvío idéntico del sync | ✅ `skipped_stale`, cero recompensas duplicadas |
| `GET /analytics/volume` | ✅ 1,300 kg exactos (80×8 + 82.5×8) |
| Rutinas: crear → listar → detalle anidado → PUT reemplazo | ✅ (5×90 kg confirmado tras PUT) |
| 6ª rutina FREE | ✅ 422 con copy sin culpa |
| `exercise_id` inexistente | ✅ 400 legible |
| DELETE rutina | ✅ 204, recuento correcto |

### Semanas 7–9 — Logger de sesión activa ✅

La pantalla más importante (60% del valor percibido), wireframe en `docs/diseno-ui-ux.md` §6.2.

`/sesion` a pantalla completa fuera del shell (`app/sesion/layout.tsx`, sin tab bar), máquina de estados en
`components/sesion/use-active-session.ts`: arranque desde rutina (`GET /routines/:id`) o libre con picker,
reanudación de la sesión viva (`?resume=`) y una sola sesión activa a la vez. `SetRow` + `Stepper` de 56px
con press-and-hold, `TimerDescanso` XXL con notificación local, autocompletado con `GET /workouts/last-set/:id`,
RPE opcional, dato hero (peso) en display 64. Escritura local-first: cada serie completada escribe el documento
en Dexie y encola la intención en el outbox (los taps del stepper son efímeros hasta confirmar la serie, para no
inflar el outbox). Al finalizar: `ended_at`, flush del outbox y resumen con count-up (volumen, duración, series, PRs)
+ `TarjetaPR` con ignición. `SesionPildora` en el shell para minimizar y volver. Hoy lee red **y** Dexie y fusiona.

### Semanas 10–11 — Sync robusto, celebraciones diferidas y PWA ✅

- **Bug de pérdida de datos corregido** en `flushOutbox`: la confirmación borraba el outbox por `workout_id`,
  así que una serie completada mientras el POST estaba en vuelo se borraba sin haberse enviado nunca. Ahora se
  borran solo los `seq` que viajaron y el workout pasa a `synced` únicamente si no le queda ninguna entrada.
- `flushOutbox` serializado (una pasada en vuelo; si algo encola durante el vuelo se reencadena otra) y con
  cortocircuito offline.
- `lib/offline/sync-state.ts`: store observable (`phase`/`pending`/`online`) + bus de recompensas, consumido con
  `useSyncExternalStore`.
- `BarraSync` (`components/offline/barra-sync.tsx`): franja que solo aparece cuando hay algo que decir
  (sin conexión / sincronizando / pendientes) con copy sin culpa y botón de reintento.
- `CelebracionesDiferidas` en el shell (nunca en `/sesion`, que ya celebra en su resumen): descarga la cola de
  PRs, medallas y racha que devuelve el sync al reconectar (§8.3). `ACHIEVEMENT_LABELS` en `lib/labels.ts`.
- **Background Sync API**: `requestBackgroundSync()` al encolar; el SW despierta con el tag `forja-outbox` y avisa
  a los clientes por `postMessage` (el Bearer vive en la página, no en el SW). Si no hay clientes rechaza a
  propósito para que el navegador reintente. Triggers de respaldo: `online`, `visibilitychange` y arranque.
- **PWA instalada**: el inset del notch pasó de `<body>` (donde se sumaba a cada `min-h-dvh` y hacía scrollear la
  página un notch entero en iOS) a las utilidades `area-segura` / `area-segura-top` en los contenedores de altura
  completa; `/sesion` ya no duplicaba el inset. `apple-touch-icon` explícito (iOS ignora los iconos del manifest).

### Verificaciones ejecutadas (semanas 10–11)

| Prueba | Resultado |
|---|---|
| `pnpm typecheck` (shared + api + web) | ✅ |
| `pnpm build` (14 rutas, standalone) | ✅ |
| `pnpm test` — 4 jest (api) + 8 vitest (web) | ✅ |
| Tags `forja-outbox` / `forja-flush-outbox` presentes en `public/sw.js` compilado | ✅ |
| Test de regresión del outbox: falla con el código anterior, pasa con el nuevo | ✅ |

Tests de sync en `apps/web/lib/offline/sync.test.ts` (vitest + `fake-indexeddb`, Dexie real, `api` mockeada):
envío y marcado `synced`, compactación LWW de varias ediciones, **reintento** tras fallo de red,
**duplicado** (`skipped_stale` sin reencolar), **borrado offline**, la serie completada en vuelo que no se pierde,
mutex de flushes concurrentes y cortocircuito sin conexión.

> No re-verificado E2E contra Postgres real en esta sesión: las pruebas E2E de la tabla anterior siguen siendo
> las de las semanas 3–6. Conviene repetirlas antes de cerrar Fase 1.

## Siguiente: semanas 12–13 — Progreso real (EMPEZAR AQUÍ)

`/progreso` ya muestra datos reales: resumen semanal, volumen, grupos musculares, máquinas, récords y medallas. Falta el pase de accesibilidad.

- [x] API: `GET /analytics/distribution?from&to&by=muscle_group|equipment` (volumen y series por grupo
      **primario** o por equipo), `GET /analytics/prs` (desde `exercise_prs`, con 1RM estimado Epley),
      `GET /analytics/exercise/:id/history?limit=30` (por sesión: serie top, 1RM estimado, volumen, series;
      orden ascendente para graficar; 404 si el ejercicio no existe). Esquemas Zod en
      `packages/shared/src/schemas/analytics.ts`. Todas cuentan solo sets completados de sesiones terminadas.
      **Verificado E2E contra Postgres real (Supabase local, 2026-09-20): 23/23** — agregados exactos,
      exclusión de series incompletas y de la sesión en curso, filtro de rango, desempate por reps,
      `limit`, 400/404 legibles y aislamiento entre usuarios.
- [x] Gráfica de volumen por semana y selector de rango (4 / 12 semanas) conectada a `GET /analytics/volume`:
      `GraficaVolumen` (SVG propio, semana en curso en `--accent` plano, tooltip por barra, flechas de
      teclado, tabla `sr-only`, contraste de barras ≥3:1 en ambos temas), estados de carga/vacío/error y
      comparación contra la semana pasada sin % negativo mientras la semana sigue en curso. Helpers puros en
      `lib/progreso/volumen.ts` con 7 tests. 
- [x] Tarjeta de récords personales desde `GET /analytics/prs`: más reciente primero, 5 visibles + "Ver todos",
      fecha relativa, estados de carga/vacío/error. Es histórica (el selector de semanas no la acota).
      **Decisión del founder (2026-09-20):** PR = más peso por ejercicio (desempate por reps) y solo cuentan
      sesiones TERMINADAS. `detectPrs` ahora filtra `ended_at`; antes un sync a mitad de sesión (Background Sync
      tras cada serie) materializaba el PR y el resumen de `/sesion` mostraba 0 PRs. E2E 27/27.
- [x] Heatmap muscular (wireframe §6.2; el plan no tiene §6.4) desde `GET /analytics/distribution?by=muscle_group`,
      acotado por el selector de semanas. Mide **series**, no kg (el peso corporal registra 0 kg). Figura geométrica
      frente/espalda con 11 grupos; `full_body` y `cardio` como chips. Rampa secuencial de un tono `--heat-1..4`
      validada en ambos temas (en claro el último paso baja hacia la tinta para caber 4 pasos ≥2:1), 4 pasos
      relativos al grupo más trabajado, leyenda con rangos, flechas de teclado, tabla `sr-only`.
      Solo cuenta el grupo PRIMARIO del ejercicio (secundarios fuera).
- [x] Barras "por máquina" desde `GET /analytics/distribution?by=equipment`, acotadas por el selector: series por
      tipo de equipo, horizontales, ordenadas, valor en la punta, un solo gris (sin leyenda: una serie), tabla
      `sr-only` con series y kg.
- [x] Vitrina de medallas desde `GET /me/achievements` (catálogo completo + `earned_at` + progreso de las
      bloqueadas). Reglas de logros movidas a `@forja/shared` (`ACHIEVEMENT_RULES`): la MISMA fuente otorga en el
      sync y calcula el progreso en la vitrina. `prs_25` queda `measurable: false` (sin log de eventos de PR).
      Migración `0004_logros_acentos.sql` (acentos/ñ en nombres y descripciones sembrados en ASCII). UI: rombos por
      categoría con el metal de su tier (tokens `--tier-*` en `globals.css`, ≥3:1 en ambos temas), silueta con
      contraste ≥3:1 para las bloqueadas, detalle con barra de progreso gris (el oro solo para lo ganado); abre en la
      medalla más cercana a ganarse. E2E 36/36.
- [x] Resumen semanal: `GET /analytics/weekly-summary?week=YYYY-MM-DD` (lunes UTC; por defecto la última semana
      completa; 400 legible para semana en curso/no lunes) con sesiones vs objetivo, volumen vs semana anterior,
      series, PRs cuya sesión cayó en la semana, medallas ganadas en la semana y racha actual. Tarjeta arriba de
      `/progreso` con `AnilloForja` (igniciona solo si se cumplió el objetivo), copy sin culpa (semana corta = "Cada
      una suma"; 0 = "El descanso también es parte del entrenamiento"), flechas para semanas anteriores. El selector
      de rango bajó a una fila "Tendencias" encima de lo que sí acota. E2E 47/47.
      Limitaciones: `weekly_goal` es el ACTUAL (no hay histórico del objetivo); ~~PRs superados después no aparecen en
      su semana~~ (resuelto con el log `pr_events`, 2026-11-27); la racha solo se muestra en la semana más reciente. Sin notificación
      push de los lunes: no hay infraestructura de push todavía.
- [~] Pase de accesibilidad (en curso, 2026-09-21). Hecho y verificado:
      - Contraste AA en tema claro: `--accent` #966418, `--fg-muted` #676d7b; tokens de estado `--positive`/`--danger`/
        `--warning` e ignición `--ignicion-desde/hasta` con versión clara ≥4.5:1; ya nadie usa la paleta cruda.
        Texto con opacidad (hint "(opcional)", series pendientes) pasado a `--fg-muted`.
      - Objetivos táctiles: 56 px en `/sesion`, 44 px en el resto (sin controles <44 px medidos a 300 px).
      - Nombres accesibles: switch "Perfil público", barra de progreso de medallas.
      - Foco visible en buscadores (`focus-within`); diálogos modales con foco dentro, Tab atrapado, Escape y retorno
        del foco (`useDialog`/`Dialogo`, los 5 modales).
      - Scroll horizontal en móvil causado por las tablas `sr-only` (una `<table>` ignora `width:1px`): ahora el
        `sr-only` va en un div.
      - axe-core 4.13 (WCAG 2.0/2.1/2.2 A+AA): **0 violaciones** en `/login`, `/onboarding` y `/progreso` completo
        (datos simulados), tema oscuro y claro. Layout de `/progreso` revisado a 300 px sin desbordes.
      Con sesión iniciada (rama en :3098/:3099, datos reales): **0 violaciones axe** en `/hoy`, `/entrenar`,
      `/entrenar/nueva`, `/ejercicios` (incl. chip activo y sheet de detalle), `/perfil`, `/progreso` y `/sesion`
      (vacía, picker y logger), ambos temas. Corregido en esta vuelta: enlace activo del sidebar y chip activo
      (oro sobre su tinte = 4.2:1 → texto `--fg`), chips de filtro a 44 px, logo del sidebar a 44 px, y en `/sesion`
      todo a 56 px: RPE en rejilla 3×3 con `aria-pressed` + grupo con nombre (antes 32 px y estado solo por color),
      enlaces de navegación, "Añadir ejercicio" y "Finalizar". Diálogos verificados con datos reales (foco, Escape,
      retorno). De paso: bug de `secondary_muscles` (llegaba como texto y rompía el detalle de ejercicio).
      **Lighthouse 12 sobre build de producción (2026-10-12)**, sesión iniciada con datos reales, 8 rutas × 2 temas:
      accesibilidad, buenas prácticas y SEO **100** en todas (móvil y escritorio); rendimiento móvil 99–100.
      Escritorio: `/login` 85 (Google Fonts bloquea el render ~850 ms en frío → **migrado a `next/font` el 2026-10-13**:
      re-medido 3× en la misma máquina, FCP 0.5–0.6 s → 0.2 s, ya sin petición a Google; 100 en las 4 categorías) y `/progreso` 93
      (CLS 0.116). **Corregido el 2026-10-14**: medido por elemento, el salto no era el alto del heatmap sino el
      resumen semanal (abarca las dos columnas y su esqueleto medía 120 px contra ~170+ del estado listo), que
      empujaba todo `/progreso` hacia abajo. Los esqueletos del resumen y del heatmap copian ahora la geometría
      del estado listo. Con la API retrasada 800 ms (Chrome headless, 1350×940): con datos 0.134 → 0.021 (el
      resto son las listas de PRs/medallas de la semana, de alto variable), sin datos 0.063 → 0; móvil 0.
      Árbol de accesibilidad de Chrome revisado (lo que leen los lectores de pantalla): tablas `sr-only` con
      encabezados de fila/columna, `dialog` con nombre, landmarks `main`/`navigation`. Corregido: el chip de racha
      solo anunciaba "1" (ahora "Racha de 1 semana") y en `/entrenar` vacío "Entrenamiento libre" era un botón
      dentro de un enlace (control anidado, dos paradas de foco).
      Pendiente: pasada MANUAL con VoiceOver (iOS Safari) y TalkBack (Android Chrome): no se puede automatizar.
      Guion: login → Hoy → empezar sesión libre → añadir ejercicio → completar serie (stepper, RPE) → finalizar →
      resumen; abrir y cerrar el detalle de un ejercicio (¿el rotor sale del diálogo? Chrome no poda el fondo con
      `aria-modal`; si VoiceOver lo lee, añadir `inert` al resto); recorrer gráfica y heatmap con flechas.

## Cierre de Fase 1 — batería E2E (2026-10-13)

Suites versionadas en `forja/e2e/` (paquete `@forja/e2e`, fuera de CI porque necesitan Postgres y Chrome):

```bash
supabase start                                   # Postgres + Auth reales
pnpm build                                       # el SW solo existe en build de producción
node apps/api/dist/main.js & pnpm --filter @forja/web start &   # con .env exportado
pnpm e2e                                         # = e2e:api && e2e:web
```

Cada corrida crea usuarios `e2e-*@forja.test` nuevos (no choca con datos previos). Las claves de Supabase se leen
de `supabase status` o de `SUPA_ANON`/`SUPA_SERVICE`; Chrome de `CHROME_PATH`.

| Suite | Qué cubre | Resultado |
|---|---|---|
| `e2e/api.mjs` | Recompensas pendientes, borrado de cuenta, auth/JWT con `user_role`, onboarding, catálogo, rutinas y límite FREE, logger por sync (series a mitad de sesión, finalizar, PRs, medallas, racha), reenvío idéntico, LWW, lote con ítem roto, sesión abandonada, borrado, corrección de PRs, analytics, vitrina y aislamiento entre usuarios | **101/101** |
| `e2e/web.mjs` | Navegador real contra build de producción con SW: sesión desde rutina con los botones del logger, resumen y tarjetas de PR, outbox local-first; corte de red a mitad, recarga dura offline, finalizar offline, Hoy offline, reconexión y sync automático | **34/34** |

Corregido en este cierre (cada fix con su prueba; las suites fallan con el código anterior):

- **Recarga offline a mitad de sesión = pantalla en blanco.** La URL conserva `?routine=` toda la sesión; al
  recargar, el logger redirigía a `?resume=` con `router.replace`, que pide el payload RSC al servidor. Ahora
  `pickLocalSession` (`lib/offline/db.ts`) reanuda en su sitio y solo reescribe la URL con `history.replaceState`.
- **`total_volume_kg` sumaba sesiones sin terminar** (alimenta las medallas de volumen; una sesión abandonada
  contaba para siempre). Ahora solo sesiones terminadas, como PRs y analytics.
- **Borrar o corregir la sesión que tenía el PR no lo bajaba.** `detectPrs` recalcula desde los datos cada
  ejercicio afectado (incluidos los que una edición quita y los de sesiones borradas): sube y se celebra, baja en
  silencio con la fecha de la sesión que ahora lo sostiene, o desaparece si no quedan series.
- **Copy de `BarraSync`**: "1 sesión guardadas aquí" / "1 sesión pendientes de subir" (concordancia).

### Recompensas pendientes: ninguna celebración se pierde (2026-10-13)

Antes las recompensas solo viajaban en la respuesta del POST de sync que APLICABA la sesión: si esa respuesta se
perdía (navegación al reconectar, red que cae a mitad, app cerrada), el reintento daba `skipped_stale` sin
recompensas y la celebración se perdía aunque el PR quedara guardado. Además las medallas y la racha de una sesión
terminada ONLINE nunca se celebraban (el resumen de `/sesion` solo muestra PRs y el shell no está montado ahí).

- Migración `0005_recompensas_pendientes.sql`: tabla `pending_rewards` (`kind` pr/achievement/streak, `payload`,
  `seen_at`) con RLS de lectura propia. `REWARD_KINDS` espejo en `@forja/shared`. **En producción hay que aplicarla
  (`supabase db push`).**
- El sync escribe cada recompensa en la misma transacción que la calcula. `GET /me/rewards` (no vistas, en orden,
  máx. 50) y `POST /me/rewards/ack` (204, idempotente, solo las propias).
- `CelebracionesDiferidas` celebra desde el servidor (al montar, cuando un sync trae recompensas y al terminar cada
  pasada) y confirma cada una al cerrarla. Entrega "al menos una vez": un ack fallido se recuerda en localStorage,
  se oculta y se reintenta. El SW no cachea `/me/rewards` (Network-Only).
- `/sesion` celebra sus PRs con las pendientes del servidor y los confirma; medallas y racha las celebra Hoy al
  volver. Copy de la racha neutral ("Cumpliste tu objetivo de la semana": ya no implica offline).
- Pruebas: `recompensas.test.ts` (11), E2E API **101/101** (respuesta perdida, sin duplicados, ack ajeno, 400/401,
  racha, bajada sin pendiente), E2E navegador **34/34** (medallas en Hoy sin repetir PRs, nada se repite al recargar,
  PR diferido al reconectar).

### Zona horaria por usuario (2026-11-27)

Las semanas (gráfica de volumen, resumen semanal, distribución por `weeks` y racha) se agrupaban con
`date_trunc('week')` en la zona de la BD (UTC): una sesión del domingo en la noche en México caía en la semana
siguiente. Ahora se cortan en el lunes 00:00 de la zona del usuario.

- Migración `0006_zona_horaria.sql`: `profiles.time_zone` (IANA, default `America/Mexico_City`) y un trigger
  que rechaza zonas que Postgres no reconoce (22023), porque `profiles` también se actualiza directo por RLS.
- API: `started_at at time zone tz` para agrupar y `<timestamp local> at time zone tz` para los cortes (correcto
  también con cambio de horario). `GET /analytics/distribution` acepta `weeks` (mismo corte que `/volume`).
  `PATCH /me` y el onboarding aceptan `time_zone` (Zod con Intl + 400 legible si Postgres no la conoce).
- Web: el onboarding manda la zona del dispositivo y `AuthGate` la alinea con `PATCH /me` si cambia. Hoy,
  la gráfica y las tarjetas usan la zona del perfil; Perfil la muestra.
- Como `weekly_goal`, cambiar la zona no recalcula la racha guardada: se recalcula en el siguiente sync.
- Pruebas: E2E de API con usuarios CDMX y UTC (volumen, resumen, distribución, racha, trigger por RLS);
  vitest de `weekKey`/`fillWeeks` con zona.

### `pnpm dev` carga el `.env` sin choque de puertos (2026-11-27)

Antes `pnpm dev` no servía tal cual: Turbo 2 (modo estricto) descarta las variables no declaradas en `turbo.json`,
la API nunca leía `.env` (salía con "Variables de entorno invalidas: DATABASE_URL, SUPABASE_URL") y, si se exportaba
el `.env` a mano, el `PORT=3001` de la API movía también a Next.js fuera de `:3000`.

- `apps/api`: `nest start --watch --exec "node --env-file=../../.env"`; `apps/web`:
  `node --env-file=../../.env node_modules/next/dist/bin/next dev -p 3000`. `--env-file` (Node ≥ 20.6) nunca pisa
  variables ya exportadas.
- Verificado con `pnpm dev` a secas sobre `supabase start`: web `:3000` (la anon key llega al bundle), API `:3001`,
  **E2E API 101/101**; con el `.env` exportado (el workaround viejo) siguen en `:3000`/`:3001`; `PORT=3005` exportado
  gana al archivo; el watch de la API reinicia tras editar sin `EADDRINUSE`.
- Requisito: `forja/.env` debe existir (`cp .env.example .env`); sin él `node` aborta con "not found".

### Borrado de cuenta completo: `DELETE /me` borra también `auth.users` (2026-11-27)

Antes `DELETE /me` borraba el perfil pero el usuario seguía en `auth.users`: podía volver a iniciar sesión (y caía
en el onboarding como cuenta nueva).

- `SupabaseAdminService` (`apps/api/src/auth/supabase-admin.service.ts`): `DELETE /auth/v1/admin/users/:id` con la
  nueva variable **opcional** `SUPABASE_SERVICE_ROLE_KEY` (documentada en `.env.example`; acepta la clave legacy JWT
  y la nueva `sb_secret_…`). 404 cuenta como ya borrado (idempotente).
- Orden: primero `auth.users` (su cascada se lleva el perfil y los datos); si la Admin API falla → 502 legible y no se
  borra nada, para poder reintentar. Sin la clave se conserva el comportamiento anterior (solo el perfil) y la API
  deja un `WARN` en el log.
- El JWT ya emitido sigue siendo válido hasta que expira (la API no consulta `auth.users` por request), pero sin perfil
  todo responde 404 y ya no hay refresh ni login.
- Pruebas: jest 16/16 (`supabase-admin.service.spec.ts`, `me.controller.spec.ts`: orden, sin clave, fallo sin borrar
  nada). **E2E API 123/123** con la clave (nueva sección "Borrado de cuenta"), navegador **36/36**; con la API sin
  el cambio falla 2 checks
  (vuelve a iniciar sesión, sigue en `auth.users`). Sin la clave: 204, `WARN` y el login sigue funcionando.
- El E2E necesita `SUPABASE_SERVICE_ROLE_KEY` en el `.env` de la API (local: `SERVICE_ROLE_KEY` de `supabase status`).
- **Producción:** definir `SUPABASE_SERVICE_ROLE_KEY` en el proyecto `api` de Vercel (secreta, nunca `NEXT_PUBLIC_`).

### `skipped_stale` en el cliente: gana la copia del servidor (2026-11-27)

Antes, cuando el sync respondía `skipped_stale` (otro dispositivo guardó una versión más nueva), el cliente limpiaba
el outbox pero se quedaba con su copia local vieja marcada como `synced`.

- API: `GET /workouts/:id` (ya estaba en el contrato de `arquitectura.md` §4) devuelve el documento completo con la
  forma de `WorkoutSchema`; 404 si no existe o es de otro usuario.
- `flushOutbox`: los `applied` se confirman como antes; para los `skipped_stale` primero se descarga la copia del
  servidor y, en la MISMA transacción de Dexie que borra sus `seq`, reemplaza la local **solo si ya no queda ninguna
  entrada en el outbox** para ese workout. Una edición (o un descarte) hecha durante el POST o durante la descarga
  gana: viaja en la siguiente pasada y decide el LWW del servidor.
- Si la descarga falla por red, esas entradas siguen en el outbox: la siguiente pasada las reenvía (el servidor vuelve a
  responder `skipped_stale`, sin recompensas) y reintenta. Lo mismo si la copia es MÁS VIEJA que la enviada (la cache
  NetworkFirst del SW sin red): `skipped_stale` garantiza que la real es >= la enviada. Un 404 (borrado en otro
  dispositivo) confirma y conserva la copia local.
- Varias pestañas comparten Dexie pero no el `inFlight`: tampoco se reemplaza si la local ya no es la que viajó
  (otra pestaña la editó o la descartó y ya la sincronizó durante la descarga).
- Pruebas: vitest `sync.test.ts` 17/17, con 9 casos nuevos (reemplazo; NO pisa si se editó durante el POST o durante
  la descarga; NO resucita un descarte; NO acepta una copia vieja de cache; NO pisa ni resucita lo que otra pestaña ya
  sincronizó; fallo de red sin pérdida y con las recompensas del lote; 404). E2E API 121/121 (`GET /workouts/:id`: documento igual al último upsert aplicado, 404 ajeno o
  inexistente, 400 sin uuid) y navegador 36/36.

### Gráfica de volumen: suma las sesiones offline sin sincronizar (2026-11-27)

Antes, `VolumenSemanal` solo pintaba `GET /analytics/volume` (offline: la última respuesta en cache del SW), así que
una sesión terminada sin red no aparecía hasta sincronizar, aunque Hoy ya la mostraba.

- `volumenPendienteLocal()` (`lib/progreso/volumen-local.ts`): toma de Dexie los workouts `pending` con `ended_at` y
  calcula su volumen (kg × reps de series completadas, igual que el backend).
- Sin doble conteo, gana la copia de red: con `GET /workouts?from=&to=` (rango de esas sesiones, paginando) se
  descartan las que el servidor ya tiene terminadas (editadas tras sincronizar, o respuesta del sync perdida). Las que
  el servidor tiene sin terminar o no tiene, cuentan. Sin red no hay cómo saberlo: cuentan las locales.
- `sumarVolumenLocal()` las agrega en la semana de su `started_at` con `weekKey(date, profile.time_zone)`, antes de
  `fillWeeks`.
- Pruebas: vitest `volumen.test.ts` (+3) y `volumen-local.test.ts` (4: sin pendientes no pide red; cuenta las que la
  red no tiene terminadas; NO cuenta dos veces la que la red ya tiene, con paginación; sin red cuentan las locales).
  E2E navegador: `/progreso` online 1,380 kg → offline con la sesión sin sincronizar 2,780 kg → tras sincronizar
  2,780 kg (no se cuenta dos veces).

### Log de eventos de PR, `prs_25` y semanas de gracia (2026-11-27)

Migración `00000000000007_log_prs.sql` (**el dueño la aplica en producción antes de mergear**): tabla `pr_events`
con RLS (lectura del dueño o perfil público, como `exercise_prs`; escritura solo backend) y backfill del historial.

- Un evento por (sesión terminada, ejercicio) cuya mejor serie superó a todas las anteriores (orden `ended_at`,
  como `detectPrs`; la primera vez de un ejercicio cuenta, igual que se celebra). Se RECALCULA por ejercicio
  afectado en cada sync (`rebuildPrEvents`), así que sigue a correcciones y borrados: sin eventos fantasma.
- `prs_25` medible: la métrica `prs` (otorgar y vitrina) cuenta `pr_events`, no los PRs vigentes.
- Resumen semanal: los PRs salen del log (el mejor por ejercicio de la semana), así que un PR superado después
  sigue en su semana. `GET /analytics/prs` sigue mostrando solo los vigentes.
- Racha con gracia (`computeStreak` en `workouts/streak.ts`, diseño §8): cada 4 semanas cumplidas de la racha
  +1 gracia (`user_stats.grace_weeks`); una semana pasada sin cumplir consume una y la racha sigue (la puenteada no
  suma); sin gracia, la racha vuelve a 0. La semana en curso nunca rompe ni consume. Tope: 2 gracias acumuladas.
- Pruebas: jest `streak.spec.ts` (10) y reglas de logros; e2e:api con PR superado en el resumen, progreso y medalla
  `prs_25` (incluida una corrección que baja el log) y racha con gracia.

### `SesionPildora` con `liveQuery` de Dexie, sin sondeo (2026-11-27)

Antes la píldora leía Dexie cada 3 s: tardaba hasta 3 s en reaccionar y despertaba la página aunque nada cambiara.

- `observeActiveLocalWorkout(onChange)` en `lib/offline/db.ts` envuelve `liveQuery(getActiveLocalWorkout)` y devuelve
  la función para dejar de observar. La píldora se suscribe al montar y se desuscribe al desmontar.
- Dexie avisa al empezar, terminar o descartar la sesión, también desde otra pestaña (BroadcastChannel). El
  cronómetro de 1 s sigue igual; descartar ya no fuerza `setActive(null)`: llega por `liveQuery`.
- Pruebas: vitest `db.test.ts` (+2: emite al empezar/terminar/descartar; al desuscribirse no avisa). E2E navegador:
  la píldora aparece al salir de `/sesion` y desaparece en < 1.5 s cuando otra pestaña descarta la sesión.

### Builder de rutinas: reordenar arrastrando del handle (2026-11-27)

- Handle `GripVertical` en cada tarjeta del builder, con Pointer Events nativos (sin librería de dnd: no suma
  bundle). Reordena en vivo comparando el puntero con el punto medio de las demás tarjetas y hace scroll solo cerca
  de los bordes (abajo deja libre la barra fija de Guardar + tab bar). La tarjeta arrastrada se marca con borde
  `--accent` plano.
- Las flechas Subir/Bajar se quedan: son la alternativa de teclado, lector de pantalla y un solo puntero (WCAG
  2.5.7). Por eso el handle no entra en el orden de Tab. Una región `aria-live` anuncia "Nombre: posición X de N"
  tras mover con flechas o al soltar.
- Helpers puros `moveItem`/`targetIndex` en `lib/rutinas/reordenar.ts`. Pruebas: vitest +9 (76/76). E2E navegador
  **45/45**: arrastrar la 3ª tarjeta al principio, guardar y comprobar el orden por API; la flecha "Bajar" sigue
  funcionando.

### Splash screens de iOS generadas en build (2026-11-27)

- `lib/pwa/splash.ts`: 14 tamaños de iPhone (solo vertical) y 9 de iPad (vertical y horizontal) = 32 variantes,
  cada una con su media query exacta (`device-width/height` en CSS px de vertical + `-webkit-device-pixel-ratio` +
  `orientation`). `appleWebApp.startupImage` en `app/layout.tsx` emite los 32 `<link rel="apple-touch-startup-image">`.
- `app/splash/[slug]/route.tsx`: `ImageResponse` de `next/og` prerenderizado en build (`force-static`,
  `generateStaticParams`, `dynamicParams = false` ⇒ 404 para otros tamaños). Fondo `#0c0e12` (oscuro es el único
  tema al arrancar) e `icon-512.png` centrado al 40 % del lado corto, sin texto. Ningún PNG versionado.
- Pruebas: vitest `splash.test.ts` (6). E2E navegador: `/login` declara 32 enlaces y la primera splash responde
  200 `image/png`.
- Para añadir un dispositivo nuevo basta con agregarlo a `SPLASH_DEVICES`.

### zod fuera de las pantallas que no validan (2026-11-27)

- Causa: `dist-esm/package.json` (el marcador `type: module` que escribe `scripts/write-esm-marker.mjs`) es el
  package.json más cercano a los módulos ESM de `@forja/shared`, y webpack lee `sideEffects` de ahí, no de la raíz
  del paquete. Sin `sideEffects: false` en el marcador, importar un enum o `PLAN_LIMITS` arrastraba todos los esquemas
  y zod. El marcador ahora lleva `sideEffects: false`.
- `NuevoEjercicioForm` (solo ADMIN) se carga con `next/dynamic` en `/ejercicios`.
- First Load JS: `/ejercicios` 219 → 204 kB, `/entrenar` 220 → 205 kB, `/sesion` 223 → 209 kB; `/onboarding` y el
  builder de rutinas (las que validan con zod en el cliente) siguen llevándolo. Ya no hace falta preferir
  `import type` por miedo a zod: importar valores de `@forja/shared` solo trae lo que se usa.

### Despliegue: Vercel + migraciones y humo en Actions (2026-11-27)

- Despliegue: integración Git de Vercel, dos proyectos (`web` con raíz `forja/apps/web`, `api` con raíz
  `forja/apps/api`). Un solo entorno: producción, al mergear a `main`. Sin previews
  (`git.deploymentEnabled` `{"**": false, "main": true}` en el `vercel.json` de cada app). Producción:
  `https://web-ten-khaki-86.vercel.app` y `https://api-six-tau-49.vercel.app/v1`.
- Deployment Protection solo para previews (no se generan): producción es pública. Se borraron los deployments
  de preview viejos y los entornos de GitHub `Preview – web`/`Preview – api`/`Production` (el de agosto).
- `ci.yml`, job `migrate` (solo `push` a `main`, después de `verify`): `supabase db push --linked` contra el proyecto
  `forja` de Supabase. Se activa con la variable `SUPABASE_PROJECT_REF` y el secreto `SUPABASE_ACCESS_TOKEN`; sin la
  variable se salta. Vercel no espera a Actions, así que toda migración debe ser aditiva (compatible con la API
  anterior).
- `smoke.yml`: con cada deployment de producción en `success` prueba `/v1/health` (con `db: true`) en la API y
  `/login`, `/manifest.webmanifest`, `/sw.js` y una splash en la web.
- Producción verificada el 2026-11-27: migraciones 0001–0007 aplicadas (`supabase migration list --linked`) y
  `/v1/health` → `{"status":"ok","db":true}`.

### Timer de descanso con hora límite y aviso desde el Service Worker (2026-11-27)

- `TimerDescanso` cuenta contra una hora límite (`endsAt`) en vez de restar 1 cada segundo: con la pestaña oculta o
  ralentizada el tiempo sigue siendo exacto, y al volver después del final celebra una sola vez. Helpers puros
  `restante`/`ajustar` en `lib/sesion/descanso.ts`.
- El SW es el único que notifica: la página le manda la hora límite (`forja-descanso`) y la cancela al saltar o
  desmontar; el SW espera dentro de `waitUntil` y muestra "Descanso terminado" solo si no hay una ventana visible y
  enfocada. El tap enfoca `/sesion` (o la abre). Lógica inyectable y probada en `lib/offline/descanso-sw.ts`.
- Corregido: `new Notification(...)` lanza "Illegal constructor" en Android Chrome; ahora se usa
  `registration.showNotification` (el constructor queda como último recurso sin SW).
- Límites conocidos: Chrome corta los eventos del SW a ~5 min (un descanso más largo puede no avisar en segundo
  plano) y iOS suspende el SW con la PWA en segundo plano (allí el aviso llega al volver). Lo único fiable en iOS es
  Web Push desde el servidor (librería `web-push`, MIT, con VAPID propio): queda para cuando haya infraestructura
  de push.
- Pruebas: vitest +12 (`descanso.test.ts` 7, `descanso-sw.test.ts` 5). Chrome real: con la página cerrada, el SW
  muestra el aviso a los 3 s; programado y cancelado, ninguno.

### Fase 2 — Capa social, bloques 2A y 2B (2026-11-29, rama `feat/social-api`)

Plan en `docs/plan-fase2-social.md`. Funciones de twitter-clone reconstruidas como `SocialModule` en NestJS y
pantallas App Router (sin MongoDB/next-auth).

- Migraciones aditivas `0008_social` (RLS endurecida), `0009_social_likes_avatares` (`post_likes`, `avatar_path`,
  bucket `avatars`) y `0010_social_comentarios_notificaciones` (texto libre, `post_comments`, `notifications` +
  enum espejo `NOTIFICATION_TYPES`, `bio`, `notification_prefs`). **Producción: las aplica el job `migrate` al
  mergear a `main`.**
- API: feed keyset, posts de workout o texto, likes, comentarios, notificaciones in-app, búsqueda, sugerencias,
  perfiles públicos (privado ⇒ 404), follow, copiar rutina con `PLAN_LIMITS`. Contratos en `arquitectura.md` §4.
- Web: `/feed` (5ª pestaña, composer, búsqueda, "A quién seguir"), `/u/[username]`, `/post/[id]`,
  `/notificaciones` con indicador discreto, avatar (Storage directo) + bio + preferencias en `/perfil`, publicar
  desde el resumen de `/sesion`. Social solo online; el SW no cachea sus rutas y el outbox no cambia.
- Desviación del plan: no hay `/me/avatar-upload-url`; el cliente sube a Storage con su sesión (la regla "Supabase
  solo para auth y media" lo permite) y la RLS de Storage limita a `avatars/{uid}/`.
- Corregido al verificar: `INSERT … SELECT $N` sin cast fallaba con `uuid = text` (follow/like/comentario y la
  copia de rutinas): casts `::uuid`.

#### Perfiles públicos por defecto (migración 0011, decisión 2026-11-29)

`0011_perfil_publico_por_defecto` cambia el default de `profiles.is_public` a `true`: los perfiles nuevos nacen
públicos y pueden hacerse privados en Perfil. A propósito NO toca las filas existentes — quien hoy es privado
nunca optó por ser público. El onboarding lo anuncia en una línea muted y el e2e ejercita los caminos privados
con `PATCH /me {is_public:false}` explícito.

| Prueba | Resultado |
|---|---|
| `pnpm typecheck` / `pnpm build` | ✅ |
| `pnpm test` | jest 45/45, vitest 104/104 |
| Migraciones 0001–0010 en `supabase start` limpio | ✅ |
| `e2e/api.mjs` | 139/139 |
| `e2e/social.mjs` (2A + 2B, incl. RLS directa por PostgREST y Storage) | 82/82 |
| `e2e/web.mjs` (regresión offline) | 47/47 |
| `e2e/a11y.mjs` (axe WCAG 2.x A+AA, 4 rutas sociales × 2 temas × escritorio/móvil + objetivos ≥44 px en móvil) | 24/24, 0 violaciones (corregidos 3 objetivos de 40–42 px en `TarjetaPost` y el hilo) |

### Fase 2C — Catálogo free-exercise-db (2026-11-29, rama `feat/catalogo-free-exercise-db`)

Dataset [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense) fijado en `f00c92c` y versionado
verbatim en `supabase/catalogo/free-exercise-db.f00c92c.json`; traducción es-MX de nombre + instrucciones en
`free-exercise-db.es.json` (los 876 ids, nombres únicos, mismo número de líneas que la fuente — lo valida
`generar.mjs` y aborta si falta algo).

- **`supabase/catalogo/`**: `mapeo.mjs` (músculos/equipo/categoría/nivel → enums FORJA, falla ruidoso en valor
  desconocido; `mapeo.test.mjs` con `node --test`), `generar.mjs` (`pnpm catalogo:generar`, determinista) y
  `subir-imagenes.mjs` (`pnpm catalogo:imagenes`, idempotente por HEAD, ~8 en paralelo, sin deps nuevas).
- **Migración `0012` generada**: enums `exercise_level`/`exercise_category` (espejo `EXERCISE_LEVELS`/
  `EXERCISE_CATEGORIES` en shared), columnas `source_id` único, `name_en`, `instructions`, `level`, `category`,
  `media_paths`; bucket público `exercise-media` con la misma guarda `if exists storage` que 0009 (modo B). Los 14
  seeds de 0002 se enlazan con `update … where name = … and source_id is null` (conservan uuid, nombre es-MX y
  descripción; mapeo explícito en `generar.mjs`); los otros 862 entran con `on conflict (source_id) do nothing`.
- **API**: `ExerciseSchema` + `CreateExerciseSchema` (ADMIN puede dar `instructions`/`level`/`category`);
  `exercises.service` selecciona las columnas nuevas y `q` coincide con `name` O `name_en`, insensible a acentos y
  mayúsculas vía `lower(translate(…))` en ambos lados, con `%`/`_` escapados (portable a los dos modos de BD, sin extensión).
- **Web**: `lib/supabase/media.ts` (`exerciseMediaUrl`), `EjercicioThumb` en `/ejercicios` y en el picker de
  rutinas (placeholder con icono si no hay media), ficha con imágenes "Inicio"/"Final", instrucciones en `<ol>`,
  nivel/categoría con `LEVEL_LABELS`/`CATEGORY_LABELS` y "En inglés: …"; `sw.ts` sube `forja-media` a 600 entradas.
- **Corregido al verificar**: `arr()` del generador no escapaba `'` dentro del literal SQL (una traducción con
  `'T'` rompía el insert); Storage local devuelve 400 (no 404) en HEAD de objeto inexistente y exige la clave
  `sb_secret_…` (no el JWT service_role heredado) — `existe()` acepta ambos códigos.

| Prueba | Resultado |
|---|---|
| `node --test supabase/catalogo/mapeo.test.mjs` | 8/8 |
| `pnpm catalogo:generar` determinista (dos corridas idénticas) | ✅ |
| `pnpm typecheck` / `pnpm build` / `pnpm test` | ✅ (jest 45/45, vitest 106/106) |
| `supabase db reset` con 0001–0012 | ✅ 876 filas, 14 seeds enlazados |
| `pnpm catalogo:imagenes` (local) | 1745 subidas + 1 existente, 0 fallos; 2ª corrida: 1746 omitidas |
| `e2e/api.mjs` | 145/145 (876 en catálogo, "bench press"="press banca", búsqueda con y sin acento, `%` literal, detalle con instrucciones + 2 media_paths) |
| `e2e/social.mjs` | 82/82 |
| `e2e/web.mjs` | 49/49 (miniatura carga, ficha con Inicio/Final e instrucciones) |
| `e2e/a11y.mjs` | 36/36, 0 violaciones (incluye `/ejercicios` y la ficha, ambos temas, escritorio/móvil; corregidos input de búsqueda a ≥44 px y contraste de textos secundarios en el sheet) |

## Después (en orden)

1. **Fase 2C — Catálogo free-exercise-db: HECHA y verificada** (rama `feat/catalogo-free-exercise-db`, apilada
   sobre `feat/social-api`, pendiente de mergear). Pendiente solo contra producción: correr `catalogo:imagenes`
   con las credenciales reales tras aplicar 0012.
2. Pasada manual con VoiceOver/TalkBack (también rutas sociales y detalle de ejercicio).
3. Mergear Fase 2 + 2C a `main` (aplica 0008–0012 en producción) y correr el script de imágenes contra producción.
4. Fase 3 (Stripe + IA genérica) según `docs/arquitectura.md` §7.

## Deuda técnica registrada


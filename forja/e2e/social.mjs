// E2E social — Fase 2A + 2B. Postgres real (Supabase local) + API compilada + JWT reales.
// Requisitos: `supabase start`, API en :3001, migraciones 0001-0010 aplicadas.
// Uso: pnpm --filter @forja/e2e e2e:social
import { randomUUID } from "node:crypto";
import { call, check, config, finish, newUser, onboard, section, signIn } from "./lib.mjs";

const iso = (d) => new Date(d).toISOString();
const now = Date.now();

const set = (position, weight_kg, reps) => ({ id: randomUUID(), position, weight_kg, reps, rpe: null, is_completed: true });
const workout = ({ id = randomUUID(), started_at, ended_at = null, exercise_id, title = "E2E social" }) => ({
  id, routine_id: null, title, started_at: iso(started_at), ended_at: ended_at ? iso(ended_at) : null,
  client_updated_at: iso(now),
  exercises: [{ id: randomUUID(), exercise_id, position: 1, sets: [set(1, 60, 8)] }],
});
const upsert = (w) => ({ op: "upsert", workout: w });
const sync = (token, w) => call(token, "POST", "/sync/workouts", { operations: [upsert(w)] });

/** PostgREST directo con token de usuario (la RLS es la red de seguridad). */
const rest = (token, method, path, body) =>
  fetch(`${config.supabase}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: config.anon,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

const storageUpload = (token, path) =>
  fetch(`${config.supabase}/storage/v1/object/avatars/${path}`, {
    method: "POST",
    headers: {
      apikey: config.anon,
      Authorization: `Bearer ${token}`,
      "Content-Type": "image/webp",
    },
    body: Buffer.from([0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

/* ================================================================== */

const A = await newUser("soa");
const B = await newUser("sob");
const C = await newUser("soc");
const nameA = `e2e_a_${String(now).slice(-8)}`;
const nameB = `e2e_b_${String(now).slice(-8)}`;
const nameC = `e2e_c_${String(now).slice(-8)}`;
await onboard(A, nameA);
await onboard(B, nameB);
await onboard(C, nameC);
// Los perfiles nacen publicos (0011): A y C se hacen privados explicitos para
// ejercitar los caminos de perfil privado. C se queda privado en toda la corrida.
await call(A.token, "PATCH", "/me", { is_public: false });
await call(C.token, "PATCH", "/me", { is_public: false });

section("Visibilidad de perfiles");
let r = await call(B.token, "GET", `/users/${nameA}`);
check("GET /users de perfil privado → 404", r.status === 404, r);
check("follow a perfil privado → 404", (await call(B.token, "POST", `/users/${nameA}/follow`)).status === 404);
check("seguirme a mi mismo → 400 legible", await call(A.token, "POST", `/users/${nameA}/follow`).then((r) => r.status === 400 && /ti mismo/.test(r.body?.message)));
check("hacer publico a A", (await call(A.token, "PATCH", "/me", { is_public: true })).status === 200);
check("hacer publico a B", (await call(B.token, "PATCH", "/me", { is_public: true })).status === 200);
r = await call(B.token, "GET", `/users/${nameA}`);
check("GET /users publico → 200 con contadores", r.status === 200 && r.body.follower_count === 0 && r.body.is_me === false, r.body);

section("Follow / unfollow");
check("B sigue a A → 204", (await call(B.token, "POST", `/users/${nameA}/follow`)).status === 204);
check("follow duplicado → 204 idempotente", (await call(B.token, "POST", `/users/${nameA}/follow`)).status === 204);
r = await call(B.token, "GET", `/users/${nameA}`);
check("follower_count=1 y following_by_me", r.body.follower_count === 1 && r.body.following_by_me === true, r.body);

section("Publicar workout en el feed");
const exs = (await call(A.token, "GET", "/exercises")).body.items;
const EX = exs[0];
const W_A = workout({ started_at: now - 3600_000, ended_at: now - 3000_000, exercise_id: EX.id });
await sync(A.token, W_A);
const W_B = workout({ started_at: now - 3600_000, ended_at: now - 3000_000, exercise_id: EX.id });
await sync(B.token, W_B);

check("POST /posts → 201 FeedItem", await call(A.token, "POST", "/posts", { workout_id: W_A.id, caption: "Buen lunes" }).then((r) => r.status === 201 && r.body.workout.id === W_A.id && r.body.author.username === nameA));
r = await call(A.token, "POST", "/posts", { workout_id: W_A.id });
check("republicar → 409 legible", r.status === 409 && /publicado/.test(r.body?.message), r.body);
const W_OPEN = workout({ started_at: now - 600_000, exercise_id: EX.id });
await sync(A.token, W_OPEN);
check("sesion sin terminar → 422 legible", await call(A.token, "POST", "/posts", { workout_id: W_OPEN.id }).then((r) => r.status === 422 && /sesión|sesion/.test(r.body?.message)));
// Publisher privado → 422 (C usa su propio workout terminado).
const W_C = workout({ started_at: now - 3600_000, ended_at: now - 3000_000, exercise_id: EX.id });
await sync(C.token, W_C);
check("publisher privado → 422", (await call(C.token, "POST", "/posts", { workout_id: W_C.id })).status === 422);

section("Feed y likes");
r = await call(B.token, "GET", "/feed");
const post = r.body.items.find((i) => i.workout.id === W_A.id);
check("el post de A aparece en el feed de B", Boolean(post), r.body.items?.length);
check("caption + resumen de workout", post?.caption === "Buen lunes" && post?.workout.set_count === 1 && post?.workout.exercise_count === 1, post?.workout);
check("like_count=0 y liked_by_me=false", post?.like_count === 0 && post?.liked_by_me === false);
check("POST like → 204", (await call(B.token, "POST", `/posts/${post.id}/like`)).status === 204);
check("like duplicado → 204 sin duplicar", (await call(B.token, "POST", `/posts/${post.id}/like`)).status === 204);
r = await call(B.token, "GET", "/feed");
const postL = r.body.items.find((i) => i.id === post.id);
check("like_count=1 y liked_by_me tras like", postL?.like_count === 1 && postL?.liked_by_me === true, postL);
check("DELETE like → 204", (await call(B.token, "DELETE", `/posts/${post.id}/like`)).status === 204);
r = await call(B.token, "GET", "/feed");
const postU = r.body.items.find((i) => i.id === post.id);
check("unlike deja count=0", postU?.like_count === 0 && postU?.liked_by_me === false, postU);
check("unlike repetido → 204", (await call(B.token, "DELETE", `/posts/${post.id}/like`)).status === 204);

section("Autor se vuelve privado → desaparece del feed");
await call(A.token, "PATCH", "/me", { is_public: false });
r = await call(B.token, "GET", "/feed");
check("post fuera del feed de B", !r.body.items.some((i) => i.id === post.id), r.body.items?.length);
check("like sobre post invisible → 404", (await call(B.token, "POST", `/posts/${post.id}/like`)).status === 404);
check("perfil de A ya no visible → 404", (await call(B.token, "GET", `/users/${nameA}`)).status === 404);
check("posts del perfil ya no visibles → 404", (await call(B.token, "GET", `/users/${nameA}/posts`)).status === 404);
check("unfollow funciona con perfil privado → 204", (await call(B.token, "DELETE", `/users/${nameA}/follow`)).status === 204);
await call(A.token, "PATCH", "/me", { is_public: true });

section("Borrar post");
check("B no puede borrar el post de A → 404", (await call(B.token, "DELETE", `/posts/${post.id}`)).status === 404);
check("DELETE propio → 204", (await call(A.token, "DELETE", `/posts/${post.id}`)).status === 204);

section("Copiar rutinas");
const routineBody = {
  name: "Rutina publica E2E",
  is_public: true,
  exercises: [{ exercise_id: EX.id, position: 1, sets: [{ position: 1, target_reps: 8, target_weight_kg: 60 }] }],
};
r = await call(A.token, "POST", "/routines", routineBody);
const R_PUB = r.body.id;
check("crear rutina publica → 201", r.status === 201, r);
r = await call(B.token, "POST", `/routines/${R_PUB}/copy`);
check("copiar rutina publica → 201 con copied_from", r.status === 201 && r.body.copied_from === R_PUB && r.body.is_public === false, r.body);
check("la copia trae los ejercicios", r.body.exercises?.length === 1 && r.body.exercises[0].sets.length === 1, r.body.exercises);
const R_PRIV = (await call(A.token, "POST", "/routines", { ...routineBody, name: "Rutina privada", is_public: false })).body.id;
check("copiar rutina privada → 404", (await call(B.token, "POST", `/routines/${R_PRIV}/copy`)).status === 404);
for (let i = 0; i < 4; i++) await call(B.token, "POST", "/routines", { name: `Relleno ${i}`, exercises: routineBody.exercises });
check("copiar sobre limite FREE → 422 sin culpa", await call(B.token, "POST", `/routines/${R_PUB}/copy`).then((r) => r.status === 422 && /pasa a PRO/.test(r.body?.message)));

section("Busqueda de usuarios");
r = await call(A.token, "GET", `/users?q=${nameB.slice(0, 6)}`);
check("prefix encuentra a B, no a mi ni a privados", r.status === 200 && r.body.some((u) => u.username === nameB) && !r.body.some((u) => u.username === nameA) && !r.body.some((u) => u.username === nameC), r.body);
check("q vacia → 400", (await call(A.token, "GET", "/users?q=")).status === 400);
check("q invalida → 400", (await call(A.token, "GET", "/users?q=Mayus")).status === 400);
r = await call(B.token, "GET", `/users?q=${nameA.slice(0, 6)}`);
check("following_by_me en resultados", r.body.find((u) => u.username === nameA)?.following_by_me === false); // ya hizo unfollow

section("RLS directa por PostgREST (red de seguridad)");
// El post se crea con A publico (la API exige perfil publico al publicar);
// despues A se vuelve privado y el post deja de ser legible por REST.
const W_A2 = workout({ started_at: now - 7200_000, ended_at: now - 6600_000, exercise_id: EX.id });
await sync(A.token, W_A2);
const post2 = (await call(A.token, "POST", "/posts", { workout_id: W_A2.id })).body;
check("post creado para la prueba de RLS", Boolean(post2?.id), post2);
await call(A.token, "PATCH", "/me", { is_public: false });
// A sigue privado: B no debe leer el post via REST aunque adivine el id.
r = await rest(B.token, "GET", `posts?id=eq.${post2.id}&select=id`);
check("posts de perfil privado no legibles por REST", r.status === 200 && r.body.length === 0, r.body);
r = await rest(B.token, "POST", "post_likes", { post_id: post2.id, user_id: A.id });
check("insertar post_like con user_id ajeno → rechazado", r.status >= 400, r);
await call(A.token, "PATCH", "/me", { is_public: true });
r = await rest(B.token, "POST", "post_likes", { post_id: post2.id, user_id: A.id });
check("aun con post visible, user_id ajeno → rechazado", r.status >= 400, r);

section("Storage: avatars por carpeta propia");
check("subir a mi carpeta OK", (await storageUpload(B.token, `${B.id}/e2e.webp`)).status === 200);
check("subir a carpeta ajena rechazado", (await storageUpload(B.token, `${A.id}/e2e.webp`)).status >= 400);

section("PATCH /me avatar_path");
check("avatar_path de otro uid → 400", (await call(B.token, "PATCH", "/me", { avatar_path: `${A.id}/foto.webp` })).status === 400);
check("avatar_path propio → 200 y URL publica", await call(B.token, "PATCH", "/me", { avatar_path: `${B.id}/e2e.webp` }).then(async (r) => {
  if (r.status !== 200) return false;
  const me = await call(B.token, "GET", "/me");
  return me.body.profile.avatar_url?.endsWith(`/storage/v1/object/public/avatars/${B.id}/e2e.webp`);
}));
check("avatar_path null → quita la foto", await call(B.token, "PATCH", "/me", { avatar_path: null }).then(async () => (await call(B.token, "GET", "/me")).body.profile.avatar_url === null));
check("avatar_path malformado → 400", (await call(B.token, "PATCH", "/me", { avatar_path: "sin-carpeta.webp" })).status === 400);

/* ============================ Fase 2B ============================ */

section("2B · Posts de texto libre");
// A y B son publicos desde la seccion anterior; C sigue privada.
r = await call(A.token, "POST", "/posts", { caption: "Semana de volumen, vamos bien" });
check("post de texto → 201 con workout null", r.status === 201 && r.body.workout === null && r.body.caption === "Semana de volumen, vamos bien", r.body);
const postTxt = r.body;
check("post vacio → 400", (await call(A.token, "POST", "/posts", {})).status === 400);
check("post solo espacios → 400", (await call(A.token, "POST", "/posts", { caption: "   " })).status === 400);
check("texto libre con perfil privado → 422", (await call(C.token, "POST", "/posts", { caption: "hola" })).status === 422);
r = await call(A.token, "GET", "/feed");
check("post de texto aparece en feed", r.body.items.some((i) => i.id === postTxt.id && i.workout === null));

section("2B · Comentarios");
r = await call(B.token, "POST", `/posts/${postTxt.id}/comments`, { body: "Buena sesión" });
check("comentar → 201", r.status === 201 && r.body.body === "Buena sesión" && r.body.can_delete === true, r.body);
const cB = r.body;
r = await call(A.token, "POST", `/posts/${postTxt.id}/comments`, { body: "Gracias!" });
check("segundo comentario", r.status === 201);
const cA = r.body;
r = await call(B.token, "GET", `/posts/${postTxt.id}/comments`);
check("orden cronologico (mas antiguo primero)", r.status === 200 && r.body.items[0].id === cB.id && r.body.items[1].id === cA.id, r.body.items?.map((i) => i.id));
r = await call(B.token, "GET", `/posts/${postTxt.id}`);
check("detalle trae post + comentarios", r.status === 200 && r.body.post.id === postTxt.id && r.body.comments.items.length === 2);
check("can_delete del dueno del post en comentario ajeno", r.body.comments.items.find((c) => c.id === cA.id)?.can_delete === false && (await call(A.token, "GET", `/posts/${postTxt.id}`)).body.comments.items.find((c) => c.id === cB.id)?.can_delete === true);
check("comentario vacio → 400", (await call(B.token, "POST", `/posts/${postTxt.id}/comments`, { body: "  " })).status === 400);
// El autor se vuelve privado → el post es invisible y no se puede comentar.
await call(A.token, "PATCH", "/me", { is_public: false });
check("comentar post invisible → 404", (await call(C.token, "POST", `/posts/${postTxt.id}/comments`, { body: "no existes" })).status === 404);
check("borrar comentario en post invisible → 404", (await call(C.token, "DELETE", `/comments/${cB.id}`)).status === 404);
await call(A.token, "PATCH", "/me", { is_public: true });
check("extraño no puede borrar comentario → 404", (await call(C.token, "DELETE", `/comments/${cB.id}`)).status === 404);
check("dueno del post borra comentario ajeno → 204", (await call(A.token, "DELETE", `/comments/${cA.id}`)).status === 204);
check("autor borra su comentario → 204", (await call(B.token, "DELETE", `/comments/${cB.id}`)).status === 204);

section("2B · Notificaciones");
// B actua sobre el post de A: like + follow. A revisa su bandeja.
await call(B.token, "POST", `/posts/${postTxt.id}/like`);
await call(B.token, "POST", `/posts/${postTxt.id}/like`); // doble like: no duplica
await call(B.token, "POST", `/users/${nameA}/follow`);   // ya seguia? fue unfollow en 2A → ahora crea notif
r = await call(A.token, "GET", "/notifications");
check("bandeja 200 con unread_count", r.status === 200 && typeof r.body.unread_count === "number", r.body.unread_count);
const tipos = r.body.items.map((n) => n.type);
check("notifica like y follow", tipos.includes("like") && tipos.includes("follow"), tipos);
check("doble like no duplica", r.body.items.filter((n) => n.type === "like").length === 1);
const notifLike = r.body.items.find((n) => n.type === "like");
check("actor correcto en la notificacion", notifLike?.actor.username === nameB, notifLike?.actor);
check("self-like no notifica", !r.body.items.some((n) => n.actor.username === nameA));
check("unlike borra notificacion no leida", await call(B.token, "DELETE", `/posts/${postTxt.id}/like`).then(async () =>
  !(await call(A.token, "GET", "/notifications")).body.items.some((n) => n.type === "like" && n.actor.username === nameB)));
check("unfollow borra notificacion no leida", await call(B.token, "DELETE", `/users/${nameA}/follow`).then(async () =>
  !(await call(A.token, "GET", "/notifications")).body.items.some((n) => n.type === "follow" && n.actor.username === nameB)));

// Comentario genera notificacion al dueno del post.
await call(B.token, "POST", `/posts/${postTxt.id}/comments`, { body: "notif comentario" });
r = await call(A.token, "GET", "/notifications");
check("notificacion de comentario con excerpt", r.body.items.some((n) => n.type === "comment" && n.comment_excerpt === "notif comentario"), r.body.items);

// Prefs desactivadas → no se crea.
await call(A.token, "PATCH", "/me", { notification_prefs: { like: false, comment: true, follow: true } });
await call(B.token, "POST", `/posts/${postTxt.id}/like`);
r = await call(A.token, "GET", "/notifications");
check("prefs.like=false → sin notificacion", !r.body.items.some((n) => n.type === "like" && n.actor.username === nameB));
await call(A.token, "PATCH", "/me", { notification_prefs: { like: true, comment: true, follow: true } });
await call(B.token, "DELETE", `/posts/${postTxt.id}/like`);

check("marcar leidas → unread_count 0", await call(A.token, "POST", "/notifications/read", {}).then(async () =>
  (await call(A.token, "GET", "/notifications/unread-count")).body.unread_count === 0));
r = await call(A.token, "GET", "/notifications");
check("read_at persistido", r.body.items.every((n) => n.read_at !== null));

section("2B · Sugerencias");
// B sigue a A; A sigue a B. D existe? sugerencias de A: B ya seguido, C privado → lista vacia de momento.
r = await call(A.token, "POST", `/users/${nameB}/follow`); // A sigue a B (mutual)
check("A sigue a B → 204", r.status === 204);
const D = await newUser("sod");
const nameD = `e2e_d_${String(now).slice(-8)}`;
await onboard(D, nameD);
await call(D.token, "PATCH", "/me", { is_public: true });
await call(B.token, "POST", `/users/${nameD}/follow`); // B (seguido de A) sigue a D → D es sugerencia con mutual=1
r = await call(A.token, "GET", "/users/suggestions");
check("sugerencias: D aparece con mutual_count>=1", r.body.some((s) => s.username === nameD && s.mutual_count >= 1), r.body);
check("sugerencias excluyen a mi, seguidos y privados", !r.body.some((s) => s.username === nameA) && !r.body.some((s) => s.username === nameB) && !r.body.some((s) => s.username === nameC), r.body.map?.((s) => s.username));
await call(B.token, "DELETE", `/users/${nameD}/follow`);

section("2B · Bio");
check("bio ≤160 → 200", (await call(B.token, "PATCH", "/me", { bio: "Fuerza y calma" })).status === 200);
check("bio >160 → 400", (await call(B.token, "PATCH", "/me", { bio: "x".repeat(161) })).status === 400);
check("bio visible en perfil publico", (await call(A.token, "GET", `/users/${nameB}`)).body.bio === "Fuerza y calma");

section("2B · RLS de notificaciones");
r = await rest(B.token, "GET", `notifications?recipient_id=eq.${A.id}&select=id`);
check("notificaciones ajenas no legibles por REST", r.status === 200 && r.body.length === 0, r.body);

finish();

// E2E de API — cierre de Fase 1. Postgres real (Supabase local) + API compilada + JWT reales de Supabase Auth.
// Requisitos: `supabase start`, API en :3001 (`pnpm --filter @forja/api build && node apps/api/dist/main.js`).
// Uso: pnpm --filter @forja/e2e e2e:api
import { randomUUID } from "node:crypto";
import { call, check, config, finish, near, newUser, onboard, section, signIn } from "./lib.mjs";

const iso = (d) => new Date(d).toISOString();
const now = Date.now();
const H = 3600_000;
let clock = now - 10 * H; // reloj logico del cliente, siempre creciente
const tick = () => iso((clock += 1000));

function set(position, weight_kg, reps, is_completed = true, rpe = null) {
  return { id: randomUUID(), position, weight_kg, reps, rpe, is_completed };
}
function workout({ id = randomUUID(), routine_id = null, started_at, ended_at = null, exercises, title = "E2E" }) {
  return {
    id, routine_id, title, started_at: iso(started_at), ended_at: ended_at ? iso(ended_at) : null,
    client_updated_at: tick(),
    exercises: exercises.map((e, i) => ({ id: e.weId ?? randomUUID(), exercise_id: e.exercise_id, position: i + 1, sets: e.sets })),
  };
}
const upsert = (w) => ({ op: "upsert", workout: w });
/** JSON con las llaves ordenadas: compara documentos sin depender del orden de las columnas. */
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

const MX = "America/Mexico_City"; // zona por defecto del perfil
const DAY = 24 * H;
/** Lunes (`YYYY-MM-DD`) de la semana ISO de `instante` en la zona `tz`: el mismo corte que la API. */
function lunes(instante, tz) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(instante))
      .map((x) => [x.type, x.value]),
  );
  const d = new Date(`${p.year}-${p.month}-${p.day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/* ================================================================== */

const A = await newUser("a");
const B = await newUser("b");

section("Salud y autenticación");
check("GET /health 200", (await call(null, "GET", "/health")).status === 200);
check("sin token → 401", (await call(null, "GET", "/me")).status === 401);
check("token basura → 401", (await call("x.y.z", "GET", "/me")).status === 401);
check("GET /me antes del onboarding → 404 legible", await call(A.token, "GET", "/me").then((r) => r.status === 404 && /onboarding/i.test(r.body?.message)));

section("Onboarding y perfil");
const userA = `e2e_a_${String(now).slice(-8)}`;
let r = await call(A.token, "POST", "/auth/onboarding", { username: userA });
check("onboarding A → 201", r.status === 201, r);
check("onboarding repetido → 409", (await call(A.token, "POST", "/auth/onboarding", { username: userA + "x" })).status === 409);
check("username ocupado → 409 legible", await call(B.token, "POST", "/auth/onboarding", { username: userA }).then((r) => r.status === 409 && /en uso/.test(r.body?.message)));
check("username inválido → 400", (await call(B.token, "POST", "/auth/onboarding", { username: "Con Espacios" })).status === 400);
check("onboarding B → 201", (await call(B.token, "POST", "/auth/onboarding", { username: `e2e_b_${String(now).slice(-8)}` })).status === 201);
// El rol viaja en el JWT (hook custom_access_token): un token emitido ANTES del perfil no lo trae.
A.token = await signIn(A.email, A.password);
B.token = await signIn(B.email, B.password);
const claim = JSON.parse(Buffer.from(A.token.split(".")[1], "base64url").toString());
check("JWT trae claim user_role=FREE (hook)", claim.user_role === "FREE", claim.user_role);
r = await call(A.token, "GET", "/me");
check("GET /me → perfil + stats", r.status === 200 && r.body.profile.username === userA && r.body.stats.weekly_goal === 3, r.body);
check("público por defecto", r.body?.profile?.is_public === true);
check("zona por defecto America/Mexico_City", r.body?.profile?.time_zone === MX, r.body?.profile?.time_zone);
check("PATCH time_zone desconocida → 400", (await call(A.token, "PATCH", "/me", { time_zone: "Marte/Olympus_Mons" })).status === 400);
check("PATCH time_zone=America/Bogota", (await call(A.token, "PATCH", "/me", { time_zone: "America/Bogota" })).status === 200);
check("time_zone persistida", (await call(A.token, "GET", "/me")).body.profile.time_zone === "America/Bogota");
await call(A.token, "PATCH", "/me", { time_zone: MX });
check("PATCH weekly_goal=2", (await call(A.token, "PATCH", "/me", { weekly_goal: 2 })).status === 200);
check("PATCH weekly_goal=8 → 400", (await call(A.token, "PATCH", "/me", { weekly_goal: 8 })).status === 400);
check("weekly_goal persistido", (await call(A.token, "GET", "/me")).body.stats.weekly_goal === 2);

section("Catálogo de ejercicios");
r = await call(A.token, "GET", "/exercises?muscle_group=chest");
check("filtro por grupo: solo pecho", r.status === 200 && r.body.items.length > 0 && r.body.items.every((e) => e.muscle_group === "chest"), r.body);
const all = [];
for (let cur = null; ; ) {
  const page = (await call(A.token, "GET", `/exercises${cur ? `?cursor=${cur}` : ""}`)).body;
  all.push(...page.items);
  if (!page.next_cursor) break;
  cur = page.next_cursor;
}
check("catálogo completo: 876 ejercicios", all.length === 876, all.length);
const byName = (n) => all.find((e) => e.name === n);
const BENCH = byName("Press banca"), SQUAT = byName("Sentadilla trasera"), ROW = byName("Remo con barra");
check("catálogo trae los ejercicios sembrados", BENCH && SQUAT && ROW);
r = await call(A.token, "GET", "/exercises?q=sentadilla");
check("búsqueda por texto", r.status === 200 && r.body.items.some((e) => e.id === SQUAT.id));
// Búsqueda bilingüe e insensible a acentos (name + name_en vía translate()).
r = await call(A.token, "GET", "/exercises?q=bench%20press");
const qEn = r.body.items;
r = await call(A.token, "GET", "/exercises?q=press%20banca");
const qEs = r.body.items;
check('"bench press" y "press banca" hallan el mismo id', qEn[0]?.id === qEs[0]?.id && qEs[0]?.id === BENCH.id, { en: qEn[0]?.id, es: qEs[0]?.id });
r = await call(A.token, "GET", "/exercises?q=extension");
const qSinAccento = r.body.items;
check("búsqueda sin acento halla 'Extensión…'", r.status === 200 && qSinAccento.some((e) => /Extensión/.test(e.name)), qSinAccento[0]?.name);
r = await call(A.token, "GET", "/exercises?q=extensi%C3%B3n");
check("búsqueda CON acento halla lo mismo", r.status === 200 && r.body.items.length === qSinAccento.length && r.body.items.every((e, i) => e.id === qSinAccento[i]?.id), r.body.items?.[0]?.name);
r = await call(A.token, "GET", "/exercises?q=%25");
check("'%' escapado no funciona como comodín", r.status === 200 && r.body.items.length === 0, r.body.items?.length);
r = await call(A.token, "GET", `/exercises/${BENCH.id}`);
check("detalle con secondary_muscles como array", r.status === 200 && Array.isArray(r.body.secondary_muscles), r.body?.secondary_muscles);
check("detalle con instructions y 2 media_paths", Array.isArray(r.body.instructions) && r.body.instructions.length > 0 && r.body.media_paths?.length === 2 && r.body.name_en === "Barbell Bench Press - Medium Grip", { i: r.body.instructions?.length, m: r.body.media_paths });
check("POST /exercises como FREE → 403", (await call(A.token, "POST", "/exercises", { name: "X", muscle_group: "chest", equipment: "barbell" })).status === 403);
check("GET /exercises/:id inexistente → 404", (await call(A.token, "GET", `/exercises/${randomUUID()}`)).status === 404);

section("Rutinas y límite de plan");
const routineBody = {
  name: "E2E Pierna y pecho",
  exercises: [
    { exercise_id: BENCH.id, position: 1, sets: [{ position: 1, target_reps: 8, target_weight_kg: 60 }, { position: 2, target_reps: 8, target_weight_kg: 62.5 }] },
    { exercise_id: SQUAT.id, position: 2, sets: [{ position: 1, target_reps: 5, target_weight_kg: 80 }] },
  ],
};
r = await call(A.token, "POST", "/routines", routineBody);
check("crear rutina → 201", r.status === 201, r);
const ROUTINE = r.body.id;
r = await call(A.token, "GET", `/routines/${ROUTINE}`);
check("detalle anidado (2 ejercicios, 2+1 series)", r.status === 200 && r.body.exercises.length === 2 && r.body.exercises[0].sets.length === 2 && r.body.exercises[1].sets.length === 1, r.body);
r = await call(A.token, "PUT", `/routines/${ROUTINE}`, { ...routineBody, exercises: [{ ...routineBody.exercises[0], sets: [{ position: 1, target_reps: 5, target_weight_kg: 90 }] }, routineBody.exercises[1]] });
check("PUT reemplazo → 200", r.status === 200, r);
r = await call(A.token, "GET", `/routines/${ROUTINE}`);
check("PUT reemplazó las series (1×90 kg)", r.body.exercises[0].sets.length === 1 && r.body.exercises[0].sets[0].target_weight_kg === 90, r.body.exercises?.[0]);
check("exercise_id inexistente → 400 legible", await call(A.token, "POST", "/routines", { name: "Mala", exercises: [{ exercise_id: randomUUID(), position: 1, sets: [{ position: 1 }] }] }).then((r) => r.status === 400 && /catálogo|catalogo/i.test(r.body?.message)));
const extra = [];
for (let i = 0; i < 4; i++) extra.push((await call(A.token, "POST", "/routines", { ...routineBody, name: `Extra ${i}` })).body.id);
check("5 rutinas FREE", (await call(A.token, "GET", "/routines")).body.items.length === 5);
r = await call(A.token, "POST", "/routines", { ...routineBody, name: "Sexta" });
check("6ª rutina FREE → 422 sin culpa", r.status === 422 && /pasa a PRO/.test(r.body?.message), r.body);
check("DELETE rutina → 204", (await call(A.token, "DELETE", `/routines/${extra.pop()}`)).status === 204);
check("recuento tras borrar = 4", (await call(A.token, "GET", "/routines")).body.items.length === 4);
check("B no ve la rutina de A → 404", (await call(B.token, "GET", `/routines/${ROUTINE}`)).status === 404);
check("DELETE de B sobre la rutina de A no borra nada", [204, 404].includes((await call(B.token, "DELETE", `/routines/${ROUTINE}`)).status) && (await call(A.token, "GET", `/routines/${ROUTINE}`)).status === 200);

section("Logger: sesión desde rutina → series → finalizar → sync → recompensas");
const S1 = randomUUID(), WE_B = randomUUID(), WE_S = randomUUID();
const s1Start = now - 2 * H;
const b1 = set(1, 60, 8), b2 = set(2, 62.5, 8), bFail = set(3, 100, 1, false), q1 = set(1, 80, 5);
// Sync tras la 1ª serie (Background Sync dispara tras cada serie)
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(workout({ id: S1, routine_id: ROUTINE, started_at: s1Start, exercises: [{ weId: WE_B, exercise_id: BENCH.id, sets: [b1] }] }))] });
check("sync a mitad de sesión → applied", r.status === 201 || r.status === 200 ? r.body.results[0].status === "applied" : false, r);
check("a mitad de sesión: 0 PRs, 0 medallas", r.body.rewards.new_prs.length === 0 && r.body.rewards.new_achievements.length === 0, r.body.rewards);
r = await call(A.token, "GET", `/workouts/last-set/${BENCH.id}`);
check("autocompletar: last-set = 60×8", r.status === 200 && r.body.weight_kg === 60 && r.body.reps === 8, r.body);
// Más series, incluida una fallida (no completada)
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(workout({ id: S1, routine_id: ROUTINE, started_at: s1Start, exercises: [{ weId: WE_B, exercise_id: BENCH.id, sets: [b1, b2, bFail] }, { weId: WE_S, exercise_id: SQUAT.id, sets: [q1] }] }))] });
check("2º sync en curso → applied, sin PRs", r.body.results[0].status === "applied" && r.body.rewards.new_prs.length === 0, r.body);
check("analytics excluye la sesión en curso", (await call(A.token, "GET", "/analytics/prs")).body.length === 0);
// Finalizar
const s1Final = workout({ id: S1, routine_id: ROUTINE, started_at: s1Start, ended_at: s1Start + 50 * 60_000, exercises: [{ weId: WE_B, exercise_id: BENCH.id, sets: [b1, b2, bFail] }, { weId: WE_S, exercise_id: SQUAT.id, sets: [q1] }] });
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(s1Final)] });
const prs1 = Object.fromEntries(r.body.rewards.new_prs.map((p) => [p.exercise_id, p]));
check("finalizar → applied", r.body.results[0].status === "applied", r.body);
check("PR press banca 62.5×8 (la serie fallida de 100 kg no cuenta)", prs1[BENCH.id]?.weight_kg === 62.5 && prs1[BENCH.id]?.reps === 8, r.body.rewards.new_prs);
check("PR sentadilla 80×5 con nombre", prs1[SQUAT.id]?.weight_kg === 80 && prs1[SQUAT.id]?.exercise_name === "Sentadilla trasera");
check("medallas primera_sesion + primer_pr", ["primera_sesion", "primer_pr"].every((a) => r.body.rewards.new_achievements.includes(a)), r.body.rewards.new_achievements);
check("racha sin cambio (1 de 2 sesiones)", r.body.rewards.streak_delta === 0, r.body.rewards.streak_delta);
// Reenvío idéntico (p. ej. el outbox reintenta tras perder la respuesta)
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(s1Final)] });
check("reenvío idéntico → skipped_stale", r.body.results[0].status === "skipped_stale", r.body);
check("reenvío: cero recompensas duplicadas", r.body.rewards.new_prs.length === 0 && r.body.rewards.new_achievements.length === 0, r.body.rewards);
// Versión vieja llega tarde (LWW)
const stale = { ...s1Final, client_updated_at: iso(now - 20 * H), exercises: [s1Final.exercises[0]] };
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(stale)] });
check("versión más vieja → skipped_stale", r.body.results[0].status === "skipped_stale");
r = await call(A.token, "GET", "/workouts");
const s1Row = r.body.items.find((w) => w.id === S1);
check("LWW: el servidor conserva la versión nueva (3 series, 1380 kg)", s1Row?.sets_completed === 3 && near(s1Row.volume_kg, 1380), s1Row);
check("duración calculada (50 min)", s1Row?.duration_seconds === 3000, s1Row?.duration_seconds);
// Tras un skipped_stale el cliente reemplaza su copia local con GET /workouts/:id
r = await call(A.token, "GET", `/workouts/${S1}`);
check("GET /workouts/:id → documento completo igual al último upsert aplicado", r.status === 200 && canon(r.body) === canon({ ...s1Final, notes: null }), r.body);
check("GET /workouts/:id de otro usuario → 404", (await call(B.token, "GET", `/workouts/${S1}`)).status === 404);
check("GET /workouts/:id inexistente → 404", (await call(A.token, "GET", `/workouts/${randomUUID()}`)).status === 404);
check("GET /workouts/no-uuid → 400", (await call(A.token, "GET", "/workouts/no-uuid")).status === 400);

section("Segunda sesión: desempate por reps, racha y lote con un ítem roto");
const s2Start = now - 1 * H;
const S2 = workout({ started_at: s2Start, ended_at: s2Start + 40 * 60_000, exercises: [{ exercise_id: BENCH.id, sets: [set(1, 62.5, 10)] }, { exercise_id: SQUAT.id, sets: [set(1, 75, 5)] }] });
const broken = workout({ started_at: s2Start, ended_at: s2Start + 1000, exercises: [{ exercise_id: randomUUID(), sets: [set(1, 10, 10)] }] });
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(broken), upsert(S2)] });
check("lote: el ítem roto → error, el válido → applied", r.body.results[0].status === "error" && r.body.results[1].status === "applied", r.body.results);
check("el ítem roto no deja rastro", !(await call(A.token, "GET", "/workouts")).body.items.some((w) => w.id === broken.id));
const prs2 = r.body.rewards.new_prs;
check("PR por desempate: banca 62.5×10", prs2.length === 1 && prs2[0].exercise_id === BENCH.id && prs2[0].reps === 10, prs2);
check("sentadilla 75×5 no es PR", !prs2.some((p) => p.exercise_id === SQUAT.id));
check("racha +1 (objetivo 2 cumplido esta semana)", r.body.rewards.streak_delta === 1, r.body.rewards);
r = await call(A.token, "GET", "/me");
check("stats: 2 sesiones, 2380 kg, racha 1", r.body.stats.total_workouts === 2 && near(r.body.stats.total_volume_kg, 2380) && r.body.stats.current_streak === 1, r.body.stats);

section("Sesión abandonada (sin terminar) y borrado");
const S3 = workout({ started_at: now - 30 * 60_000, exercises: [{ exercise_id: ROW.id, sets: [set(1, 50, 10)] }] });
await call(A.token, "POST", "/sync/workouts", { operations: [upsert(S3)] });
r = await call(A.token, "GET", "/me");
check("stats: la sesión en curso no suma volumen (como analytics)", near(r.body.stats.total_volume_kg, 2380), `total_volume_kg=${r.body.stats.total_volume_kg} (esperado 2380; la sesión en curso añade 500)`);
r = await call(A.token, "POST", "/sync/workouts", { operations: [{ op: "delete", workout_id: S3.id, client_updated_at: tick() }] });
check("borrar → applied", r.body.results[0].status === "applied");
r = await call(A.token, "POST", "/sync/workouts", { operations: [{ op: "delete", workout_id: S3.id, client_updated_at: tick() }] });
check("borrar de nuevo → applied (idempotente)", r.body.results[0].status === "applied");
check("borrada: ya no aparece", !(await call(A.token, "GET", "/workouts")).body.items.some((w) => w.id === S3.id));
// Borrar una sesión que tenía el PR vigente
const S4 = workout({ started_at: now - 20 * 60_000, ended_at: now - 10 * 60_000, exercises: [{ exercise_id: BENCH.id, sets: [set(1, 65, 3)] }] });
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(S4)] });
check("sesión 4: PR banca 65×3", r.body.rewards.new_prs.some((p) => p.exercise_id === BENCH.id && p.weight_kg === 65));
r = await call(A.token, "POST", "/sync/workouts", { operations: [{ op: "delete", workout_id: S4.id, client_updated_at: tick() }] });
check("bajar un PR no se celebra", r.body.rewards.new_prs.length === 0, r.body.rewards);
r = await call(A.token, "GET", "/analytics/prs");
const benchPr = r.body.find((p) => p.exercise_id === BENCH.id);
check("tras borrar la sesión del PR, el PR vuelve a 62.5×10", benchPr?.weight_kg === 62.5 && benchPr?.reps === 10, benchPr);
check("…con la sesión y la fecha de la sesión 2", benchPr?.workout_id === S2.id && new Date(benchPr.achieved_at).getTime() === new Date(S2.ended_at).getTime(), benchPr);

// Corregir un typo en una sesión terminada (500 → 50 kg) baja el PR; quitar el ejercicio lo elimina
const S5 = workout({ started_at: now - 9 * 60_000, ended_at: now - 5 * 60_000, exercises: [{ exercise_id: ROW.id, sets: [set(1, 500, 5)] }] });
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(S5)] });
check("typo 500×5 en remo → PR (aún no se sabe que es typo)", r.body.rewards.new_prs.some((p) => p.exercise_id === ROW.id && p.weight_kg === 500));
const s5Fixed = { ...S5, client_updated_at: tick(), exercises: [{ ...S5.exercises[0], sets: [set(1, 50, 5)] }] };
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert(s5Fixed)] });
check("corregido a 50×5 → applied, sin celebración", r.body.results[0].status === "applied" && r.body.rewards.new_prs.length === 0, r.body);
check("PR de remo corregido a 50×5", (await call(A.token, "GET", "/analytics/prs")).body.find((p) => p.exercise_id === ROW.id)?.weight_kg === 50);
r = await call(A.token, "POST", "/sync/workouts", { operations: [upsert({ ...s5Fixed, client_updated_at: tick(), exercises: [{ exercise_id: BENCH.id, id: randomUUID(), position: 1, sets: [set(1, 20, 5)] }] })] });
check("quitar el remo de la sesión → applied", r.body.results[0].status === "applied");
check("sin series de remo, su PR desaparece", !(await call(A.token, "GET", "/analytics/prs")).body.some((p) => p.exercise_id === ROW.id));
await call(A.token, "POST", "/sync/workouts", { operations: [{ op: "delete", workout_id: S5.id, client_updated_at: tick() }] });
r = await call(A.token, "GET", "/me");
check("stats tras borrar: 2 sesiones, 2380 kg", r.body.stats.total_workouts === 2 && near(r.body.stats.total_volume_kg, 2380), r.body.stats);
check("B no puede borrar sesiones de A", await call(B.token, "POST", "/sync/workouts", { operations: [{ op: "delete", workout_id: S1, client_updated_at: tick() }] }).then(async () => (await call(A.token, "GET", "/workouts")).body.items.some((w) => w.id === S1)));
r = await call(B.token, "POST", "/sync/workouts", { operations: [upsert({ ...s1Final, client_updated_at: tick() })] });
check("B no puede sobrescribir el workout de A → error", r.body.results[0].status === "error", r.body.results);

section("Analytics");
r = await call(A.token, "GET", "/analytics/volume?weeks=4");
const thisWeek = r.body.at(-1);
check("volume: semana actual 2380 kg, 2 sesiones", near(thisWeek?.volume_kg, 2380) && thisWeek?.workouts === 2, r.body);
r = await call(A.token, "GET", "/analytics/distribution?by=muscle_group");
const dist = Object.fromEntries(r.body.map((d) => [d.key, d]));
check("distribution pecho: 3 series, 1605 kg", dist.chest?.sets === 3 && near(dist.chest.volume_kg, 1605), dist.chest);
check(`distribution ${SQUAT.muscle_group}: 2 series, 775 kg`, dist[SQUAT.muscle_group]?.sets === 2 && near(dist[SQUAT.muscle_group].volume_kg, 775), dist[SQUAT.muscle_group]);
r = await call(A.token, "GET", "/analytics/distribution?by=equipment");
check("distribution por equipo: barra 5 series", r.body.find((d) => d.key === "barbell")?.sets === 5, r.body);
check("distribution from > to → 400", (await call(A.token, "GET", `/analytics/distribution?from=${iso(now)}&to=${iso(now - H)}`)).status === 400);
r = await call(A.token, "GET", "/analytics/prs");
check("prs: 2 ejercicios con 1RM Epley", r.body.length === 2 && near(r.body.find((p) => p.exercise_id === SQUAT.id).estimated_1rm_kg, 80 * (1 + 5 / 30), 0.1), r.body);
r = await call(A.token, "GET", `/analytics/exercise/${BENCH.id}/history`);
check("historial banca: 2 puntos ascendentes", r.body.points.length === 2 && r.body.points[0].workout_id === S1 && r.body.points[1].workout_id === S2.id, r.body.points);
check("historial: sesión 1 top 62.5×8, 980 kg, 2 series", r.body.points[0].top_weight_kg === 62.5 && r.body.points[0].top_reps === 8 && near(r.body.points[0].volume_kg, 980) && r.body.points[0].sets === 2, r.body.points[0]);
check("historial de ejercicio inexistente → 404", (await call(A.token, "GET", `/analytics/exercise/${randomUUID()}/history`)).status === 404);
r = await call(A.token, "GET", "/analytics/weekly-summary");
check("weekly-summary por defecto: semana pasada vacía, is_latest, racha 1", r.status === 200 && r.body.sessions === 0 && r.body.is_latest === true && r.body.current_streak === 1, r.body);
check("weekly-summary de la semana en curso → 400", (await call(A.token, "GET", `/analytics/weekly-summary?week=${lunes(now, MX)}`)).status === 400);
check("weekly-summary con un no-lunes → 400", (await call(A.token, "GET", `/analytics/weekly-summary?week=2026-10-07`)).status === 400);

section("Medallas y aislamiento");
r = await call(A.token, "GET", "/me/achievements");
const earned = r.body.filter((a) => a.earned_at).map((a) => a.id).sort();
check("vitrina: primera_sesion y primer_pr ganadas", JSON.stringify(earned) === JSON.stringify(["primer_pr", "primera_sesion"]), earned);
check("vitrina: progreso de sesiones_10 = 2/10", (() => { const s = r.body.find((a) => a.id === "sesiones_10"); return s && s.progress?.current === 2 && s.progress?.target === 10; })(), r.body.find((a) => a.id === "sesiones_10"));
check("B: sin workouts", (await call(B.token, "GET", "/workouts")).body.items.length === 0);
check("B: sin PRs ni volumen", (await call(B.token, "GET", "/analytics/prs")).body.length === 0 && (await call(B.token, "GET", "/analytics/volume?weeks=4")).body.every((w) => w.volume_kg === 0));

section("Recompensas pendientes de celebrar (sobreviven a una respuesta perdida)");
const C = await newUser("c");
await onboard(C, `e2e_c_${String(now).slice(-8)}`);
await call(C.token, "PATCH", "/me", { weekly_goal: 2 });
const pend = async (u = C) => (await call(u.token, "GET", "/me/rewards")).body;
check("usuario nuevo: sin pendientes", (await pend()).length === 0);
const R1 = randomUUID(), R1E = randomUUID(), r1Start = now - 3 * H;
const r1Sets = [set(1, 70, 5)];
await call(C.token, "POST", "/sync/workouts", { operations: [upsert(workout({ id: R1, started_at: r1Start, exercises: [{ weId: R1E, exercise_id: BENCH.id, sets: r1Sets }] }))] });
check("sync a mitad de sesión: no deja pendientes", (await pend()).length === 0);
const r1Final = workout({ id: R1, started_at: r1Start, ended_at: r1Start + 30 * 60_000, exercises: [{ weId: R1E, exercise_id: BENCH.id, sets: r1Sets }] });
// La respuesta de este POST se "pierde": el cliente no la lee
await call(C.token, "POST", "/sync/workouts", { operations: [upsert(r1Final)] });
let p1 = await pend();
check("al terminar: PR + 2 medallas pendientes, en orden", JSON.stringify(p1.map((r) => r.kind)) === JSON.stringify(["pr", "achievement", "achievement"]), p1);
check("payload del PR completo", p1[0]?.payload?.exercise_id === BENCH.id && p1[0].payload.exercise_name === "Press banca" && p1[0].payload.weight_kg === 70 && p1[0].payload.reps === 5, p1[0]);
check("medallas primera_sesion y primer_pr", p1.slice(1).map((r) => r.payload.id).sort().join() === "primer_pr,primera_sesion", p1);
r = await call(C.token, "POST", "/sync/workouts", { operations: [upsert(r1Final)] });
check("reintento tras respuesta perdida: skipped_stale sin recompensas…", r.body.results[0].status === "skipped_stale" && r.body.rewards.new_prs.length === 0);
check("…pero las pendientes siguen ahí (y sin duplicarse)", (await pend()).length === 3);
check("B no ve las pendientes de C", (await pend(B)).length === 0);
check("ack de B sobre ids de C → 204 sin efecto", (await call(B.token, "POST", "/me/rewards/ack", { ids: p1.map((x) => x.id) })).status === 204 && (await pend()).length === 3);
check("ack del PR → 204", (await call(C.token, "POST", "/me/rewards/ack", { ids: [p1[0].id] })).status === 204);
check("quedan solo las medallas", JSON.stringify((await pend()).map((x) => x.id)) === JSON.stringify(p1.slice(1).map((x) => x.id)));
check("ack repetido → 204 (idempotente)", (await call(C.token, "POST", "/me/rewards/ack", { ids: [p1[0].id] })).status === 204);
check("ack con body inválido → 400", (await call(C.token, "POST", "/me/rewards/ack", { ids: ["no-es-uuid"] })).status === 400 && (await call(C.token, "POST", "/me/rewards/ack", { ids: [] })).status === 400);
check("GET /me/rewards sin token → 401", (await call(null, "GET", "/me/rewards")).status === 401);
await call(C.token, "POST", "/me/rewards/ack", { ids: p1.map((x) => x.id) });
const R2 = workout({ started_at: now - 2 * H, ended_at: now - 2 * H + 30 * 60_000, exercises: [{ exercise_id: BENCH.id, sets: [set(1, 72.5, 5)] }] });
await call(C.token, "POST", "/sync/workouts", { operations: [upsert(R2)] });
const p2 = await pend();
check("2ª sesión (objetivo 2 cumplido): PR + racha pendientes", JSON.stringify(p2.map((x) => x.kind)) === JSON.stringify(["pr", "streak"]) && p2[1].payload.delta === 1, p2);
await call(C.token, "POST", "/me/rewards/ack", { ids: p2.map((x) => x.id) });
await call(C.token, "POST", "/sync/workouts", { operations: [{ op: "delete", workout_id: R2.id, client_updated_at: tick() }] });
check("borrar la sesión del PR (baja) no deja pendientes", (await pend()).length === 0);

section("Zona horaria: las semanas se cortan en el lunes 00:00 local del usuario");
const tag = String(now).slice(-8);
const X = await newUser("tzx");
check(
  "onboarding con zona desconocida → 400, sin perfil",
  (await call(X.token, "POST", "/auth/onboarding", { username: `e2e_x_${tag}`, time_zone: "Marte/Olympus_Mons" })).status === 400 &&
    (await call(X.token, "GET", "/me")).status === 404,
);
const MXu = await newUser("mx"), UTCu = await newUser("utc");
await onboard(MXu, `e2e_mx_${tag}`, { time_zone: MX });
await onboard(UTCu, `e2e_utc_${tag}`, { time_zone: "UTC" });
check("onboarding guarda la zona del dispositivo", (await call(UTCu.token, "GET", "/me")).body.profile.time_zone === "UTC");
// profiles también se actualiza directo por RLS: el trigger de la BD rechaza la zona.
r = await fetch(`${config.supabase}/rest/v1/profiles?id=eq.${MXu.id}`, {
  method: "PATCH",
  headers: { apikey: config.anon, Authorization: `Bearer ${MXu.token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ time_zone: "Marte/Olympus_Mons" }),
});
check("PATCH directo por RLS con zona desconocida → rechazado por la BD", r.status === 400 && (await call(MXu.token, "GET", "/me")).body.profile.time_zone === MX, r.status);
// Domingo 23:30 en CDMX = lunes 05:30 UTC (CDMX es UTC-6 todo el año). Dos semanas atrás: semanas ya completas.
const borde = Date.parse(`${lunes(now, "UTC")}T05:30:00Z`) - 14 * DAY;
const semanaMx = lunes(borde, MX), semanaUtc = lunes(borde, "UTC");
check("el borde cae en semanas distintas según la zona", semanaMx !== semanaUtc, { semanaMx, semanaUtc });
const sesionBorde = () => workout({ started_at: borde, ended_at: borde + 45 * 60_000, exercises: [{ exercise_id: BENCH.id, sets: [set(1, 50, 10)] }] });
for (const u of [MXu, UTCu]) await call(u.token, "POST", "/sync/workouts", { operations: [upsert(sesionBorde())] });
const semanaConVolumen = async (u) => (await call(u.token, "GET", "/analytics/volume?weeks=4")).body.find((p) => p.workouts > 0)?.week_start;
check("volume CDMX: el domingo 23:30 queda en su semana local", (await semanaConVolumen(MXu)) === semanaMx, await semanaConVolumen(MXu));
check("volume UTC: la misma sesión cae en la semana del lunes", (await semanaConVolumen(UTCu)) === semanaUtc, await semanaConVolumen(UTCu));
const sesiones = async (u, week) => (await call(u.token, "GET", `/analytics/weekly-summary?week=${week}`)).body.sessions;
check("weekly-summary CDMX: cuenta en su semana local, no en la siguiente", (await sesiones(MXu, semanaMx)) === 1 && (await sesiones(MXu, semanaUtc)) === 0);
check("weekly-summary UTC: al revés", (await sesiones(UTCu, semanaUtc)) === 1 && (await sesiones(UTCu, semanaMx)) === 0);
r = await call(MXu.token, "GET", "/analytics/distribution?by=muscle_group&weeks=4");
check("distribution?weeks=4 incluye la sesión", r.status === 200 && r.body.find((d) => d.key === "chest")?.sets === 1, r.body);
check("distribution con weeks y from → 400", (await call(MXu.token, "GET", `/analytics/distribution?weeks=4&from=${iso(now - DAY)}`)).status === 400);
// Racha (objetivo 1): una sola sesión el domingo 23:30 CDMX justo antes de la semana pasada local.
const MXr = await newUser("mxr"), UTCr = await newUser("utcr");
await onboard(MXr, `e2e_mxr_${tag}`, { time_zone: MX });
await onboard(UTCr, `e2e_utcr_${tag}`, { time_zone: "UTC" });
const finRacha = Date.parse(`${lunes(now, MX)}T06:00:00Z`) - 7 * DAY - 30 * 60_000;
for (const u of [MXr, UTCr]) {
  await call(u.token, "PATCH", "/me", { weekly_goal: 1 });
  await call(u.token, "POST", "/sync/workouts", { operations: [upsert(workout({ started_at: finRacha, ended_at: finRacha + 20 * 60_000, exercises: [{ exercise_id: BENCH.id, sets: [set(1, 40, 10)] }] }))] });
}
// Racha 1 si la sesión cae en la semana actual o en la pasada de SU zona; si no, 0.
const rachaEsperada = (tz) => ([lunes(now, tz), lunes(now - 7 * DAY, tz)].includes(lunes(finRacha, tz)) ? 1 : 0);
const racha = async (u) => (await call(u.token, "GET", "/me")).body.stats.current_streak;
check("racha CDMX: la sesión es de antes de la semana pasada local → 0", rachaEsperada(MX) === 0 && (await racha(MXr)) === 0, await racha(MXr));
check("racha UTC: la misma sesión se cuenta en las semanas UTC", (await racha(UTCr)) === rachaEsperada("UTC"), { racha: await racha(UTCr), esperada: rachaEsperada("UTC") });

section("Log de PRs: resumen semanal con PRs superados y medalla prs_25");
// Miércoles 12:00 CDMX de la semana `k` semanas atrás (0 = la actual).
const miercoles = (k) => Date.parse(`${lunes(now - k * 7 * DAY, MX)}T18:00:00Z`) + 2 * DAY;
const sesionBanca = (k, kg, min = 0) => workout({ started_at: miercoles(k) + min * 60_000, ended_at: miercoles(k) + (min + 30) * 60_000, exercises: [{ exercise_id: BENCH.id, sets: [set(1, kg, 10)] }] });
const P = await newUser("prlog");
await onboard(P, `e2e_prlog_${tag}`);
await call(P.token, "POST", "/sync/workouts", { operations: [upsert(sesionBanca(3, 50)), upsert(sesionBanca(2, 55))] });
const prsDe = async (u, k) => (await call(u.token, "GET", `/analytics/weekly-summary?week=${lunes(miercoles(k), MX)}`)).body.prs;
r = await prsDe(P, 3);
check("weekly-summary conserva el PR de la semana aunque se superó después (banca 50×10)", r.length === 1 && r[0].weight_kg === 50 && r[0].reps === 10, r);
r = await prsDe(P, 2);
check("weekly-summary de la semana siguiente: el PR que lo superó (55×10)", r.length === 1 && r[0].weight_kg === 55, r);
const vitrina = async (u) => Object.fromEntries((await call(u.token, "GET", "/me/achievements")).body.map((a) => [a.id, a]));
check("vitrina: prs_25 ya muestra progreso (2/25)", (await vitrina(P)).prs_25?.progress?.current === 2, (await vitrina(P)).prs_25);
// 22 sesiones más, cada una 1 kg arriba: 24 PRs, aún sin medalla.
const subida = Array.from({ length: 22 }, (_, i) => sesionBanca(1, 56 + i, 40 * i));
r = await call(P.token, "POST", "/sync/workouts", { operations: subida.map(upsert) });
check("24 PRs → sin prs_25", !r.body.rewards.new_achievements.includes("prs_25") && (await vitrina(P)).prs_25.progress.current === 24, r.body.rewards);
// Corregir un peso mal tecleado no deja eventos fantasma: la última baja a 50 y deja de ser PR.
const ultima = subida[subida.length - 1];
await call(P.token, "POST", "/sync/workouts", { operations: [upsert({ ...ultima, client_updated_at: tick(), exercises: [{ ...ultima.exercises[0], sets: [set(1, 50, 10)] }] })] });
check("corrección: el log baja a 23 PRs", (await vitrina(P)).prs_25.progress.current === 23, (await vitrina(P)).prs_25);
r = await call(P.token, "POST", "/sync/workouts", { operations: [90, 95].map((kg, i) => upsert(workout({ started_at: now - (4 - i) * H, ended_at: now - (3.5 - i) * H, exercises: [{ exercise_id: BENCH.id, sets: [set(1, kg, 10)] }] }))) });
check("25 PRs → medalla prs_25", r.body.rewards.new_achievements.includes("prs_25"), r.body.rewards);
r = await call(P.token, "GET", "/analytics/prs");
check("analytics/prs sigue mostrando solo el vigente (95×10)", r.body.filter((p) => p.exercise_id === BENCH.id).length === 1 && r.body.find((p) => p.exercise_id === BENCH.id).weight_kg === 95, r.body);

section("Racha: semanas de gracia (1 cada 4 cumplidas)");
const G = await newUser("gracia"), G2 = await newUser("gracia2");
for (const [u, n] of [[G, "g"], [G2, "g2"]]) {
  await onboard(u, `e2e_${n}_${tag}`);
  await call(u.token, "PATCH", "/me", { weekly_goal: 1 });
}
const statsDe = async (u) => (await call(u.token, "GET", "/me")).body.stats;
await call(G2.token, "POST", "/sync/workouts", { operations: [4, 3, 2, 1].map((k) => upsert(sesionBanca(k, 40))) });
r = await statsDe(G2);
check("4 semanas cumplidas → racha 4 y 1 semana de gracia", r.current_streak === 4 && r.grace_weeks === 1, r);
// G: 4 cumplidas (6..3), la 2 sin cumplir, y la pasada sin cumplir todavía.
await call(G.token, "POST", "/sync/workouts", { operations: [6, 5, 4, 3].map((k) => upsert(sesionBanca(k, 40))) });
r = await statsDe(G);
check("dos semanas fallidas con una sola gracia → racha 0", r.current_streak === 0 && r.grace_weeks === 0, r);
r = await call(G.token, "POST", "/sync/workouts", { operations: [upsert(sesionBanca(1, 40))] });
const sg = await statsDe(G);
check("la gracia puentea la semana fallida: racha 5 (4 + 1), gracia usada", sg.current_streak === 5 && sg.grace_weeks === 0 && r.body.rewards.streak_delta === 5, { stats: sg, rewards: r.body.rewards });
check("medalla racha_4 por la racha más larga", r.body.rewards.new_achievements.includes("racha_4"), r.body.rewards);
const G3 = await newUser("gracia3");
await onboard(G3, `e2e_g3_${tag}`);
await call(G3.token, "PATCH", "/me", { weekly_goal: 1 });
await call(G3.token, "POST", "/sync/workouts", { operations: Array.from({ length: 12 }, (_, i) => upsert(sesionBanca(12 - i, 40))) });
r = await statsDe(G3);
check("12 semanas cumplidas → racha 12 y gracia topada en 2", r.current_streak === 12 && r.grace_weeks === 2, r);

section("Borrado de cuenta (requiere SUPABASE_SERVICE_ROLE_KEY en la API)");
const D = await newUser("d");
await onboard(D, `e2e_d_${String(now).slice(-8)}`);
check("D con perfil antes de borrar", (await call(D.token, "GET", "/me")).status === 200);
check("DELETE /me → 204", (await call(D.token, "DELETE", "/me")).status === 204);
const relogin = await signIn(D.email, D.password).then(() => "entró", (e) => e.message);
check("tras DELETE /me ya no puede iniciar sesión", relogin !== "entró", "sigue en auth.users: ¿la API tiene SUPABASE_SERVICE_ROLE_KEY?");
const adminGet = await fetch(`${config.supabase}/auth/v1/admin/users/${D.id}`, {
  headers: { apikey: config.service, Authorization: `Bearer ${config.service}` },
});
check("auth.users ya no tiene a D", adminGet.status === 404, adminGet.status);
check("token viejo: GET /me → 404 (sin perfil)", (await call(D.token, "GET", "/me")).status === 404);
check("DELETE /me repetido → 204 (idempotente)", (await call(D.token, "DELETE", "/me")).status === 204);

finish();

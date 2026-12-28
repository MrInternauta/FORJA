#!/usr/bin/env node
/**
 * Genera supabase/migrations/00000000000012_catalogo_free_exercise_db.sql a
 * partir del dataset fijado (free-exercise-db.f00c92c.json) y la traduccion
 * es-MX versionada (free-exercise-db.es.json).
 *
 * Validaciones (cualquier fallo aborta con lista clara, exit 1):
 *  - traduccion para los 876 ids, sin ids extra
 *  - mismo numero de lineas de instrucciones que la fuente, sin cadenas vacias
 *  - nombres traducidos unicos en todo el catalogo
 *
 * Los 14 ejercicios sembrados en 0002 se ENLAZAN (update por nombre, conservan
 * nombre/descripcion en espanol y su uuid); el resto entra como insert con
 * `on conflict (source_id) do nothing`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapMusculos, mapEquipo, mapCategoria, mapNivel, mediaPath } from "./mapeo.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
const DATASET = JSON.parse(readFileSync(join(DIR, "free-exercise-db.f00c92c.json"), "utf8"));
const ES = JSON.parse(readFileSync(join(DIR, "free-exercise-db.es.json"), "utf8"));
const OUT = join(DIR, "../migrations/00000000000012_catalogo_free_exercise_db.sql");

/** Enlace de los 14 seeds de 0002 (nombre seed -> id del dataset). */
const SEED_MAP = {
  "Press banca": "Barbell_Bench_Press_-_Medium_Grip",
  "Press inclinado c/manc.": "Incline_Dumbbell_Press",
  "Sentadilla trasera": "Barbell_Squat",
  "Peso muerto": "Barbell_Deadlift",
  "Peso muerto rumano": "Romanian_Deadlift",
  Dominadas: "Pullups",
  "Remo con barra": "Bent_Over_Barbell_Row",
  "Press militar": "Standing_Military_Press",
  "Curl con barra": "Barbell_Curl",
  "Extension de triceps en polea": "Triceps_Pushdown",
  "Prensa de piernas": "Leg_Press",
  "Elevacion de talones": "Standing_Calf_Raises",
  Plancha: "Plank",
  "Hip thrust": "Barbell_Hip_Thrust",
};

/* ---------------- validacion de la traduccion ---------------- */
const errores = [];
const idsDataset = new Set(DATASET.map((e) => e.id));
const vistos = new Set();
for (const e of DATASET) {
  const t = ES[e.id];
  if (!t) {
    errores.push(`${e.id}: falta traduccion`);
    continue;
  }
  vistos.add(e.id);
  if (typeof t.name !== "string" || t.name.trim() === "")
    errores.push(`${e.id}: name vacio`);
  if (!Array.isArray(t.instructions) || t.instructions.length !== e.instructions.length)
    errores.push(
      `${e.id}: instructions ${t.instructions?.length ?? "?"} lineas, la fuente tiene ${e.instructions.length}`,
    );
  else
    t.instructions.forEach((l, i) => {
      if (typeof l !== "string" || l.trim() === "") errores.push(`${e.id}: instruccion ${i} vacia`);
    });
}
for (const id of Object.keys(ES)) {
  if (!idsDataset.has(id)) errores.push(`${id}: id que no existe en el dataset`);
}
const nombres = new Map();
for (const e of DATASET) {
  const n = ES[e.id]?.name;
  if (!n) continue;
  if (nombres.has(n)) errores.push(`nombre traducido duplicado "${n}": ${nombres.get(n)} y ${e.id}`);
  else nombres.set(n, e.id);
}
for (const [seed, id] of Object.entries(SEED_MAP)) {
  if (!idsDataset.has(id)) errores.push(`SEED_MAP: "${seed}" apunta a id inexistente ${id}`);
}
if (errores.length) {
  console.error(`Traduccion invalida (${errores.length} problemas):`);
  errores.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}

/* ---------------- helpers SQL ---------------- */
const lit = (s) => `'${s.replaceAll("'", "''")}'`;
const arr = (xs) =>
  `'{${xs.map((x) => `"${x.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("'", "''")}"`).join(",")}}'`;

const seedIds = new Set(Object.values(SEED_MAP));
const _seedByDatasetId = Object.fromEntries(Object.entries(SEED_MAP).map(([s, id]) => [id, s]));

/* ---------------- emision ---------------- */
const L = [];
L.push(`-- ============================================================`);
L.push(`-- FORJA - Fase 2C: catalogo free-exercise-db (876 ejercicios)`);
L.push(`-- GENERADA por supabase/catalogo/generar.mjs - no editar a mano.`);
L.push(`-- Fuente: yuhonas/free-exercise-db @ f00c92c (Unlicense);`);
L.push(`-- traduccion es-MX versionada en catalogo/free-exercise-db.es.json.`);
L.push(`-- ADITIVA: columnas nuevas con default, enums nuevos, bucket`);
L.push(`-- publico exercise-media. Los 14 seeds de 0002 se enlazan por`);
L.push(`-- source_id (conservan uuid, nombre y descripcion); el resto`);
L.push(`-- entra con on conflict (source_id) do nothing.`);
L.push(`-- ============================================================`);
L.push(``);
L.push(`create type public.exercise_level as enum ('beginner', 'intermediate', 'expert');`);
L.push(
  `create type public.exercise_category as enum ('strength', 'stretching', 'plyometrics', 'powerlifting', 'olympic_weightlifting', 'strongman', 'cardio');`,
);
L.push(``);
L.push(`alter table public.exercises`);
L.push(`  add column source_id text unique,`);
L.push(`  add column name_en text,`);
L.push(`  add column instructions text[] not null default '{}',`);
L.push(`  add column level exercise_level,`);
L.push(`  add column category exercise_category,`);
L.push(`  add column media_paths text[] not null default '{}';`);
L.push(``);
L.push(`-- Bucket publico para la media del catalogo (misma guarda que 0009:`);
L.push(`-- en modo B, sin esquema storage, se omite). Lectura publica via URL;`);
L.push(`-- escritura SOLO con service role (sin politicas para usuarios).`);
L.push(`do $$`);
L.push(`begin`);
L.push(`  if exists (select 1 from pg_namespace where nspname = 'storage') then`);
L.push(`    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)`);
L.push(`    values ('exercise-media', 'exercise-media', true, 2097152,`);
L.push(`            array['image/jpeg', 'image/png', 'image/webp'])`);
L.push(`    on conflict (id) do nothing;`);
L.push(`  end if;`);
L.push(`end $$;`);
L.push(``);
L.push(`-- ===== Los 14 seeds se enlazan a su equivalente del dataset =====`);
for (const [seed, id] of Object.entries(SEED_MAP)) {
  const e = DATASET.find((x) => x.id === id);
  const { primario: _primario, secundarios: _secundarios } = mapMusculos(e);
  const t = ES[id];
  L.push(`update public.exercises set`);
  L.push(`  source_id    = ${lit(id)},`);
  L.push(`  name_en      = ${lit(e.name)},`);
  L.push(`  instructions = ${arr(t.instructions)}::text[],`);
  L.push(`  level        = ${lit(mapNivel(e.level))},`);
  L.push(`  category     = ${lit(mapCategoria(e.category))},`);
  L.push(`  media_paths  = ${arr(e.images.map(mediaPath))}::text[]`);
  L.push(`  where name = ${lit(seed)} and source_id is null;`);
}
L.push(``);
L.push(`-- ===== 862 ejercicios nuevos =====`);
L.push(
  `insert into public.exercises (name, description, muscle_group, secondary_muscles, equipment, source_id, name_en, instructions, level, category, media_paths) values`,
);
const rows = [];
for (const e of DATASET) {
  if (seedIds.has(e.id)) continue;
  const { primario, secundarios } = mapMusculos(e);
  const t = ES[e.id];
  rows.push(
    `  (${lit(t.name)}, null, ${lit(primario)}, ${arr(secundarios)}::muscle_group[], ${lit(
      mapEquipo(e.equipment, e.category),
    )}, ${lit(e.id)}, ${lit(e.name)}, ${arr(t.instructions)}::text[], ${lit(mapNivel(e.level))}, ${lit(
      mapCategoria(e.category),
    )}, ${arr(e.images.map(mediaPath))}::text[])`,
  );
}
L.push(rows.join(",\n"));
L.push(`on conflict (source_id) do nothing;`);
L.push(``);

writeFileSync(OUT, L.join("\n"));
console.log(`OK -> ${OUT}`);
console.log(`  ${DATASET.length - seedIds.size} inserts + ${seedIds.size} updates de seeds`);
console.log(`  ${DATASET.reduce((a, e) => a + e.images.length, 0)} rutas de imagen`);

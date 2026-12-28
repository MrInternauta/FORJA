import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mapMusculo,
  mapEquipo,
  mapCategoria,
  mapNivel,
  mapMusculos,
  mediaPath,
} from "./mapeo.mjs";

const ej = (over = {}) => ({
  primaryMuscles: ["chest"],
  secondaryMuscles: [],
  equipment: "barbell",
  category: "strength",
  level: "beginner",
  ...over,
});

test("musculos: equivalencias clave", () => {
  assert.equal(mapMusculo("abdominals"), "core");
  assert.equal(mapMusculo("abductors"), "glutes");
  assert.equal(mapMusculo("adductors"), "quads");
  assert.equal(mapMusculo("lats"), "back");
  assert.equal(mapMusculo("lower back"), "back");
  assert.equal(mapMusculo("traps"), "back");
  assert.equal(mapMusculo("quadriceps"), "quads");
});

test("musculo desconocido lanza", () => {
  assert.throws(() => mapMusculo("soul"), /desconocido/);
});

test("equipo: equivalencias y casos especiales", () => {
  assert.equal(mapEquipo("barbell", "strength"), "barbell");
  assert.equal(mapEquipo("e-z curl bar", "strength"), "barbell");
  assert.equal(mapEquipo("machine", "strength"), "machine");
  assert.equal(mapEquipo("machine", "cardio"), "cardio_machine");
  assert.equal(mapEquipo("body only", "strength"), "bodyweight");
  assert.equal(mapEquipo(null, "strength"), "bodyweight");
  assert.equal(mapEquipo("kettlebells", "strength"), "kettlebell");
  assert.equal(mapEquipo("bands", "strength"), "band");
  assert.equal(mapEquipo("medicine ball", "strength"), "other");
  assert.equal(mapEquipo("exercise ball", "strength"), "other");
  assert.equal(mapEquipo("foam roll", "strength"), "other");
  assert.equal(mapEquipo("other", "strength"), "other");
});

test("categoria: olympic weightlifting a snake_case, el resto igual", () => {
  assert.equal(mapCategoria("olympic weightlifting"), "olympic_weightlifting");
  assert.equal(mapCategoria("strength"), "strength");
  assert.equal(mapCategoria("stretching"), "stretching");
  assert.equal(mapCategoria("cardio"), "cardio");
  assert.throws(() => mapCategoria("yoga"), /desconocida/);
});

test("nivel desconocido lanza", () => {
  assert.equal(mapNivel("expert"), "expert");
  assert.throws(() => mapNivel("master"), /desconocido/);
});

test("primarios extra van a secundarios, dedup y orden, sin el primario", () => {
  const r = mapMusculos(
    ej({
      primaryMuscles: ["lats", "middle back"],
      secondaryMuscles: ["biceps", "middle back", "lats"],
    }),
  );
  assert.equal(r.primario, "back");
  assert.deepEqual(r.secundarios, ["biceps"]);
});

test("cardio pisa el primario", () => {
  const r = mapMusculos(ej({ category: "cardio", primaryMuscles: ["quadriceps"] }));
  assert.equal(r.primario, "cardio");
  assert.deepEqual(r.secundarios, []);
});

test("mediaPath antepone el prefijo de la fuente", () => {
  assert.equal(mediaPath("3_4_Sit-Up/0.jpg"), "free-exercise-db/3_4_Sit-Up/0.jpg");
});

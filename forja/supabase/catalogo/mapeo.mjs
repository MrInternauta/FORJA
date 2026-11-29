/**
 * Mapeo puro free-exercise-db → columnas de public.exercises (Fase 2C).
 * Valor desconocido ⇒ throw: preferimos fallar ruidoso a importar mal.
 */

const MUSCULOS = {
  abdominals: "core",
  abductors: "glutes",
  adductors: "quads",
  biceps: "biceps",
  calves: "calves",
  chest: "chest",
  forearms: "forearms",
  glutes: "glutes",
  hamstrings: "hamstrings",
  lats: "back",
  "lower back": "back",
  "middle back": "back",
  neck: "back",
  quadriceps: "quads",
  shoulders: "shoulders",
  traps: "back",
  triceps: "triceps",
};

const EQUIPO = {
  barbell: "barbell",
  "e-z curl bar": "barbell",
  dumbbell: "dumbbell",
  machine: "machine",
  cable: "cable",
  "body only": "bodyweight",
  kettlebells: "kettlebell",
  bands: "band",
};

const CATEGORIAS = new Set([
  "strength",
  "stretching",
  "plyometrics",
  "powerlifting",
  "olympic_weightlifting",
  "strongman",
  "cardio",
]);

const NIVELES = new Set(["beginner", "intermediate", "expert"]);

export function mapMusculo(m) {
  const g = MUSCULOS[m];
  if (!g) throw new Error(`musculo desconocido: ${m}`);
  return g;
}

export function mapEquipo(equipment, category) {
  if (equipment === null || equipment === undefined) return "bodyweight";
  if (equipment === "machine" && category === "cardio") return "cardio_machine";
  const e = EQUIPO[equipment];
  if (!e) return "other"; // exercise ball, medicine ball, foam roll, other…
  return e;
}

export function mapCategoria(category) {
  const c = category === "olympic weightlifting" ? "olympic_weightlifting" : category;
  if (!CATEGORIAS.has(c)) throw new Error(`categoria desconocida: ${category}`);
  return c;
}

export function mapNivel(level) {
  if (!NIVELES.has(level)) throw new Error(`nivel desconocido: ${level}`);
  return level;
}

/** Primario = primer musculo mapeado ('cardio' si la categoria lo es);
 *  los primarios extra pasan a secundarios. Secundarios: mapeados, sin
 *  duplicados, orden conservado, sin el primario. */
export function mapMusculos(ej) {
  const primario =
    mapCategoria(ej.category) === "cardio" ? "cardio" : mapMusculo(ej.primaryMuscles[0]);
  const secundarios = [];
  for (const m of [...ej.primaryMuscles.slice(1), ...ej.secondaryMuscles]) {
    const g = mapMusculo(m);
    if (g !== primario && !secundarios.includes(g)) secundarios.push(g);
  }
  return { primario, secundarios };
}

/** Ruta dentro del bucket exercise-media. */
export function mediaPath(image) {
  return `free-exercise-db/${image}`;
}

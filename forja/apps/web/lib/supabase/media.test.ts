import { describe, expect, it } from "vitest";
import { exerciseMediaUrl } from "./media";
import { CATEGORY_LABELS, LEVEL_LABELS } from "../labels";
import { EXERCISE_CATEGORIES, EXERCISE_LEVELS } from "@forja/shared";

describe("exerciseMediaUrl", () => {
  it("arma la URL publica del bucket exercise-media", () => {
    expect(exerciseMediaUrl("free-exercise-db/3_4_Sit-Up/0.jpg")).toBe(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/exercise-media/free-exercise-db/3_4_Sit-Up/0.jpg`,
    );
  });
});

describe("labels del catalogo", () => {
  it("cubre todos los niveles y categorias del enum", () => {
    for (const l of EXERCISE_LEVELS) expect(LEVEL_LABELS[l]).toBeTruthy();
    for (const c of EXERCISE_CATEGORIES) expect(CATEGORY_LABELS[c]).toBeTruthy();
  });
});

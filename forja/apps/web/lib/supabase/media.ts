/**
 * URL publica de un objeto del bucket exercise-media (imagenes del catalogo
 * free-exercise-db). El bucket es publico: basta la URL, sin firma.
 */
export function exerciseMediaUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/exercise-media/${path}`;
}

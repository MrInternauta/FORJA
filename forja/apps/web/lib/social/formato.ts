/** Formatos de display del feed social (es-MX, puros y testeables). */

/** "hace 5 min" / "hace 3 h" / "hace 2 d" / fecha corta pasada la semana. */
export function tiempoRelativo(iso: string, ahora: Date = new Date()): string {
  const ms = ahora.getTime() - new Date(iso).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `hace ${d} d`;
  const fecha = new Date(iso);
  return fecha.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    ...(fecha.getFullYear() !== ahora.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** "1 h 5 min" | "45 min" | "—" si la sesion no termino. */
export function formatoDuracion(segundos: number | null): string {
  if (segundos === null) return "—";
  const min = Math.round(segundos / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}

/** "12.450 kg" con separador de miles es-MX. */
export function formatoVolumen(kg: number): string {
  return `${Math.round(kg).toLocaleString("es-MX")} kg`;
}

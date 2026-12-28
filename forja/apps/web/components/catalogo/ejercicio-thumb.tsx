import { Dumbbell } from "lucide-react";
import { exerciseMediaUrl } from "@/lib/supabase/media";

/**
 * Miniatura del catalogo (primera imagen de media_paths). Cuando no hay
 * media, placeholder neutro con icono (tokens --bg/--fg-muted). alt="":
 * el nombre del ejercicio siempre va junto a la miniatura.
 */
export function EjercicioThumb({ mediaPaths, size = 44 }: { mediaPaths: string[]; size?: number }) {
  const cls =
    "shrink-0 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg)]";
  const style = { width: size, height: size };
  const first = mediaPaths[0];
  if (!first) {
    return (
      <div aria-hidden className={`${cls} flex items-center justify-center`} style={style}>
        <Dumbbell size={size * 0.5} strokeWidth={1.5} className="text-[var(--fg-muted)]" />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={exerciseMediaUrl(first)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={`${cls} object-cover`}
      style={style}
    />
  );
}

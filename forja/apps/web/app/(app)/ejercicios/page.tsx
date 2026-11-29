"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Plus, Search, X } from "lucide-react";
import type { Exercise, MuscleGroup } from "@forja/shared";
import { MUSCLE_GROUPS } from "@forja/shared";
import { api } from "@/lib/api";
import { CATEGORY_LABELS, EQUIPMENT_LABELS, LEVEL_LABELS, MUSCLE_LABELS } from "@/lib/labels";
import { exerciseMediaUrl } from "@/lib/supabase/media";
import { EjercicioThumb } from "@/components/catalogo/ejercicio-thumb";
import { useMe } from "@/components/auth/auth-gate";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";

// Solo ADMIN lo abre: carga diferida para no bajar zod (su validación) en el catálogo de todos.
const NuevoEjercicioForm = dynamic(() =>
  import("@/components/catalogo/nuevo-ejercicio-form").then((m) => m.NuevoEjercicioForm),
);

interface ListResponse {
  items: Exercise[];
  next_cursor: string | null;
}

/**
 * Catalogo / selector de ejercicio (plan §6.2): buscador, chips por grupo
 * muscular, lista y detalle en sheet. El SW lo cachea SWR => lectura offline.
 */
export default function EjerciciosPage() {
  const { profile } = useMe();
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [items, setItems] = useState<Exercise[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState<Exercise | null>(null);
  const [showForm, setShowForm] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);

  const buildQuery = useCallback(
    (cursorArg?: string) => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (muscle) params.set("muscle_group", muscle);
      if (cursorArg) params.set("cursor", cursorArg);
      const s = params.toString();
      return `/exercises${s ? `?${s}` : ""}`;
    },
    [q, muscle],
  );

  const load = useCallback(() => {
    setItems(null);
    api<ListResponse>(buildQuery())
      .then((res) => {
        setItems(res.items);
        setCursor(res.next_cursor);
      })
      .catch(() => {
        setItems([]);
        setCursor(null);
      });
  }, [buildQuery]);

  // Busqueda con debounce de 300ms; filtros aplican al instante.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(load, q ? 300 : 0);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [load, q]);

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const res = await api<ListResponse>(buildQuery(cursor));
      setItems((prev) => [...(prev ?? []), ...res.items]);
      setCursor(res.next_cursor);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="texto-display text-xl text-[var(--fg)]">Ejercicios</h1>
        {profile.role === "ADMIN" && (
          <Button variant="ghost" onClick={() => setShowForm(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            Nuevo ejercicio
          </Button>
        )}
      </header>

      {/* Buscador */}
      <label className="superficie flex min-h-11 items-center gap-2 px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent)]">
        <Search size={16} strokeWidth={1.75} className="text-[var(--fg-muted)]" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar ejercicio"
          aria-label="Buscar ejercicio"
          className="min-h-11 w-full bg-transparent text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Limpiar búsqueda">
            <X size={16} strokeWidth={1.75} className="text-[var(--fg-muted)]" />
          </button>
        )}
      </label>

      {/* Chips por grupo muscular (scroll horizontal en movil) */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filtrar por grupo muscular">
        {MUSCLE_GROUPS.map((m) => {
          const active = muscle === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={active}
              onClick={() => setMuscle(active ? null : m)}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm transition-colors duration-[var(--duration-fast)] ${
                active
                  ? // Texto en --fg: el oro sobre su tinte da 4.2:1 en claro; el borde oro marca la seleccion
                    "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] font-semibold text-[var(--fg)]"
                  : "border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {MUSCLE_LABELS[m]}
            </button>
          );
        })}
      </div>

      {/* Lista */}
      {items === null ? (
        <div className="flex flex-col gap-2" aria-hidden>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="superficie h-16 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="text-sm text-[var(--fg-muted)]">
          Sin resultados con estos filtros. Prueba con otro término o quita el filtro.
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => setDetail(ex)}
                className="superficie flex w-full items-center gap-3 p-3 text-left transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)]"
              >
                <EjercicioThumb mediaPaths={ex.media_paths} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--fg)]">{ex.name}</p>
                  <p className="text-sm text-[var(--fg-muted)]">
                    {MUSCLE_LABELS[ex.muscle_group]} · {EQUIPMENT_LABELS[ex.equipment]}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {cursor && (
        <Button variant="ghost" onClick={loadMore} disabled={loadingMore} className="self-center">
          {loadingMore ? "Cargando…" : "Cargar más"}
        </Button>
      )}

      {/* Detalle en sheet */}
      {detail && (
        <Dialogo
          label={detail.name}
          onClose={() => setDetail(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 lg:items-center"
        >
          <div
            className="vidrio w-full max-w-lg rounded-t-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6 lg:rounded-[var(--radius-card)]"
            style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="texto-display text-lg text-[var(--fg)]">{detail.name}</h2>
                <p className="mt-1 text-sm text-[var(--fg)]">
                  {MUSCLE_LABELS[detail.muscle_group]} · {EQUIPMENT_LABELS[detail.equipment]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                aria-label="Cerrar"
                className="superficie flex h-11 w-11 shrink-0 items-center justify-center"
              >
                <X size={16} strokeWidth={1.75} className="text-[var(--fg-muted)]" />
              </button>
            </div>

            {detail.media_paths.length > 0 ? (
              <div className="mb-4 grid grid-cols-2 gap-3">
                {detail.media_paths.slice(0, 2).map((path, i) => (
                  <figure key={path}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={exerciseMediaUrl(path)}
                      alt={`${detail.name}: posición ${i === 0 ? "inicial" : "final"}`}
                      width={600}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="aspect-square w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg)] object-cover"
                    />
                    <figcaption className="mt-1 text-center text-xs text-[var(--fg)]">
                      {i === 0 ? "Inicio" : "Final"}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : null}

            {(detail.level ?? detail.category) && (
              <p className="mb-3 text-xs text-[var(--fg)]">
                {[
                  detail.level ? LEVEL_LABELS[detail.level] : null,
                  detail.category ? CATEGORY_LABELS[detail.category] : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {detail.name_en && (
              <p className="mb-3 text-xs text-[var(--fg)]">En inglés: {detail.name_en}</p>
            )}

            {detail.instructions.length > 0 && (
              <ol className="mb-4 flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-[var(--fg)]">
                {detail.instructions.map((paso, i) => (
                  <li key={i}>{paso}</li>
                ))}
              </ol>
            )}

            {detail.description && (
              <p className="text-sm leading-relaxed text-[var(--fg-muted)]">{detail.description}</p>
            )}
            {detail.secondary_muscles.length > 0 && (
              <p className="mt-3 text-xs text-[var(--fg-muted)]">
                También trabaja: {detail.secondary_muscles.map((m) => MUSCLE_LABELS[m]).join(", ")}
              </p>
            )}
          </div>
        </Dialogo>
      )}

      {showForm && (
        <NuevoEjercicioForm
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false);
            load();
          }}
        />
      )}
    </div>
  );
}

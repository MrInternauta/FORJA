"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BookOpen, UserX } from "lucide-react";
import type { FeedPage, PublicProfile, RoutineDetail } from "@forja/shared";
import { api, ApiError } from "@/lib/api";
import { TarjetaPost } from "@/components/social/tarjeta-post";
import { Avatar } from "@/components/social/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/** Perfil publico (plan fase 2 §5). Perfil privado o inexistente = 404. */
export default function PerfilPublicoPage() {
  const { username } = useParams<{ username: string }>();
  const [perfil, setPerfil] = useState<PublicProfile | null>(null);
  const [noExiste, setNoExiste] = useState(false);
  const [sinConexion, setSinConexion] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);

  useEffect(() => {
    api<PublicProfile>(`/users/${encodeURIComponent(username)}`)
      .then(setPerfil)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404) setNoExiste(true);
        else setSinConexion(true);
      });
  }, [username]);

  async function toggleFollow() {
    if (!perfil) return;
    const next = !perfil.following_by_me;
    setPerfil({
      ...perfil,
      following_by_me: next,
      follower_count: perfil.follower_count + (next ? 1 : -1),
    }); // optimista
    try {
      await api(`/users/${perfil.username}/follow`, { method: next ? "POST" : "DELETE" });
    } catch {
      setPerfil({
        ...perfil,
        following_by_me: !next,
        follower_count: perfil.follower_count,
      });
    }
  }

  async function cargarMas() {
    if (!perfil?.posts.next_cursor) return;
    setCargandoMas(true);
    try {
      const next = await api<FeedPage>(
        `/users/${perfil.username}/posts?cursor=${perfil.posts.next_cursor}`,
      );
      setPerfil({
        ...perfil,
        posts: {
          items: [...perfil.posts.items, ...next.items],
          next_cursor: next.next_cursor,
        },
      });
    } catch {
      /* se reintenta con el mismo boton */
    } finally {
      setCargandoMas(false);
    }
  }

  const quitarPost = useCallback(
    (postId: string) =>
      setPerfil((p) =>
        p
          ? {
              ...p,
              posts: {
                ...p.posts,
                items: p.posts.items.filter((i) => i.id !== postId),
              },
            }
          : p,
      ),
    [],
  );

  if (noExiste) {
    return (
      <Card className="flex flex-col items-center gap-3 py-12 text-center">
        <UserX size={32} strokeWidth={1.5} className="text-[var(--fg-muted)]" aria-hidden />
        <p className="font-semibold text-[var(--fg)]">Este perfil no existe o es privado</p>
      </Card>
    );
  }
  if (sinConexion) {
    return (
      <Card className="py-10 text-center">
        <p className="font-semibold text-[var(--fg)]">Este perfil necesita conexión</p>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Tus entrenamientos se siguen guardando.
        </p>
      </Card>
    );
  }
  if (!perfil) {
    return <div className="superficie h-64 animate-pulse" aria-hidden />;
  }

  const nombre = perfil.display_name ?? perfil.username;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-start gap-4">
        <Avatar url={perfil.avatar_url} name={nombre} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="texto-display truncate text-xl text-[var(--fg)]">{nombre}</h1>
          <p className="texto-dato truncate text-sm text-[var(--fg-muted)]">@{perfil.username}</p>
          <p className="texto-dato mt-2 text-sm text-[var(--fg-muted)]">
            {perfil.follower_count} seguidores · {perfil.following_count} siguiendo ·{" "}
            {perfil.post_count} {perfil.post_count === 1 ? "post" : "posts"}
          </p>
          {perfil.bio && <p className="mt-2 text-sm text-[var(--fg)]">{perfil.bio}</p>}
        </div>
        {perfil.is_me ? (
          <Link
            href="/perfil"
            className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-sm text-[var(--fg)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Editar perfil
          </Link>
        ) : (
          <Button
            variant={perfil.following_by_me ? "ghost" : "primary"}
            className="min-h-11 px-4"
            onClick={toggleFollow}
          >
            {perfil.following_by_me ? "Siguiendo" : "Seguir"}
          </Button>
        )}
      </header>

      {perfil.routines.length > 0 && (
        <section aria-labelledby="rutinas-publicas">
          <h2
            id="rutinas-publicas"
            className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
          >
            Rutinas públicas
          </h2>
          <ul className="flex flex-col gap-2">
            {perfil.routines.map((r) => (
              <RutinaPublica key={r.id} routine={r} />
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="posts">
        <h2
          id="posts"
          className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
        >
          Entrenamientos
        </h2>
        {perfil.posts.items.length === 0 ? (
          <Card className="py-8 text-center">
            <p className="text-sm text-[var(--fg-muted)]">Aún no ha publicado entrenamientos.</p>
          </Card>
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {perfil.posts.items.map((item) => (
                <li key={item.id}>
                  <TarjetaPost item={item} onDelete={quitarPost} />
                </li>
              ))}
            </ul>
            {perfil.posts.next_cursor && (
              <Button
                variant="ghost"
                className="mt-3"
                onClick={cargarMas}
                disabled={cargandoMas}
              >
                {cargandoMas ? "Cargando…" : "Cargar más"}
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function RutinaPublica({ routine }: { routine: PublicProfile["routines"][number] }) {
  const [estado, setEstado] = useState<
    | { kind: "idle" }
    | { kind: "copiada"; id: string }
    | { kind: "error"; mensaje: string }
  >({ kind: "idle" });
  const [copiando, setCopiando] = useState(false);

  async function copiar() {
    setCopiando(true);
    try {
      const detalle = await api<RoutineDetail>(`/routines/${routine.id}/copy`, { method: "POST" });
      setEstado({ kind: "copiada", id: detalle.id });
    } catch (err) {
      setEstado({
        kind: "error",
        mensaje:
          err instanceof ApiError && err.status === 422
            ? "Tu plan permite hasta 5 rutinas. Elimina una o pasa a PRO para crear más."
            : "No se pudo copiar. Inténtalo de nuevo.",
      });
    } finally {
      setCopiando(false);
    }
  }

  return (
    <li>
      <Card className="flex items-center gap-3 p-3">
        <BookOpen size={18} strokeWidth={1.75} className="shrink-0 text-[var(--fg-muted)]" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--fg)]">{routine.name}</p>
          <p className="text-sm text-[var(--fg-muted)]">
            {routine.exercise_count} {routine.exercise_count === 1 ? "ejercicio" : "ejercicios"}
            {routine.description ? ` · ${routine.description}` : ""}
          </p>
          {estado.kind === "error" && (
            <p className="mt-1 text-sm text-[var(--warning)]">{estado.mensaje}</p>
          )}
        </div>
        {estado.kind === "copiada" ? (
          <Link
            href={`/entrenar/${estado.id}/editar`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border)] px-4 text-sm text-[var(--accent)]"
          >
            Ver en mis rutinas
          </Link>
        ) : (
          <Button variant="ghost" className="min-h-11 px-4" onClick={copiar} disabled={copiando}>
            {copiando ? "Copiando…" : "Copiar"}
          </Button>
        )}
      </Card>
    </li>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Search, Users } from "lucide-react";
import type {
  FeedItem,
  FeedPage as FeedPageT,
  UserSearchResult,
  UserSuggestion,
} from "@forja/shared";
import { CreatePostSchema } from "@forja/shared";
import { api } from "@/lib/api";
import { useMe } from "@/components/auth/auth-gate";
import { useUnreadNotifications } from "@/lib/social/use-unread";
import { TarjetaPost } from "@/components/social/tarjeta-post";
import { Avatar } from "@/components/social/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/**
 * Feed social (plan fase 2): composer de texto (perfil publico), busqueda por
 * prefijo, posts de seguidos y sugerencias de a quien seguir.
 * Solo online: el social nunca pasa por el outbox ni por cache del SW.
 */
export default function FeedPage() {
  const { profile } = useMe();
  const [page, setPage] = useState<FeedPageT | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const unread = useUnreadNotifications();

  useEffect(() => {
    api<FeedPageT>("/feed")
      .then(setPage)
      .catch(() => setSinConexion(true));
  }, []);

  async function cargarMas() {
    if (!page?.next_cursor) return;
    setCargandoMas(true);
    try {
      const next = await api<FeedPageT>(`/feed?cursor=${page.next_cursor}`);
      setPage({ items: [...page.items, ...next.items], next_cursor: next.next_cursor });
    } catch {
      /* se reintenta con el mismo boton */
    } finally {
      setCargandoMas(false);
    }
  }

  const quitarPost = useCallback(
    (postId: string) =>
      setPage((p) => (p ? { ...p, items: p.items.filter((i) => i.id !== postId) } : p)),
    [],
  );
  const prependPost = useCallback(
    (item: FeedItem) => setPage((p) => (p ? { ...p, items: [item, ...p.items] } : p)),
    [],
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <h1 className="texto-display text-xl text-[var(--fg)]">Feed</h1>
        {/* Campana: punto de entrada movil a notificaciones (en lg esta el sidebar). */}
        <Link
          href="/notificaciones"
          aria-label={unread ? "Notificaciones, hay nuevas" : "Notificaciones"}
          className="relative flex h-11 w-11 items-center justify-center text-[var(--fg-muted)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--fg)] lg:hidden"
        >
          <Bell size={20} strokeWidth={1.75} aria-hidden />
          {unread && (
            <span
              aria-hidden
              className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--accent)]"
            />
          )}
        </Link>
      </header>

      {profile.is_public && <Composer onNuevo={prependPost} />}

      <BuscadorUsuarios />

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {!profile.is_public && (
            <Card className="border-[var(--warning)]">
              <p className="text-sm font-medium text-[var(--fg)]">Tu perfil es privado</p>
              <p className="mt-1 text-sm text-[var(--fg-muted)]">
                Para publicar entrenamientos activa tu perfil público en{" "}
                <Link href="/perfil" className="text-[var(--accent)] underline underline-offset-4">
                  Perfil
                </Link>
                . Puedes seguir y ver a otros igual.
              </p>
            </Card>
          )}

          {sinConexion ? (
            <Card className="py-10 text-center">
              <p className="font-semibold text-[var(--fg)]">El feed necesita conexión</p>
              <p className="mt-1 text-sm text-[var(--fg-muted)]">
                Tus entrenamientos se siguen guardando.
              </p>
            </Card>
          ) : page === null ? (
            <div className="flex flex-col gap-3" aria-hidden>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="superficie h-40 animate-pulse" />
              ))}
            </div>
          ) : page.items.length === 0 ? (
            <Card className="flex flex-col items-center gap-3 py-12 text-center">
              <Users size={32} strokeWidth={1.5} className="text-[var(--fg-muted)]" aria-hidden />
              <div>
                <p className="font-semibold text-[var(--fg)]">Tu feed está por llenarse</p>
                <p className="mt-1 text-sm text-[var(--fg-muted)]">
                  Sigue a alguien para ver sus entrenamientos aquí.
                </p>
              </div>
              <Sugerencias className="lg:hidden" />
            </Card>
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {page.items.map((item) => (
                  <li key={item.id}>
                    <TarjetaPost item={item} onDelete={quitarPost} />
                  </li>
                ))}
              </ul>
              {page.next_cursor && (
                <Button variant="ghost" onClick={cargarMas} disabled={cargandoMas}>
                  {cargandoMas ? "Cargando…" : "Cargar más"}
                </Button>
              )}
            </>
          )}
        </div>

        {/* Panel "a quien seguir": columna lateral solo en escritorio. */}
        <Sugerencias className="hidden lg:block" />
      </div>
    </div>
  );
}

/** Composer de texto libre (solo si el perfil es publico: la API exige publico). */
function Composer({ onNuevo }: { onNuevo: (item: FeedItem) => void }) {
  const [caption, setCaption] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function publicar() {
    const parsed = CreatePostSchema.safeParse({ caption });
    if (!parsed.success) {
      setError("Escribe algo para publicar.");
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const item = await api<FeedItem>("/posts", { method: "POST", body: parsed.data });
      setCaption("");
      onNuevo(item);
    } catch {
      setError("No se pudo publicar. Inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card className="flex flex-col gap-2">
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        maxLength={280}
        rows={2}
        placeholder="¿Cómo va tu semana de entrenamiento?"
        aria-label="¿Cómo va tu semana de entrenamiento?"
        className="superficie texto-dato w-full rounded-[var(--radius-control)] p-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      />
      <div className="flex items-center justify-between">
        <span className="texto-dato text-xs text-[var(--fg-muted)]">{caption.length}/280</span>
        <Button className="min-h-11 px-4" onClick={publicar} disabled={enviando || !caption.trim()}>
          {enviando ? "Publicando…" : "Publicar"}
        </Button>
      </div>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </Card>
  );
}

/** "A quien seguir": 5 sugerencias; seguir optimista quita la fila. */
function Sugerencias({ className = "" }: { className?: string }) {
  const [lista, setLista] = useState<UserSuggestion[] | null>(null);

  useEffect(() => {
    api<UserSuggestion[]>("/users/suggestions")
      .then(setLista)
      .catch(() => setLista([]));
  }, []);

  async function seguir(s: UserSuggestion) {
    setLista((l) => (l ?? []).filter((x) => x.username !== s.username)); // optimista
    try {
      await api(`/users/${s.username}/follow`, { method: "POST" });
    } catch {
      setLista((l) => (l ? [...l, s] : l));
    }
  }

  if (!lista || lista.length === 0) return null;

  return (
    <aside aria-labelledby="a-quien-seguir" className={className}>
      <h2
        id="a-quien-seguir"
        className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
      >
        A quién seguir
      </h2>
      <ul className="flex flex-col gap-2">
        {lista.map((s) => (
          <li key={s.username}>
            <Card className="flex items-center gap-3 p-3">
              <Link href={`/u/${s.username}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar url={s.avatar_url} name={s.display_name ?? s.username} size={36} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--fg)]">
                    {s.display_name ?? s.username}
                  </p>
                  <p className="texto-dato truncate text-xs text-[var(--fg-muted)]">
                    @{s.username}
                    {s.mutual_count > 0 &&
                      ` · ${s.mutual_count} en común`}
                  </p>
                </div>
              </Link>
              <Button variant="ghost" className="min-h-11 px-4" onClick={() => seguir(s)}>
                Seguir
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Busqueda por prefijo con debounce; resultados con boton de seguir. */
function BuscadorUsuarios() {
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<UserSearchResult[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function buscar(valor: string) {
    setQ(valor);
    if (timer.current) clearTimeout(timer.current);
    const limpio = valor.trim().toLowerCase();
    if (!limpio) {
      setResultados(null);
      return;
    }
    timer.current = setTimeout(() => {
      api<UserSearchResult[]>(`/users?q=${encodeURIComponent(limpio)}`)
        .then(setResultados)
        .catch(() => setResultados([]));
    }, 300);
  }

  async function toggleFollow(r: UserSearchResult) {
    const next = !r.following_by_me;
    setResultados((rs) =>
      (rs ?? []).map((x) => (x.username === r.username ? { ...x, following_by_me: next } : x)),
    );
    try {
      await api(`/users/${r.username}/follow`, { method: next ? "POST" : "DELETE" });
    } catch {
      setResultados((rs) =>
        (rs ?? []).map((x) => (x.username === r.username ? { ...x, following_by_me: !next } : x)),
      );
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="superficie flex items-center gap-2 px-3">
        <Search size={16} strokeWidth={1.75} className="text-[var(--fg-muted)]" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => buscar(e.target.value)}
          placeholder="Buscar por nombre de usuario"
          aria-label="Buscar por nombre de usuario"
          className="min-h-11 w-full bg-transparent text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus-visible:outline-none"
        />
      </div>
      {resultados !== null && (
        <ul className="flex flex-col gap-2">
          {resultados.length === 0 && (
            <li className="px-1 text-sm text-[var(--fg-muted)]">
              Nadie con ese nombre todavía, o tiene el perfil privado.
            </li>
          )}
          {resultados.map((r) => (
            <li key={r.username}>
              <Card className="flex items-center gap-3 p-3">
                <Link
                  href={`/u/${r.username}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <Avatar url={r.avatar_url} name={r.display_name ?? r.username} size={36} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--fg)]">
                      {r.display_name ?? r.username}
                    </p>
                    <p className="texto-dato truncate text-xs text-[var(--fg-muted)]">
                      @{r.username}
                    </p>
                  </div>
                </Link>
                <Button
                  variant={r.following_by_me ? "ghost" : "primary"}
                  className="min-h-11 px-4"
                  onClick={() => toggleFollow(r)}
                >
                  {r.following_by_me ? "Siguiendo" : "Seguir"}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

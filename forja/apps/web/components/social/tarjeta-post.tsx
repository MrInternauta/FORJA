"use client";

import { useState } from "react";
import Link from "next/link";
import { Heart, MessageCircle, Trash2 } from "lucide-react";
import type { FeedItem } from "@forja/shared";
import { api } from "@/lib/api";
import { formatoDuracion, formatoVolumen, tiempoRelativo } from "@/lib/social/formato";
import { Avatar } from "@/components/social/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";

/**
 * Tarjeta de post del feed (plan fase 2 §5): resumen del workout + like.
 * El PR se muestra con --accent plano: el gradiente de ignicion es solo
 * para celebraciones propias (regla de oro, diseno §8).
 */
export function TarjetaPost({
  item,
  onDelete,
}: {
  item: FeedItem;
  /** Tras borrar el propio post (para sacarlo de la lista). */
  onDelete?: (postId: string) => void;
}) {
  const [liked, setLiked] = useState(item.liked_by_me);
  const [count, setCount] = useState(item.like_count);
  const [confirmando, setConfirmando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [errorBorrar, setErrorBorrar] = useState<string | null>(null);

  const nombre = item.author.display_name ?? item.author.username;
  const w = item.workout;

  async function toggleLike() {
    const next = !liked;
    setLiked(next); // optimista
    setCount((c) => c + (next ? 1 : -1));
    try {
      await api(`/posts/${item.id}/like`, { method: next ? "POST" : "DELETE" });
    } catch {
      setLiked(!next); // rollback
      setCount((c) => c + (next ? -1 : 1));
    }
  }

  async function borrar() {
    setBorrando(true);
    try {
      await api(`/posts/${item.id}`, { method: "DELETE" });
      onDelete?.(item.id);
    } catch {
      setBorrando(false);
      setErrorBorrar("No se pudo eliminar. Inténtalo de nuevo.");
    }
  }

  return (
    <Card className="flex flex-col gap-3" role="article">
      <header className="flex items-center gap-3">
        <Link href={`/u/${item.author.username}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
          <Avatar url={item.author.avatar_url} name={nombre} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--fg)]">{nombre}</p>
            <p className="texto-dato truncate text-xs text-[var(--fg-muted)]">
              @{item.author.username} · {tiempoRelativo(item.created_at)}
            </p>
          </div>
        </Link>
        {item.is_mine && (
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            aria-label="Eliminar publicación"
            className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--fg-muted)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--danger)]"
          >
            <Trash2 size={17} strokeWidth={1.75} aria-hidden />
          </button>
        )}
      </header>

      {item.caption && <p className="text-sm text-[var(--fg)]">{item.caption}</p>}

      {w && (
        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg)] p-3">
          <p className="font-semibold text-[var(--fg)]">{w.title}</p>
          <p className="texto-dato mt-1 text-sm text-[var(--fg-muted)]">
            {formatoDuracion(w.duration_seconds)} · {formatoVolumen(w.volume_kg)} · {w.set_count}{" "}
            {w.set_count === 1 ? "serie" : "series"}
          </p>
          {w.exercises.length > 0 && (
            <p className="mt-1 text-sm text-[var(--fg-muted)]">
              {w.exercises.join(", ")}
              {w.exercise_count > w.exercises.length ? ` +${w.exercise_count - w.exercises.length}` : ""}
            </p>
          )}
          {w.pr_count > 0 && (
            <p className="mt-1 text-sm font-semibold text-[var(--accent)]">
              {w.pr_count === 1 ? "1 récord personal" : `${w.pr_count} récords personales`}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={liked}
          aria-label={liked ? "Quitar me gusta" : "Me gusta"}
          className={`flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--radius-control)] px-3 text-sm transition-colors duration-[var(--duration-fast)] ${
            liked ? "text-[var(--accent)]" : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          <Heart size={18} strokeWidth={1.75} fill={liked ? "currentColor" : "none"} aria-hidden />
          {count > 0 && <span className="texto-dato">{count}</span>}
        </button>
        <Link
          href={`/post/${item.id}`}
          aria-label={
            item.comment_count === 0
              ? "Comentar"
              : `${item.comment_count} ${item.comment_count === 1 ? "comentario" : "comentarios"}`
          }
          className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--radius-control)] px-3 text-sm text-[var(--fg-muted)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--fg)]"
        >
          <MessageCircle size={18} strokeWidth={1.75} aria-hidden />
          {item.comment_count > 0 && <span className="texto-dato">{item.comment_count}</span>}
        </Link>
      </div>

      {confirmando && (
        <Dialogo
          label="Eliminar publicación"
          onClose={() => setConfirmando(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <Card onClick={(e) => e.stopPropagation()} className="flex w-full max-w-sm flex-col gap-4">
            <p className="font-semibold text-[var(--fg)]">¿Eliminar esta publicación?</p>
            <p className="text-sm text-[var(--fg-muted)]">
              Tu entrenamiento se queda guardado; solo se quita del feed.
            </p>
            {errorBorrar && <p className="text-sm text-[var(--danger)]">{errorBorrar}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
              <Button onClick={borrar} disabled={borrando}>
                {borrando ? "Eliminando…" : "Eliminar"}
              </Button>
            </div>
          </Card>
        </Dialogo>
      )}
    </Card>
  );
}

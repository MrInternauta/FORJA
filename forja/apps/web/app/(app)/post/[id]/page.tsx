"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Trash2 } from "lucide-react";
import type { Comment as CommentItem, CommentPage, PostDetail } from "@forja/shared";
import { CreateCommentSchema } from "@forja/shared";
import { api, ApiError } from "@/lib/api";
import { tiempoRelativo } from "@/lib/social/formato";
import { TarjetaPost } from "@/components/social/tarjeta-post";
import { Avatar } from "@/components/social/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";

/** Hilo de un post (plan fase 2 §8): tarjeta + comentarios + caja para comentar. */
export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const [detalle, setDetalle] = useState<PostDetail | null>(null);
  const [noExiste, setNoExiste] = useState(false);
  const [sinConexion, setSinConexion] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);

  useEffect(() => {
    api<PostDetail>(`/posts/${id}`)
      .then(setDetalle)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404) setNoExiste(true);
        else setSinConexion(true);
      });
  }, [id]);

  async function cargarMas() {
    if (!detalle?.comments.next_cursor) return;
    setCargandoMas(true);
    try {
      const next = await api<CommentPage>(
        `/posts/${id}/comments?cursor=${detalle.comments.next_cursor}`,
      );
      setDetalle({
        ...detalle,
        comments: {
          items: [...detalle.comments.items, ...next.items],
          next_cursor: next.next_cursor,
        },
      });
    } catch {
      /* se reintenta con el mismo boton */
    } finally {
      setCargandoMas(false);
    }
  }

  if (noExiste) {
    return (
      <Card className="py-12 text-center">
        <p className="font-semibold text-[var(--fg)]">
          Esta publicación no existe o ya no es visible
        </p>
      </Card>
    );
  }
  if (sinConexion) {
    return (
      <Card className="py-10 text-center">
        <p className="font-semibold text-[var(--fg)]">Esta publicación necesita conexión</p>
      </Card>
    );
  }
  if (!detalle) {
    return <div className="superficie h-64 animate-pulse" aria-hidden />;
  }

  return (
    <div className="flex flex-col gap-4">
      <TarjetaPost item={detalle.post} onDelete={() => setNoExiste(true)} />

      <section aria-labelledby="comentarios">
        <h2
          id="comentarios"
          className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
        >
          Comentarios
        </h2>
        {detalle.comments.items.length === 0 ? (
          <p className="px-1 py-4 text-sm text-[var(--fg-muted)]">
            Sé la primera persona en comentar.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {detalle.comments.items.map((c) => (
              <Comentario
                key={c.id}
                comment={c}
                onDelete={(cid) =>
                  setDetalle((d) =>
                    d
                      ? {
                          ...d,
                          comments: {
                            ...d.comments,
                            items: d.comments.items.filter((x) => x.id !== cid),
                          },
                        }
                      : d,
                  )
                }
              />
            ))}
          </ul>
        )}
        {detalle.comments.next_cursor && (
          <Button variant="ghost" className="mt-3" onClick={cargarMas} disabled={cargandoMas}>
            {cargandoMas ? "Cargando…" : "Cargar más"}
          </Button>
        )}
      </section>

      <CajaComentario
        postId={id}
        onNuevo={(c) =>
          setDetalle((d) =>
            d
              ? {
                  ...d,
                  comments: { ...d.comments, items: [...d.comments.items, c] },
                }
              : d,
          )
        }
      />
    </div>
  );
}

function Comentario({
  comment,
  onDelete,
}: {
  comment: CommentItem;
  onDelete: (id: string) => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const nombre = comment.author.display_name ?? comment.author.username;

  async function borrar() {
    setBorrando(true);
    try {
      await api(`/comments/${comment.id}`, { method: "DELETE" });
      onDelete(comment.id);
    } catch {
      setBorrando(false);
      setConfirmando(false);
    }
  }

  return (
    <li>
      <Card className="flex items-start gap-3 p-3">
        <Link href={`/u/${comment.author.username}`} className="flex min-h-11 min-w-0 flex-1 items-start gap-3">
          <Avatar url={comment.author.avatar_url} name={nombre} size={32} />
          <div className="min-w-0">
            <p className="text-sm">
              <span className="font-semibold text-[var(--fg)]">{nombre}</span>{" "}
              <span className="texto-dato text-xs text-[var(--fg-muted)]">
                {tiempoRelativo(comment.created_at)}
              </span>
            </p>
            <p className="mt-0.5 text-sm text-[var(--fg)]">{comment.body}</p>
          </div>
        </Link>
        {comment.can_delete && (
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            aria-label="Eliminar comentario"
            className="flex h-11 w-11 shrink-0 items-center justify-center text-[var(--fg-muted)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--danger)]"
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden />
          </button>
        )}
      </Card>

      {confirmando && (
        <Dialogo
          label="Eliminar comentario"
          onClose={() => setConfirmando(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <Card
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col gap-4"
          >
            <p className="font-semibold text-[var(--fg)]">¿Eliminar este comentario?</p>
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
    </li>
  );
}

function CajaComentario({
  postId,
  onNuevo,
}: {
  postId: string;
  onNuevo: (c: CommentItem) => void;
}) {
  const [body, setBody] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar() {
    const parsed = CreateCommentSchema.safeParse({ body });
    if (!parsed.success) {
      setError("Escribe un comentario (máximo 280 caracteres).");
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const c = await api<CommentItem>(`/posts/${postId}/comments`, {
        method: "POST",
        body: parsed.data,
      });
      setBody("");
      onNuevo(c);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404
          ? "Esta publicación ya no es visible."
          : "No se pudo comentar. Inténtalo de nuevo.",
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card className="flex flex-col gap-2">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={280}
        rows={2}
        placeholder="Escribe un comentario"
        aria-label="Escribe un comentario"
        className="superficie texto-dato w-full rounded-[var(--radius-control)] p-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      />
      <div className="flex items-center justify-between">
        <span className="texto-dato text-xs text-[var(--fg-muted)]">{body.length}/280</span>
        <Button className="min-h-11 px-4" onClick={enviar} disabled={enviando || !body.trim()}>
          {enviando ? "Comentando…" : "Comentar"}
        </Button>
      </div>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </Card>
  );
}
